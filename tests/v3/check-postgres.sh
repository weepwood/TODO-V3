#!/bin/sh
# Only use a private, disposable local cluster. No URL or existing server accepted.
set -eu
for bin in initdb pg_ctl psql; do command -v "$bin" >/dev/null; done
base=$(mktemp -d /tmp/todo-v3-pg-fixture.XXXXXXXX)
chmod 700 "$base"
cleanup() { if pg_ctl -D "$base/db" status >/dev/null 2>&1; then pg_ctl -D "$base/db" -m immediate -w stop >/dev/null 2>&1 || { echo "Fixture cleanup needs attention: $base" >&2; return 1; }; fi; rm -rf -- "$base"; }
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
mkdir -m 700 "$base/socket"
initdb -D "$base/db" --no-locale --encoding=UTF8 --auth-local=trust --auth-host=reject >/dev/null
pg_ctl -D "$base/db" -l "$base/server.log" -o "-c listen_addresses='' -c unix_socket_directories=$base/socket -p 55439" -w start >/dev/null
export PGHOST="$base/socket" PGPORT=55439 PGDATABASE=postgres PGUSER="$(id -un)"
psql -X -v ON_ERROR_STOP=1 -c "CREATE ROLE v3_untrusted NOLOGIN NOBYPASSRLS; CREATE ROLE anon NOLOGIN; CREATE ROLE authenticated NOLOGIN; CREATE ROLE service_role NOLOGIN NOBYPASSRLS;"
# Validate the actual deployed migration plus the pending additive upgrade.
# This never connects to the cloud and does not alter migration history.
psql -X -1 -v ON_ERROR_STOP=1 -f "$(dirname "$0")/../../supabase/migrations/20261205192020_todo_v3_initial_cloud_schema.sql"
psql -X -v ON_ERROR_STOP=1 -f "$(dirname "$0")/../../supabase/schema/v3/device-management-upgrade.sql"
psql -X -v ON_ERROR_STOP=1 -f "$(dirname "$0")/../../supabase/schema/v3/task-patch-upgrade.sql"
psql -X -v ON_ERROR_STOP=1 -f "$(dirname "$0")/../../supabase/schema/v3/task-progress-upgrade.sql"
psql -X -v ON_ERROR_STOP=1 -f "$(dirname "$0")/../../supabase/schema/v3/task-status-upgrade.sql"
psql -X -v ON_ERROR_STOP=1 -f "$(dirname "$0")/../../supabase/schema/v3/task-plan-upgrade.sql"
psql -X -v ON_ERROR_STOP=1 -f "$(dirname "$0")/../../supabase/schema/v3/task-plan-start-upgrade.sql"
psql -X -v ON_ERROR_STOP=1 -f "$(dirname "$0")/../../supabase/schema/v3/task-period-child-upgrade.sql"
psql -X -v ON_ERROR_STOP=1 -f "$(dirname "$0")/../../supabase/schema/v3/checklist-lifecycle-upgrade.sql"
psql -X -v ON_ERROR_STOP=1 -f "$(dirname "$0")/../../supabase/schema/v3/checklist-window-upgrade.sql"
# Fresh installations must expose exactly the same new gateway and roster.
psql -X -v ON_ERROR_STOP=1 -c "CREATE DATABASE v3_fresh"
PGDATABASE=v3_fresh psql -X -v ON_ERROR_STOP=1 -f "$(dirname "$0")/../../supabase/schema/v3/core.sql"
PGDATABASE=v3_fresh psql -X -v ON_ERROR_STOP=1 -f "$(dirname "$0")/../../supabase/schema/v3/backend-role.sql"
PGDATABASE=v3_fresh psql -X -v ON_ERROR_STOP=1 -f "$(dirname "$0")/../../supabase/schema/v3/edge-gateway.sql"
for db in postgres v3_fresh; do
 PGDATABASE="$db" psql -X -At -v ON_ERROR_STOP=1 -c "SELECT pg_get_functiondef('todo_v3.valid_execution_period(jsonb)'::regprocedure); SELECT pg_get_functiondef('todo_v3.valid_task_plan(jsonb)'::regprocedure); SELECT pg_get_functiondef('todo_v3.valid_status_config(jsonb)'::regprocedure); SELECT pg_get_functiondef('todo_v3.list_json(todo_v3.lists)'::regprocedure); SELECT pg_get_functiondef('todo_v3.life_apply(uuid,uuid,jsonb,timestamp with time zone)'::regprocedure); SELECT pg_get_functiondef('todo_v3.task_json(todo_v3.tasks)'::regprocedure); SELECT pg_get_functiondef('todo_v3.push(uuid,jsonb,boolean)'::regprocedure); SELECT pg_get_functiondef('todo_v3.device_page(uuid,uuid,uuid,bigint,uuid,integer)'::regprocedure); SELECT pg_get_functiondef('public.todo_v3_sync(uuid,text,jsonb)'::regprocedure);" > "$base/$db.functions"
done
cmp "$base/postgres.functions" "$base/v3_fresh.functions"
echo V3_DEPLOYED_SCHEMA_UPGRADE_PARITY_OK
# Verify restrictive policy against an intentionally broad synthetic prior
# storage policy; this is NOT the actual Supabase Storage schema/service.
psql -X -v ON_ERROR_STOP=1 -c "CREATE SCHEMA storage; CREATE TABLE storage.objects(bucket_id text NOT NULL,name text NOT NULL); ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY; GRANT USAGE ON SCHEMA storage TO anon,authenticated; GRANT SELECT,INSERT,UPDATE,DELETE ON storage.objects TO anon,authenticated; CREATE POLICY synthetic_broad ON storage.objects FOR ALL TO anon,authenticated USING(true) WITH CHECK(true); INSERT INTO storage.objects VALUES('todo-v3-attachments','private'),('other','ordinary');"
psql -X -v ON_ERROR_STOP=1 -f "$(dirname "$0")/../../supabase/schema/v3/attachment-storage-policy.sql"
node --import=tsx --test "$(dirname "$0")/pg-integration.test.mjs"
