-- Pending additive V3 upgrade: apply only after explicit cloud deployment authorization.
BEGIN;
-- Do not execute this component as an independent migration.
DO $$ BEGIN
 IF current_setting('todo_v3.upgrade_epoch',true) IS DISTINCT FROM '2'
 OR has_function_privilege('service_role','public.todo_v3_sync(uuid,text,jsonb)','EXECUTE')
 THEN RAISE EXCEPTION 'use the fenced epoch2 upgrade bundle';END IF;
END $$;
CREATE FUNCTION todo_v3.device_page(actor uuid,w uuid,d uuid,g bigint,after_id uuid,page_size integer) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE own todo_v3.devices%ROWTYPE;rows jsonb;next_id uuid;can_revoke boolean;
BEGIN
 PERFORM 1 FROM todo_v3.workspaces WHERE id=w FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'unknown workspace' USING ERRCODE='42501';END IF;
 SELECT * INTO own FROM todo_v3.devices WHERE workspace_id=w AND device_id=d AND user_id=actor AND generation=g;
 IF NOT FOUND THEN RAISE EXCEPTION 'device or membership unauthorized' USING ERRCODE='42501';END IF;
 IF page_size IS NULL OR page_size NOT BETWEEN 1 AND 100 THEN RAISE EXCEPTION 'invalid device page' USING ERRCODE='22023';END IF;
 SELECT EXISTS(SELECT 1 FROM todo_v3.members WHERE workspace_id=w AND user_id=actor AND role='owner') AND NOT own.revoked INTO can_revoke;
 -- Revoked device receives only its own status, not the roster.
 IF own.revoked THEN RETURN jsonb_build_object('currentRevoked',true,'canRevoke',false,'rows','[]'::jsonb,'next',NULL);END IF;
 SELECT coalesce(jsonb_agg(jsonb_build_object('deviceId',device_id,'generation',generation::text,'revoked',revoked,'ackCursor',ack_cursor::text) ORDER BY device_id) FILTER(WHERE rn<=page_size),'[]'::jsonb),max(device_id::text) FILTER(WHERE rn=page_size AND total>page_size)::uuid INTO rows,next_id FROM
 (SELECT x.*,row_number() OVER(ORDER BY device_id) rn,count(*) OVER() total FROM (SELECT device_id,generation,revoked,ack_cursor FROM todo_v3.devices WHERE workspace_id=w AND user_id=actor AND (after_id IS NULL OR device_id>after_id) ORDER BY device_id LIMIT page_size+1) x) p;
 RETURN jsonb_build_object('currentRevoked',false,'canRevoke',can_revoke,'rows',rows,'next',next_id);
END $$;
REVOKE EXECUTE ON FUNCTION todo_v3.device_page(uuid,uuid,uuid,bigint,uuid,integer) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION todo_v3.device_page(uuid,uuid,uuid,bigint,uuid,integer) TO todo_v3_backend;
CREATE OR REPLACE FUNCTION public.todo_v3_sync(p_actor uuid,p_action text,p_payload jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE w uuid;d uuid;g bigint;
BEGIN
 IF p_actor IS NULL OR p_payload IS NULL THEN RAISE EXCEPTION 'invalid gateway request' USING ERRCODE='22023';END IF;
 IF p_action='connect-account' THEN RETURN todo_v3.connect_account(p_actor,(p_payload->>'deviceId')::uuid);END IF;
 IF p_action='push' THEN RETURN todo_v3.push(p_actor,p_payload);END IF;
 w:=(p_payload->>'workspaceId')::uuid;d:=(p_payload->>'deviceId')::uuid;g:=(p_payload->>'generation')::bigint;
 CASE p_action
 WHEN 'handshake' THEN RETURN todo_v3.handshake(p_actor,w,d,(p_payload->>'createWorkspace')::boolean);
 WHEN 'devices' THEN RETURN todo_v3.device_page(p_actor,w,d,g,(p_payload->>'afterId')::uuid,(p_payload->>'limit')::integer);
 WHEN 'revoke' THEN PERFORM todo_v3.revoke_device(p_actor,w,d,g,(p_payload->>'targetDeviceId')::uuid);RETURN '{"ok":true}'::jsonb;
 WHEN 'attachment-upload-begin' THEN RETURN todo_v3.begin_attachment_upload(p_actor,w,d,g,(p_payload->>'attachmentId')::uuid,(p_payload->>'reservation')::uuid);
 WHEN 'attachment-upload-finish' THEN PERFORM todo_v3.finish_attachment_upload(p_actor,w,d,g,(p_payload->>'attachmentId')::uuid,(p_payload->>'reservation')::uuid);RETURN '{"ok":true}'::jsonb;
 WHEN 'attachment-authorize' THEN RETURN todo_v3.attachment_authorize(p_actor,w,d,g,(p_payload->>'attachmentId')::uuid,(p_payload->>'writing')::boolean);
 WHEN 'bootstrap-page' THEN RETURN todo_v3.bootstrap_page(p_actor,w,d,g,(p_payload->>'expected')::bigint,(p_payload->>'afterId')::uuid,(p_payload->>'limit')::integer);
 WHEN 'bootstrap' THEN RETURN todo_v3.bootstrap(p_actor,w,d,g);
 WHEN 'schedule' THEN RETURN todo_v3.schedule_due(p_actor,w,d,g);
 WHEN 'pull' THEN RETURN todo_v3.pull(p_actor,w,d,g,(p_payload->>'cursor')::bigint,(p_payload->>'limit')::integer);
 WHEN 'ack' THEN PERFORM todo_v3.ack(p_actor,w,d,g,(p_payload->>'cursor')::bigint);RETURN '{"ok":true}'::jsonb;
 ELSE RAISE EXCEPTION 'unsupported gateway action' USING ERRCODE='22023';
 END CASE;
END $$;
REVOKE EXECUTE ON FUNCTION public.todo_v3_sync(uuid,text,jsonb) FROM PUBLIC,anon,authenticated;
REVOKE EXECUTE ON FUNCTION public.todo_v3_sync(uuid,text,jsonb) FROM service_role,todo_v3_backend;
NOTIFY pgrst, 'reload schema';
COMMIT;
