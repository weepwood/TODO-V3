-- OPTIONAL operator deployment step, NOT part of the fresh schema.
-- Requires pg_cron already enabled on the independent V3 database.
-- Review in the target database first. Never execute against V2.
BEGIN;
DO $$ BEGIN
 IF to_regclass('public.todo_workspaces') IS NOT NULL
 OR to_regprocedure('todo_v3.compact_retained(uuid,integer)') IS NULL
 OR to_regprocedure('todo_v3.cleanup_sync_snapshots(integer)') IS NULL
 OR to_regprocedure('cron.schedule(text,text,text)') IS NULL
 THEN RAISE EXCEPTION 'independent V3 and enabled pg_cron required';END IF;
 IF NOT has_function_privilege(current_user,'todo_v3.cleanup_sync_snapshots(integer)','EXECUTE')
 OR NOT has_table_privilege(current_user,'todo_v3.sync_snapshots','DELETE')
 THEN RAISE EXCEPTION 'maintenance operator required';END IF;
END $$;
-- A single image per minute limits the cascade per transaction. Cron run
-- history is available from cron.job_run_details. No history compaction job
-- is installed automatically: operator must review retention metrics first.
SELECT cron.schedule('todo-v3-expired-snapshot-cleanup','* * * * *',
 $$SET LOCAL statement_timeout='45s'; SET LOCAL lock_timeout='2s'; SELECT todo_v3.cleanup_sync_snapshots(1);$$);
COMMIT;
