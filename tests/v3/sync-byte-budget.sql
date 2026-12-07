-- Disposable cluster only. Roll back all synthetic records.
BEGIN;
DO $$
DECLARE w uuid:='10000000-0000-4000-8000-000000099001'; actor uuid:='20000000-0000-4000-8000-000000099001'; d uuid:='30000000-0000-4000-8000-000000099001';
 l uuid; target uuid; p jsonb; first_page jsonb; manifest jsonb; frame jsonb; rows jsonb; after_id uuid; n integer; i integer; total integer:=0; previous uuid; body jsonb;
BEGIN
 PERFORM todo_v3.handshake(actor,w,d,true);
 SELECT id INTO l FROM todo_v3.lists WHERE workspace_id=w;
 FOR i IN 1..36 LOOP
  target:=('40000000-0000-4000-8000-'||lpad(i::text,12,'0'))::uuid;
  INSERT INTO todo_v3.entity_ids VALUES(w,target,'task');
  INSERT INTO todo_v3.tasks(workspace_id,id,list_id,title,notes,priority,status,created_at,updated_at)
   VALUES(w,target,l,'budget fixture',repeat('汉',100000),0,'pending',now(),now());
 END LOOP;
 IF todo_v3.sync_response_bytes()<>8388608 THEN RAISE EXCEPTION 'unexpected DB byte budget';END IF;
 IF has_function_privilege('authenticated','todo_v3.sync_response_bytes()','EXECUTE') OR has_function_privilege('anon','todo_v3.sync_response_bytes()','EXECUTE') THEN RAISE EXCEPTION 'unexpected public budget grant';END IF;
 p:=todo_v3.bootstrap_page(actor,w,d,1,NULL,NULL,100);first_page:=p;
 IF p->'next'='null'::jsonb OR jsonb_array_length(p->'rows')>=37 OR octet_length(p::text)>todo_v3.sync_response_bytes() THEN RAISE EXCEPTION 'unbounded bootstrap';END IF;
 LOOP
  n:=jsonb_array_length(p->'rows');total:=total+n;
  IF n=0 OR octet_length(p::text)>todo_v3.sync_response_bytes() THEN RAISE EXCEPTION 'invalid byte page';END IF;
  FOR body IN SELECT value FROM jsonb_array_elements(p->'rows') LOOP
   target:=(body->>'id')::uuid;
   IF previous IS NOT NULL AND target<=previous THEN RAISE EXCEPTION 'unordered or duplicate row';END IF;
   previous:=target;
  END LOOP;
  EXIT WHEN p->'next'='null'::jsonb;
  after_id:=(p->>'next')::uuid;
  IF after_id<>previous THEN RAISE EXCEPTION 'invalid continuation';END IF;
  p:=todo_v3.bootstrap_page(actor,w,d,1,0,after_id,100);
 END LOOP;
 IF total<>37 THEN RAISE EXCEPTION 'lost bootstrap rows';END IF;
 BEGIN
  PERFORM todo_v3.bootstrap(actor,w,d,1);
  RAISE EXCEPTION 'unpaged bootstrap bypass';
 EXCEPTION WHEN SQLSTATE 'TV301' THEN NULL;END;
 -- Two complete 18-row frames fit separately, but not together.
 SELECT jsonb_agg(todo_v3.task_json(t) ORDER BY id) INTO rows FROM (SELECT * FROM todo_v3.tasks WHERE workspace_id=w ORDER BY id LIMIT 18) t;
 INSERT INTO todo_v3.commits VALUES(w,1,rows);
 SELECT jsonb_agg(todo_v3.task_json(t) ORDER BY id) INTO rows FROM (SELECT * FROM todo_v3.tasks WHERE workspace_id=w ORDER BY id OFFSET 18 LIMIT 18) t;
 INSERT INTO todo_v3.commits VALUES(w,2,rows);
 UPDATE todo_v3.workspaces SET head=2 WHERE id=w;
 p:=todo_v3.bootstrap_page(actor,w,d,1,0,(first_page->>'next')::uuid,100);
 IF p->>'status'<>'restart' OR p->>'cursor'<>'2' THEN RAISE EXCEPTION 'mixed snapshot heads';END IF;
 p:=todo_v3.pull(actor,w,d,1,0,50);
 IF p->>'head'<>'2' OR jsonb_array_length(p->'commits')<>1 OR p->'commits'->0->>'to'<>'1' OR jsonb_array_length(p->'commits'->0->'changes')<>18 OR octet_length(p::text)>todo_v3.sync_response_bytes() THEN RAISE EXCEPTION 'partial or unbounded commit';END IF;
 p:=todo_v3.pull(actor,w,d,1,1,50);
 IF jsonb_array_length(p->'commits')<>1 OR p->'commits'->0->>'from'<>'1' OR p->'commits'->0->>'to'<>'2' OR jsonb_array_length(p->'commits'->0->'changes')<>18 OR octet_length(p::text)>todo_v3.sync_response_bytes() THEN RAISE EXCEPTION 'lost frame';END IF;
 SELECT jsonb_agg(todo_v3.task_json(t) ORDER BY id) INTO rows FROM (SELECT * FROM todo_v3.tasks WHERE workspace_id=w ORDER BY id LIMIT 30) t;
 INSERT INTO todo_v3.commits VALUES(w,3,rows);UPDATE todo_v3.workspaces SET head=3 WHERE id=w;
 p:=todo_v3.pull(actor,w,d,1,1,50);
 IF jsonb_array_length(p->'commits')<>1 OR p->'commits'->0->>'to'<>'2' THEN RAISE EXCEPTION 'valid prefix lost before large frame';END IF;
 p:=todo_v3.pull(actor,w,d,1,2,50);
 IF p->>'status'<>'fragment-required' OR p->>'from'<>'2' OR p->>'to'<>'3' OR (p->>'total')::int<>30 THEN RAISE EXCEPTION 'missing fragment manifest';END IF;
 manifest:=p; frame:='[]'::jsonb; n:=0;
 LOOP
  p:=todo_v3.commit_fragment(actor,w,d,1,2,n);
  IF p->>'fingerprint'<>manifest->>'fingerprint' OR (p->>'offset')::int<>n OR octet_length(p::text)>todo_v3.sync_response_bytes() THEN RAISE EXCEPTION 'fragment metadata mismatch';END IF;
  frame:=frame||(p->'changes'); n:=n+jsonb_array_length(p->'changes');
  EXIT WHEN p->'next'='null'::jsonb;
  IF (p->>'next')::int<>n THEN RAISE EXCEPTION 'fragment gap';END IF;
 END LOOP;
 IF n<>30 OR frame<>rows THEN RAISE EXCEPTION 'fragment reconstruction mismatch';END IF;
 BEGIN
  PERFORM todo_v3.commit_fragment(actor,w,d,1,2,30);RAISE EXCEPTION 'invalid offset allowed';
 EXCEPTION WHEN SQLSTATE '22023' THEN NULL;END;
 UPDATE todo_v3.workspaces SET floor=3 WHERE id=w;
 p:=todo_v3.commit_fragment(actor,w,d,1,2,0);
 IF p<>jsonb_build_object('status','reset-required','head','3') THEN RAISE EXCEPTION 'lost fragment compaction reset';END IF;
 UPDATE todo_v3.workspaces SET floor=0 WHERE id=w;
 IF (SELECT head FROM todo_v3.workspaces WHERE id=w)<>3 OR (SELECT count(*) FROM todo_v3.commits WHERE workspace_id=w)<>3 THEN RAISE EXCEPTION 'read modified history';END IF;
 -- Corrupted commit sequences must not be reported as successful pages.
 DELETE FROM todo_v3.commits WHERE workspace_id=w AND cursor=2 RETURNING changes INTO frame;
 BEGIN
  PERFORM todo_v3.pull(actor,w,d,1,1,50);
  RAISE EXCEPTION 'gap not detected';
 EXCEPTION WHEN raise_exception THEN
  IF SQLERRM<>'commit sequence gap' THEN RAISE;END IF;
 END;
 INSERT INTO todo_v3.commits VALUES(w,2,frame);
 -- A compacted prefix still requests a bootstrap, never an incomplete pull.
 UPDATE todo_v3.workspaces SET floor=1 WHERE id=w;
 p:=todo_v3.pull(actor,w,d,1,0,50);
 IF p<>jsonb_build_object('status','reset-required','head','3') THEN RAISE EXCEPTION 'lost compaction reset';END IF;
 UPDATE todo_v3.workspaces SET floor=0 WHERE id=w;
 BEGIN
  PERFORM todo_v3.pull('20000000-0000-4000-8000-000000099002',w,d,1,0,50);RAISE EXCEPTION 'unauthorized budget read';
 EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 RAISE NOTICE 'V3_DB_SYNC_BYTE_BUDGET_OK rows=% first_page=% first_page_bytes=%',total,jsonb_array_length(first_page->'rows'),octet_length(first_page::text);
