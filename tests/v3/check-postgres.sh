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
psql -X -qAt -v ON_ERROR_STOP=1 -v gateway=todo_v3_sync -f "$(dirname "$0")/epoch2-legacy-seed.sql" > "$base/legacy-seed"
psql -X -qAt -v ON_ERROR_STOP=1 -v gateway=todo_v3_sync -f "$(dirname "$0")/epoch2-legacy-probe.sql" > "$base/legacy-probe"
grep -q 'Legacy confirmed task' "$base/legacy-probe"
node "$(dirname "$0")/../../scripts/build-v3-epoch2-upgrade.mjs" > "$base/epoch2.sql"
# Applying the upgrade without a committed maintenance fence must fail closed.
if psql -X -v ON_ERROR_STOP=1 -f "$base/epoch2.sql" > "$base/no-fence.log" 2>&1; then echo 'upgrade accepted without fence' >&2; exit 1; fi
grep -q 'maintenance fence or initial schema required' "$base/no-fence.log"
psql -X -v ON_ERROR_STOP=1 -f "$(dirname "$0")/../../supabase/schema/v3/sync-epoch2-maintenance.sql"
if psql -X -v ON_ERROR_STOP=1 -f "$(dirname "$0")/../../supabase/schema/v3/device-management-upgrade.sql" > "$base/standalone.log" 2>&1; then echo 'standalone upgrade accepted' >&2; exit 1; fi
grep -q 'use the fenced epoch2 upgrade bundle' "$base/standalone.log"
if psql -X -qAt -v ON_ERROR_STOP=1 -v gateway=todo_v3_sync -f "$(dirname "$0")/epoch2-legacy-probe.sql" > "$base/old-fenced.log" 2>&1; then echo 'legacy RPC accepted in maintenance' >&2; exit 1; fi
grep -q 'permission denied' "$base/old-fenced.log"

