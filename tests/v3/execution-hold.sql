-- Disposable local fixture: check authoritative writes and exact row projection.
BEGIN;
DO $$
DECLARE w uuid:='10000000-0000-4000-8000-000000098201'; actor uuid:='20000000-0000-4000-8000-000000098201'; d uuid:='30000000-0000-4000-8000-000000098201'; target uuid:='40000000-0000-4000-8000-000000098201'; l uuid; envelope jsonb; c jsonb; r jsonb; h jsonb:='{"kind":"waiting","date":"2026-12-09","reason":"Waiting for reply"}'; row_before jsonb; row_after jsonb;
BEGIN
 PERFORM todo_v3.handshake(actor,w,d,true);
 SELECT id INTO l FROM todo_v3.lists WHERE workspace_id=w;
 envelope:=jsonb_build_object('protocolVersion',1,'workspaceId',w,'deviceId',d,'generation','1','predecessor',NULL,'operationId','50000000-0000-4000-8000-000000098201');
 c:=jsonb_build_object('type','task.create','id',target,'listId',l,'title','Hold fixture','notes','','priority',2);
 r:=todo_v3.push(actor,envelope||jsonb_build_object('command',c));
 IF r->>'status'<>'accepted' THEN RAISE EXCEPTION 'fixture create failed: %',r;END IF;
 SELECT todo_v3.task_json(t) INTO row_before FROM todo_v3.tasks t WHERE workspace_id=w AND id=target;
 c:=jsonb_build_object('type','task.patch','id',target,'baseRevision','1','patch',jsonb_build_object('executionHold',h));
 r:=todo_v3.push(actor,envelope||jsonb_build_object('operationId','50000000-0000-4000-8000-000000098202','command',c));
 IF r->>'status'<>'accepted' OR r->>'entityRevision'<>'2' THEN RAISE EXCEPTION 'hold write failed: %',r;END IF;
 SELECT todo_v3.task_json(t) INTO row_after FROM todo_v3.tasks t WHERE workspace_id=w AND id=target;
 IF row_after->'executionHold' IS DISTINCT FROM h OR row_after-ARRAY['revision','updatedAt','executionHold'] IS DISTINCT FROM row_before-ARRAY['revision','updatedAt'] THEN RAISE EXCEPTION 'hold modified other fields';END IF;
 IF todo_v3.valid_execution_hold('{"kind":"waiting","date":"2026-02-30","reason":"reply"}') OR todo_v3.valid_execution_hold('{"kind":"waiting","date":"2026-12-09","reason":""}') THEN RAISE EXCEPTION 'invalid hold accepted';END IF;
 r:=todo_v3.push(actor,envelope||jsonb_build_object('operationId','50000000-0000-4000-8000-000000098203','command',c));
 IF r->>'status'<>'conflict' THEN RAISE EXCEPTION 'stale hold accepted: %',r;END IF;
 c:=c||jsonb_build_object('baseRevision','2','patch',jsonb_build_object('executionHold',NULL));
 r:=todo_v3.push(actor,envelope||jsonb_build_object('operationId','50000000-0000-4000-8000-000000098204','command',c));
 IF r->>'status'<>'accepted' OR r->>'entityRevision'<>'3' THEN RAISE EXCEPTION 'hold release failed: %',r;END IF;
 SELECT todo_v3.task_json(t) INTO row_after FROM todo_v3.tasks t WHERE workspace_id=w AND id=target;
 IF row_after?'executionHold' OR row_after-ARRAY['revision','updatedAt'] IS DISTINCT FROM row_before-ARRAY['revision','updatedAt'] THEN RAISE EXCEPTION 'hold release modified other fields';END IF;
 RAISE NOTICE 'V3_EXECUTION_HOLD_OK';
END $$;
ROLLBACK;
