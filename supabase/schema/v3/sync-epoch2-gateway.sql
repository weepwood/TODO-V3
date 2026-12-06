-- STAGE 2 tail (or fresh schema provisioning, with no admitted traffic).
-- Executed in the SAME transaction as all pending schema upgrades.
BEGIN;
DO $$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema='todo_v3' AND table_name='tasks' AND column_name='task_period')
 OR position('checklist.reorderWindow' in pg_get_functiondef('todo_v3.push(uuid,jsonb,boolean)'::regprocedure))=0
 OR position('checklist.delete' in pg_get_functiondef('todo_v3.push(uuid,jsonb,boolean)'::regprocedure))=0
 OR position('client-upgrade-required' in pg_get_functiondef('public.todo_v3_sync(uuid,text,jsonb)'::regprocedure))<>0
 THEN RAISE EXCEPTION 'epoch2 schema not ready';END IF;
END $$;
ALTER FUNCTION public.todo_v3_sync(uuid,text,jsonb) RENAME TO todo_v3_sync_epoch2;
REVOKE EXECUTE ON FUNCTION public.todo_v3_sync_epoch2(uuid,text,jsonb) FROM PUBLIC,anon,authenticated,todo_v3_backend;
GRANT EXECUTE ON FUNCTION public.todo_v3_sync_epoch2(uuid,text,jsonb) TO service_role;
CREATE OR REPLACE FUNCTION public.todo_v3_sync(p_actor uuid,p_action text,p_payload jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
BEGIN
 RAISE EXCEPTION 'client-upgrade-required' USING ERRCODE='42501';
END $$;
REVOKE EXECUTE ON FUNCTION public.todo_v3_sync(uuid,text,jsonb) FROM PUBLIC,anon,authenticated,service_role,todo_v3_backend;
DO $$ BEGIN
 IF has_function_privilege('service_role','public.todo_v3_sync(uuid,text,jsonb)','EXECUTE') THEN RAISE EXCEPTION 'legacy gateway still executable';END IF;
END $$;
DO $$ BEGIN
 IF NOT has_function_privilege('service_role','public.todo_v3_sync_epoch2(uuid,text,jsonb)','EXECUTE')
 OR has_function_privilege('anon','public.todo_v3_sync_epoch2(uuid,text,jsonb)','EXECUTE')
 OR has_function_privilege('authenticated','public.todo_v3_sync_epoch2(uuid,text,jsonb)','EXECUTE')
 THEN RAISE EXCEPTION 'invalid epoch2 gateway grants';END IF;
END $$;
NOTIFY pgrst, 'reload schema';
COMMIT;