END $$;
-- Prove the actual production-role RPC (not only owner calls) is bounded.
SET LOCAL ROLE service_role;
DO $$
DECLARE w uuid:='10000000-0000-4000-8000-000000099001'; a uuid:='20000000-0000-4000-8000-000000099001'; d uuid:='30000000-0000-4000-8000-000000099001'; p jsonb; scope jsonb;
BEGIN
 scope:=jsonb_build_object('workspaceId',w,'deviceId',d,'generation','1');
 p:=public.todo_v3_sync_epoch2(a,'bootstrap-page',scope||jsonb_build_object('expected',NULL,'afterId',NULL,'limit',100));
 IF p->'next'='null'::jsonb OR octet_length(p::text)>todo_v3.sync_response_bytes() THEN RAISE EXCEPTION 'gateway bootstrap bypass';END IF;
 p:=public.todo_v3_sync_epoch2(a,'pull',scope||jsonb_build_object('cursor','1','limit',50));
 IF p->'commits'->0->>'to'<>'2' OR jsonb_array_length(p->'commits')<>1 THEN RAISE EXCEPTION 'gateway lost valid prefix';END IF;
 p:=public.todo_v3_sync_epoch2(a,'pull',scope||jsonb_build_object('cursor','2','limit',50));
 IF p->>'status'<>'fragment-required' THEN RAISE EXCEPTION 'gateway manifest missing';END IF;
 p:=public.todo_v3_commit_fragment_epoch2(a,scope||jsonb_build_object('cursor','2','offset',0));
 IF p->>'status'<>'ok' OR p->'next'='null'::jsonb OR octet_length(p::text)>todo_v3.sync_response_bytes() THEN RAISE EXCEPTION 'gateway fragment invalid';END IF;
 IF has_function_privilege('authenticated','public.todo_v3_commit_fragment_epoch2(uuid,jsonb)','EXECUTE') OR has_function_privilege('anon','public.todo_v3_commit_fragment_epoch2(uuid,jsonb)','EXECUTE') THEN RAISE EXCEPTION 'fragment gateway exposed';END IF;
 BEGIN
  PERFORM public.todo_v3_commit_fragment_epoch2(a,scope||jsonb_build_object('generation','2','cursor','2','offset',0));RAISE EXCEPTION 'fragment generation bypass';
 EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 BEGIN
  PERFORM public.todo_v3_sync_epoch2(a,'pull',scope||jsonb_build_object('generation','2','cursor','0','limit',50));
  RAISE EXCEPTION 'gateway accepted invalid generation';
 EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 RAISE NOTICE 'V3_DB_SYNC_GATEWAY_BUDGET_OK';
END $$;
RESET ROLE;
ROLLBACK;