# Inject a late failure after every upgrade step, before commit. The initial
# schema and previously committed maintenance fence must survive rollback.
sed '$i\
SELECT 1/0;\
' "$base/epoch2.sql" > "$base/epoch2-failure.sql"
if psql -X -v ON_ERROR_STOP=1 -f "$base/epoch2-failure.sql" > "$base/rollback.log" 2>&1; then echo 'injected failure did not abort' >&2; exit 1; fi
grep -q 'division by zero' "$base/rollback.log"
test "$(psql -X -qAt -v ON_ERROR_STOP=1 -c "SELECT NOT has_function_privilege('service_role','public.todo_v3_sync(uuid,text,jsonb)','EXECUTE') AND to_regprocedure('public.todo_v3_sync_epoch2(uuid,text,jsonb)') IS NULL AND NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema='todo_v3' AND table_name='tasks' AND column_name='task_period')")" = t
echo V3_EPOCH2_MAINTENANCE_ROLLBACK_OK
psql -X -v ON_ERROR_STOP=1 -f "$base/epoch2.sql"
psql -X -qAt -v ON_ERROR_STOP=1 -v gateway=todo_v3_sync_epoch2 -f "$(dirname "$0")/epoch2-legacy-probe.sql" > "$base/epoch2-probe"
cmp "$base/legacy-probe" "$base/epoch2-probe"
echo V3_EPOCH2_EXISTING_DATA_RECEIPT_OK
# Apply the independent V3 read protocol only to this disposable upgrade fixture.
psql -X -v ON_ERROR_STOP=1 -f "$(dirname "$0")/../../supabase/schema/v3/sync-byte-budget.sql"
psql -X -v ON_ERROR_STOP=1 -f "$(dirname "$0")/../../supabase/schema/v3/sync-commit-fragment.sql"
psql -X -v ON_ERROR_STOP=1 -f "$(dirname "$0")/../../supabase/schema/v3/sync-snapshot.sql"
psql -X -v ON_ERROR_STOP=1 -f "$(dirname "$0")/../../supabase/schema/v3/sync-retention.sql"
# Fresh installations must expose exactly the same new gateway and roster.
psql -X -v ON_ERROR_STOP=1 -c "CREATE DATABASE v3_fresh"
node "$(dirname "$0")/../../scripts/build-v3-fresh-schema.mjs" > "$base/fresh.sql"
# A fresh baseline must roll back as a unit even on a late failure.
sed '$i\
SELECT 1/0;\
' "$base/fresh.sql" > "$base/fresh-failure.sql"
if PGDATABASE=v3_fresh psql -X -v ON_ERROR_STOP=1 -f "$base/fresh-failure.sql" > "$base/fresh-rollback.log" 2>&1; then echo 'fresh failure accepted' >&2; exit 1; fi
grep -q 'division by zero' "$base/fresh-rollback.log"
test "$(PGDATABASE=v3_fresh psql -X -qAt -v ON_ERROR_STOP=1 -c "SELECT to_regnamespace('todo_v3') IS NULL AND to_regprocedure('public.todo_v3_sync_epoch2(uuid,text,jsonb)') IS NULL")" = t
# Explicitly reject the original V2 schema, even if no V3 objects exist.
PGDATABASE=v3_fresh psql -X -v ON_ERROR_STOP=1 -c "CREATE TABLE public.todo_workspaces(id integer)"
if PGDATABASE=v3_fresh psql -X -v ON_ERROR_STOP=1 -f "$base/fresh.sql" > "$base/fresh-v2.log" 2>&1; then echo 'fresh schema accepted in V2' >&2; exit 1; fi
grep -q 'independent empty V3 database required' "$base/fresh-v2.log"
PGDATABASE=v3_fresh psql -X -v ON_ERROR_STOP=1 -c "DROP TABLE public.todo_workspaces"
PGDATABASE=v3_fresh psql -X -v ON_ERROR_STOP=1 -f "$base/fresh.sql"
if PGDATABASE=v3_fresh psql -X -v ON_ERROR_STOP=1 -f "$base/fresh.sql" > "$base/fresh-repeat.log" 2>&1; then echo 'fresh schema accepted on existing database' >&2; exit 1; fi
grep -q 'independent empty V3 database required' "$base/fresh-repeat.log"
echo V3_FRESH_ATOMIC_BASELINE_OK
# Scheduling is deliberately opt-in; no pg_cron exists in this fixture.
if PGDATABASE=v3_fresh psql -X -v ON_ERROR_STOP=1 -f "$(dirname "$0")/../../supabase/schema/v3/install-snapshot-cron.sql" > "$base/cron-guard.log" 2>&1; then echo 'cron installation accepted without extension' >&2; exit 1; fi
grep -q 'independent V3 and enabled pg_cron required' "$base/cron-guard.log"
echo V3_RETENTION_CRON_INSTALL_GUARD_OK
for db in postgres v3_fresh; do
 PGDATABASE="$db" psql -X -At -v ON_ERROR_STOP=1 -c "SELECT pg_get_functiondef('todo_v3.focus_stage_target(jsonb,jsonb)'::regprocedure); SELECT pg_get_functiondef('todo_v3.valid_focus_stage(jsonb,jsonb,integer)'::regprocedure); SELECT pg_get_functiondef('todo_v3.valid_focus_queue_plan(jsonb,integer)'::regprocedure); SELECT pg_get_functiondef('todo_v3.focus_queue_task_ready(uuid,jsonb)'::regprocedure); SELECT pg_get_functiondef('todo_v3.habit_journal_append(jsonb,integer,bigint,text,integer,text)'::regprocedure); SELECT pg_get_functiondef('todo_v3.valid_habit_journal(jsonb,integer,bigint)'::regprocedure); SELECT pg_get_functiondef('todo_v3.valid_habit_targets(jsonb)'::regprocedure); SELECT pg_get_functiondef('todo_v3.habit_target_at(jsonb,integer,date)'::regprocedure); SELECT pg_get_functiondef('todo_v3.valid_habit_versions(jsonb,boolean)'::regprocedure); SELECT pg_get_functiondef('todo_v3.valid_habit_lifecycle(jsonb,boolean)'::regprocedure); SELECT pg_get_functiondef('todo_v3.habit_status(jsonb,boolean,date)'::regprocedure); SELECT pg_get_functiondef('todo_v3.valid_list_appearance(jsonb)'::regprocedure); SELECT pg_get_functiondef('todo_v3.valid_focus_cycle_config(jsonb)'::regprocedure); SELECT pg_get_functiondef('todo_v3.focus_cycle_target(jsonb)'::regprocedure); SELECT pg_get_functiondef('todo_v3.valid_focus_cycle(jsonb,integer)'::regprocedure); SELECT pg_get_functiondef('todo_v3.valid_reminder_when(jsonb)'::regprocedure); SELECT pg_get_functiondef('todo_v3.valid_execution_hold(jsonb)'::regprocedure); SELECT pg_get_functiondef('todo_v3.valid_execution_period(jsonb)'::regprocedure); SELECT pg_get_functiondef('todo_v3.valid_task_plan(jsonb)'::regprocedure); SELECT pg_get_functiondef('todo_v3.valid_status_config(jsonb)'::regprocedure); SELECT pg_get_functiondef('todo_v3.list_json(todo_v3.lists)'::regprocedure); SELECT pg_get_functiondef('todo_v3.catalog_json(uuid,uuid)'::regprocedure); SELECT pg_get_functiondef('todo_v3.bootstrap(uuid,uuid,uuid,bigint)'::regprocedure); SELECT pg_get_functiondef('todo_v3.bootstrap_page(uuid,uuid,uuid,bigint,bigint,uuid,integer)'::regprocedure); SELECT pg_get_functiondef('todo_v3.pull(uuid,uuid,uuid,bigint,bigint,integer)'::regprocedure); SELECT pg_get_functiondef('todo_v3.sync_response_bytes()'::regprocedure); SELECT pg_get_functiondef('todo_v3.sync_snapshot_bytes()'::regprocedure); SELECT pg_get_functiondef('todo_v3.snapshot_open(uuid,uuid,uuid,bigint)'::regprocedure); SELECT pg_get_functiondef('todo_v3.snapshot_page(uuid,uuid,uuid,bigint,uuid,uuid)'::regprocedure); SELECT pg_get_functiondef('todo_v3.snapshot_close(uuid,uuid,uuid,bigint,uuid)'::regprocedure); SELECT pg_get_functiondef('todo_v3.cleanup_sync_snapshots(integer)'::regprocedure); SELECT pg_get_functiondef('todo_v3.compact_retained(uuid,integer)'::regprocedure); SELECT pg_get_functiondef('todo_v3.ack(uuid,uuid,uuid,bigint,bigint)'::regprocedure); SELECT pg_get_functiondef('public.todo_v3_snapshot_epoch2(uuid,text,jsonb)'::regprocedure); SELECT pg_get_functiondef('todo_v3.sync_frame_bytes()'::regprocedure); SELECT pg_get_functiondef('todo_v3.commit_fragment(uuid,uuid,uuid,bigint,bigint,integer)'::regprocedure); SELECT pg_get_functiondef('public.todo_v3_commit_fragment_epoch2(uuid,jsonb)'::regprocedure); SELECT pg_get_functiondef('todo_v3.life_apply(uuid,uuid,jsonb,timestamp with time zone)'::regprocedure); SELECT pg_get_functiondef('todo_v3.life_json(uuid,uuid)'::regprocedure); SELECT pg_get_functiondef('todo_v3.extension_json(uuid,uuid)'::regprocedure); SELECT pg_get_functiondef('todo_v3.extension_apply(uuid,jsonb,timestamp with time zone)'::regprocedure); SELECT pg_get_functiondef('todo_v3.template_expand(text,text,text,text)'::regprocedure); SELECT pg_get_functiondef('todo_v3.schedule_due(uuid,uuid,uuid,bigint)'::regprocedure); SELECT pg_get_functiondef('todo_v3.inherited_period(integer,date)'::regprocedure); SELECT pg_get_functiondef('todo_v3.task_json(todo_v3.tasks)'::regprocedure); SELECT pg_get_functiondef('todo_v3.push(uuid,jsonb,boolean)'::regprocedure); SELECT pg_get_functiondef('todo_v3.device_page(uuid,uuid,uuid,bigint,uuid,integer)'::regprocedure); SELECT pg_get_functiondef('public.todo_v3_sync(uuid,text,jsonb)'::regprocedure); SELECT pg_get_functiondef('public.todo_v3_sync_epoch2(uuid,text,jsonb)'::regprocedure);" > "$base/$db.functions"
