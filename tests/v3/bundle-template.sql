BEGIN;
DO $$
DECLARE w uuid:='10000000-0000-4000-8000-000000098401'; actor uuid:='20000000-0000-4000-8000-000000098401'; d uuid:='30000000-0000-4000-8000-000000098401'; a uuid:='40000000-0000-4000-8000-000000098401'; b uuid:='40000000-0000-4000-8000-000000098402'; ck uuid:='40000000-0000-4000-8000-000000098403'; c uuid:='40000000-0000-4000-8000-000000098404'; e uuid:='40000000-0000-4000-8000-000000098405'; l uuid; envelope jsonb; base jsonb; child jsonb; commands jsonb; r jsonb; projected jsonb;
BEGIN
 PERFORM todo_v3.handshake(actor,w,d,true);
 SELECT id INTO l FROM todo_v3.lists WHERE workspace_id=w;
 envelope:=jsonb_build_object('protocolVersion',1,'workspaceId',w,'deviceId',d,'generation','1','predecessor',NULL,'operationId','50000000-0000-4000-8000-000000098401');
 base:=jsonb_build_object('type','task.create','id',a,'listId',l,'title','Prepare','notes','','priority',2,'initial',jsonb_build_object('durationMinutes',30,'points',0,'startDate','2028-02-29'));
 child:=base||jsonb_build_object('id',b,'title','Review','parent',jsonb_build_object('id',a,'revision','1'),'initial',jsonb_build_object('durationMinutes',45,'points',0,'startDate','2028-03-01','deadlineDate','2028-03-02','dependsOn',jsonb_build_array(a)));
 commands:=jsonb_build_array(base,child,jsonb_build_object('type','checklist.create','id',ck,'taskId',b,'text','Test','sortKey','0001000000000000'));
 r:=todo_v3.push(actor,envelope||jsonb_build_object('command',jsonb_build_object('type','transaction.apply','id',a,'commands',commands)));
 IF r->>'status'<>'accepted' THEN RAISE EXCEPTION 'bundle create failed: %',r;END IF;
 SELECT todo_v3.task_json(t) INTO projected FROM todo_v3.tasks t WHERE workspace_id=w AND id=b;
 IF projected->'dependsOn' IS DISTINCT FROM jsonb_build_array(a) OR projected->>'parentId' IS DISTINCT FROM a::text OR projected->'deadline' IS DISTINCT FROM '{"kind":"date","date":"2028-03-02"}'::jsonb THEN RAISE EXCEPTION 'invalid child projection: %',projected;END IF;
 IF NOT EXISTS(SELECT 1 FROM todo_v3.checklist_items WHERE workspace_id=w AND id=ck AND task_id=b AND NOT done) THEN RAISE EXCEPTION 'missing checklist';END IF;
 -- A failed second command must roll back the first creation and its identity.
 commands:=jsonb_build_array(base||jsonb_build_object('id',c),base||jsonb_build_object('id',e,'initial',jsonb_build_object('durationMinutes',30,'points',0,'startDate',NULL,'dependsOn',jsonb_build_array('40000000-0000-4000-8000-000000098499'))));
 r:=todo_v3.push(actor,envelope||jsonb_build_object('operationId','50000000-0000-4000-8000-000000098402','command',jsonb_build_object('type','transaction.apply','id',c,'commands',commands)));
 IF r->>'status'='accepted' OR EXISTS(SELECT 1 FROM todo_v3.entity_ids WHERE workspace_id=w AND id IN(c,e)) THEN RAISE EXCEPTION 'bundle was not atomic: %',r;END IF;
 RAISE NOTICE 'V3_BUNDLE_TEMPLATE_OK';
END $$;
ROLLBACK;
