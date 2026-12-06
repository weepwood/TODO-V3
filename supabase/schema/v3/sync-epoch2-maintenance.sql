-- STAGE 1 (operator-approved maintenance only): stop admission and drain all
-- in-flight old gateway requests, binary transfers and maintenance jobs FIRST.
-- Keep the old gateway fenced if stage 2 fails. Do not regrant legacy EXECUTE.
BEGIN;
DO $$ BEGIN
 IF to_regprocedure('public.todo_v3_sync_epoch2(uuid,text,jsonb)') IS NOT NULL THEN RAISE EXCEPTION 'epoch2 already installed';END IF;
END $$;
CREATE OR REPLACE FUNCTION public.todo_v3_sync(p_actor uuid,p_action text,p_payload jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
BEGIN
 RAISE EXCEPTION 'client-upgrade-required' USING ERRCODE='42501';
END $$;
REVOKE EXECUTE ON FUNCTION public.todo_v3_sync(uuid,text,jsonb) FROM PUBLIC,anon,authenticated,service_role,todo_v3_backend;
DO $$ BEGIN
 IF has_function_privilege('service_role','public.todo_v3_sync(uuid,text,jsonb)','EXECUTE') THEN RAISE EXCEPTION 'legacy gateway still executable';END IF;
END $$;
NOTIFY pgrst, 'reload schema';
COMMIT;