done
cmp "$base/postgres.functions" "$base/v3_fresh.functions"
echo V3_DEPLOYED_SCHEMA_UPGRADE_PARITY_OK
budget="$(cd "$(dirname "$0")/../.." && node --import=tsx --input-type=module -e "import {SYNC_RESPONSE_BYTES} from './src/core/v3/sync-budget.ts'; console.log(SYNC_RESPONSE_BYTES)")"
frame_budget="$(cd "$(dirname "$0")/../.." && node --import=tsx --input-type=module -e "import {SYNC_FRAME_BYTES} from './src/core/v3/sync-budget.ts'; console.log(SYNC_FRAME_BYTES)")"
snapshot_budget="$(cd "$(dirname "$0")/../.." && node --import=tsx --input-type=module -e "import {SYNC_SNAPSHOT_BYTES} from './src/core/v3/sync-budget.ts'; console.log(SYNC_SNAPSHOT_BYTES)")"
for db in postgres v3_fresh; do
 test "$(PGDATABASE="$db" psql -X -qAt -v ON_ERROR_STOP=1 -c 'SELECT todo_v3.sync_response_bytes()')" = "$budget"
 test "$(PGDATABASE="$db" psql -X -qAt -v ON_ERROR_STOP=1 -c 'SELECT todo_v3.sync_snapshot_bytes()')" = "$snapshot_budget"
 test "$(PGDATABASE="$db" psql -X -qAt -v ON_ERROR_STOP=1 -c 'SELECT todo_v3.sync_frame_bytes()')" = "$frame_budget"
 PGDATABASE="$db" psql -X -v ON_ERROR_STOP=1 -f "$(dirname "$0")/execution-hold.sql"
 PGDATABASE="$db" psql -X -v ON_ERROR_STOP=1 -f "$(dirname "$0")/relative-reminder.sql"
 PGDATABASE="$db" psql -X -v ON_ERROR_STOP=1 -f "$(dirname "$0")/bundle-template.sql"
 PGDATABASE="$db" psql -X -v ON_ERROR_STOP=1 -f "$(dirname "$0")/sync-byte-budget.sql"
 PGDATABASE="$db" psql -X -v ON_ERROR_STOP=1 -f "$(dirname "$0")/sync-snapshot.sql"
 PGDATABASE="$db" psql -X -v ON_ERROR_STOP=1 -f "$(dirname "$0")/sync-retention.sql"
 PGDATABASE="$db" psql -X -v ON_ERROR_STOP=1 -f "$(dirname "$0")/receipt-fingerprint-probe.sql"
