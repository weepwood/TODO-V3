BEGIN;
DO $$
DECLARE w uuid:='10000000-0000-4000-8000-000000098301'; actor uuid:='20000000-0000-4000-8000-000000098301'; d uuid:='30000000-0000-4000-8000-000000098301'; target uuid:='40000000-0000-4000-8000-000000098301'; reminder uuid:='40000000-0000-4000-8000-000000098302'; l uuid; envelope jsonb; c jsonb; r jsonb; timing jsonb:='{"kind":"relative","anchor":"start","beforeMinutes":15}'; row_after jsonb; invalid jsonb;
BEGIN
 PERFORM todo_v3.handshake(actor,w,d,true);
 SELECT id INTO l FROM todo_v3.lists WHERE workspace_id=w;
 envelope:=jsonb_build_object('protocolVersion',1,'workspaceId',w,'deviceId',d,'generation','1','predecessor',NULL,'operationId','50000000-0000-4000-8000-000000098301');
 c:=jsonb_build_object('type','task.create','id',target,'listId',l,'title','Relative reminder fixture','notes','','priority',2);
 r:=todo_v3.push(actor,envelope||jsonb_build_object('command',c));
 IF r->>'status'<>'accepted' THEN RAISE EXCEPTION 'create failed: %',r;END IF;
 c:=jsonb_build_object('type','reminder.create','id',reminder,'taskId',target,'when',timing);
 r:=todo_v3.push(actor,envelope||jsonb_build_object('operationId','50000000-0000-4000-8000-000000098302','command',c));
 IF r->>'status'<>'accepted' THEN RAISE EXCEPTION 'reminder create failed: %',r;END IF;
 SELECT todo_v3.reminder_json(t) INTO row_after FROM todo_v3.reminders t WHERE workspace_id=w AND id=reminder;
 IF row_after->'when' IS DISTINCT FROM timing THEN RAISE EXCEPTION 'wrong relative projection';END IF;
 FOR invalid IN SELECT value FROM jsonb_array_elements('[{"kind":"relative","anchor":"start","beforeMinutes":-1},{"kind":"relative","anchor":"start","beforeMinutes":1.5},{"kind":"relative","anchor":"date","beforeMinutes":15},{"kind":"relative","anchor":"start","beforeMinutes":10081},{"kind":"relative","anchor":"start","beforeMinutes":"15"},{"kind":"relative","anchor":"start","beforeMinutes":15,"extra":true}]') LOOP
  IF todo_v3.valid_reminder_when(invalid) THEN RAISE EXCEPTION 'invalid reminder accepted: %',invalid;END IF;
 END LOOP;
 c:=jsonb_build_object('type','reminder.edit','id',reminder,'baseRevision','1','when',jsonb_build_object('kind','relative','anchor','deadline','beforeMinutes',60),'enabled',false);
 r:=todo_v3.push(actor,envelope||jsonb_build_object('operationId','50000000-0000-4000-8000-000000098303','command',c));
 IF r->>'status'<>'accepted' OR r->>'entityRevision'<>'2' THEN RAISE EXCEPTION 'reminder edit failed: %',r;END IF;
 SELECT todo_v3.reminder_json(t) INTO row_after FROM todo_v3.reminders t WHERE workspace_id=w AND id=reminder;
 IF row_after->'when' IS DISTINCT FROM c->'when' OR row_after->>'enabled'<>'false' THEN RAISE EXCEPTION 'wrong edited reminder';END IF;
 RAISE NOTICE 'V3_RELATIVE_REMINDER_OK';
END $$;
ROLLBACK;