done
if [ "${1:-}" = "--capacity-only" ]; then
 PGDATABASE=v3_fresh node "$(dirname "$0")/storage-capacity-bench.mjs"
 exit 0
fi
if [ "${1:-}" = "--budget-only" ]; then exit 0; fi
if [ "${1:-}" = "--snapshot-only" ]; then
 node --import=tsx --test --test-name-pattern="fixed snapshot survives concurrent writes" "$(dirname "$0")/pg-integration.test.mjs"
 exit 0
fi
if [ "${1:-}" = "--retention-only" ]; then
 node --import=tsx --test --test-name-pattern="dormant device recovers retained history" "$(dirname "$0")/pg-integration.test.mjs"
 exit 0
fi
if [ "${1:-}" = "--fragment-only" ]; then
 node --import=tsx --test --test-name-pattern="large immutable commit crosses PostgreSQL" "$(dirname "$0")/pg-integration.test.mjs"
 exit 0
fi
# Verify restrictive policy against an intentionally broad synthetic prior
# storage policy; this is NOT the actual Supabase Storage schema/service.
psql -X -v ON_ERROR_STOP=1 -c "CREATE SCHEMA storage; CREATE TABLE storage.objects(bucket_id text NOT NULL,name text NOT NULL); ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY; GRANT USAGE ON SCHEMA storage TO anon,authenticated; GRANT SELECT,INSERT,UPDATE,DELETE ON storage.objects TO anon,authenticated; CREATE POLICY synthetic_broad ON storage.objects FOR ALL TO anon,authenticated USING(true) WITH CHECK(true); INSERT INTO storage.objects VALUES('todo-v3-attachments','private'),('other','ordinary');"
psql -X -v ON_ERROR_STOP=1 -f "$(dirname "$0")/../../supabase/schema/v3/attachment-storage-policy.sql"
node --import=tsx --test "$(dirname "$0")/pg-integration.test.mjs"
