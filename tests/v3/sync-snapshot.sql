BEGIN;
DO $$
DECLARE w uuid:='10000000-0000-4000-8000-000000099011'; a uuid:='20000000-0000-4000-8000-000000099011'; d uuid:='30000000-0000-4000-8000-000000099011'; d2 uuid:='30000000-0000-4000-8000-000000099012';
 m jsonb; p jsonb; sid uuid; ids uuid[]:='{}'; i integer; l uuid;
BEGIN
 PERFORM todo_v3.handshake(a,w,d,true);PERFORM todo_v3.handshake(a,w,d2,false);
 SELECT id INTO l FROM todo_v3.lists WHERE workspace_id=w;
 INSERT INTO todo_v3.entity_ids SELECT w,('40000000-0000-4000-8000-'||lpad(seq.n::text,12,'0'))::uuid,'task' FROM generate_series(1,105) AS seq(n);
 INSERT INTO todo_v3.tasks(workspace_id,id,list_id,title,notes,priority,status,created_at,updated_at)
 SELECT w,id,l,'snapshot fixture','',0,'pending',now(),now() FROM todo_v3.entity_ids WHERE workspace_id=w AND kind='task';
 m:=todo_v3.snapshot_open(a,w,d,1);sid:=(m->>'snapshotId')::uuid;
 IF m->>'total'<>'106' OR m->>'cursor'<>'0' THEN RAISE EXCEPTION 'bad manifest';END IF;
 p:=todo_v3.snapshot_page(a,w,d,1,sid,NULL);
 IF jsonb_array_length(p->'rows')<>100 OR p->'next'='null'::jsonb THEN RAISE EXCEPTION 'bad first page';END IF;
 IF (todo_v3.snapshot_page(a,w,d2,1,sid,NULL)->>'status')<>'expired' THEN RAISE EXCEPTION 'cross-device disclosure';END IF;
 PERFORM todo_v3.snapshot_close(a,w,d2,1,sid);
 IF (todo_v3.snapshot_page(a,w,d,1,sid,NULL)->>'status')<>'ok' THEN RAISE EXCEPTION 'cross-device close';END IF;
 BEGIN
  PERFORM todo_v3.snapshot_page(a,w,d,2,sid,NULL);RAISE EXCEPTION 'generation bypass';
 EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 BEGIN
  PERFORM todo_v3.snapshot_page(a,w,d,1,sid,'40000000-0000-4000-8000-999999999999');RAISE EXCEPTION 'anchor bypass';
 EXCEPTION WHEN SQLSTATE '22023' THEN NULL;END;
 UPDATE todo_v3.tasks SET title='updated after open',revision=2 WHERE workspace_id=w;
 UPDATE todo_v3.workspaces SET head=1 WHERE id=w;
 p:=todo_v3.snapshot_page(a,w,d,1,sid,(p->>'next')::uuid);
 IF p->>'cursor'<>'0' OR jsonb_array_length(p->'rows')<>6 OR p->'next'<>'null'::jsonb OR EXISTS(SELECT 1 FROM jsonb_array_elements(p->'rows') x WHERE x->>'title'='updated after open') THEN RAISE EXCEPTION 'mixed snapshot';END IF;
 UPDATE todo_v3.workspaces SET floor=1 WHERE id=w;
 IF todo_v3.snapshot_page(a,w,d,1,sid,NULL)->>'status'<>'expired' THEN RAISE EXCEPTION 'compaction fence missing';END IF;
 PERFORM todo_v3.snapshot_close(a,w,d,1,sid);
 IF EXISTS(SELECT 1 FROM todo_v3.sync_snapshot_rows WHERE workspace_id=w) THEN RAISE EXCEPTION 'close did not cascade';END IF;
 FOR i IN 1..8 LOOP
  m:=todo_v3.snapshot_open(a,w,d,1);ids:=array_append(ids,(m->>'snapshotId')::uuid);
 END LOOP;
 BEGIN
  PERFORM todo_v3.snapshot_open(a,w,d,1);RAISE EXCEPTION 'quota bypass';
 EXCEPTION WHEN SQLSTATE 'TV301' THEN NULL;END;
 IF (SELECT count(*) FROM todo_v3.sync_snapshots WHERE workspace_id=w)<>8 THEN RAISE EXCEPTION 'quota not atomic';END IF;
 UPDATE todo_v3.sync_snapshots SET expires_at=clock_timestamp()-interval '1 second' WHERE workspace_id=w;
 IF todo_v3.snapshot_page(a,w,d,1,ids[1],NULL)->>'status'<>'expired' THEN RAISE EXCEPTION 'expired data returned';END IF;
 IF todo_v3.cleanup_sync_snapshots(2)<>2 THEN RAISE EXCEPTION 'cleanup not bounded';END IF;
 m:=todo_v3.snapshot_open(a,w,d,1);sid:=(m->>'snapshotId')::uuid;
 IF (SELECT count(*) FROM todo_v3.sync_snapshots WHERE workspace_id=w)<>1 THEN RAISE EXCEPTION 'expired quota not reclaimed';END IF;
 UPDATE todo_v3.devices SET revoked=true WHERE workspace_id=w AND device_id=d;
 BEGIN
  PERFORM todo_v3.snapshot_page(a,w,d,1,sid,NULL);RAISE EXCEPTION 'revoked snapshot readable';
 EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 UPDATE todo_v3.devices SET revoked=false WHERE workspace_id=w AND device_id=d;
 IF has_function_privilege('authenticated','public.todo_v3_snapshot_epoch2(uuid,text,jsonb)','EXECUTE') OR has_function_privilege('anon','public.todo_v3_snapshot_epoch2(uuid,text,jsonb)','EXECUTE') OR has_function_privilege('todo_v3_backend','todo_v3.cleanup_sync_snapshots(integer)','EXECUTE') THEN RAISE EXCEPTION 'snapshot privilege leak';END IF;
 RAISE NOTICE 'V3_FIXED_SNAPSHOT_SQL_OK';
END $$;
SET LOCAL ROLE service_role;
DO $$
DECLARE w uuid:='10000000-0000-4000-8000-000000099011'; a uuid:='20000000-0000-4000-8000-000000099011'; d uuid:='30000000-0000-4000-8000-000000099011'; s jsonb; m jsonb; p jsonb;
BEGIN
 s:=jsonb_build_object('workspaceId',w,'deviceId',d,'generation','1');
 m:=public.todo_v3_snapshot_epoch2(a,'snapshot-open',s);
 p:=public.todo_v3_snapshot_epoch2(a,'snapshot-page',s||jsonb_build_object('snapshotId',m->'snapshotId','afterId',NULL));
 IF p->>'status'<>'ok' THEN RAISE EXCEPTION 'gateway read failed';END IF;
 PERFORM public.todo_v3_snapshot_epoch2(a,'snapshot-close',s||jsonb_build_object('snapshotId',m->'snapshotId'));
 RAISE NOTICE 'V3_FIXED_SNAPSHOT_RPC_OK';
END $$;
RESET ROLE;
-- Lower only the quota inside this rolled-back fixture. Force rejection
-- after some rows have been inserted and verify the whole image rolls back.
CREATE OR REPLACE FUNCTION todo_v3.sync_snapshot_bytes() RETURNS integer LANGUAGE sql IMMUTABLE SET search_path='' AS $$ SELECT 8192 $$;
DO $$
DECLARE w uuid:='10000000-0000-4000-8000-000000099011'; a uuid:='20000000-0000-4000-8000-000000099011'; d uuid:='30000000-0000-4000-8000-000000099011'; headers bigint; bodies bigint;
BEGIN
 SELECT count(*) INTO headers FROM todo_v3.sync_snapshots WHERE workspace_id=w;
 SELECT count(*) INTO bodies FROM todo_v3.sync_snapshot_rows WHERE workspace_id=w;
 BEGIN
  PERFORM todo_v3.snapshot_open(a,w,d,1);RAISE EXCEPTION 'byte quota bypass';
 EXCEPTION WHEN SQLSTATE 'TV301' THEN NULL;END;
 IF headers<>(SELECT count(*) FROM todo_v3.sync_snapshots WHERE workspace_id=w) OR bodies<>(SELECT count(*) FROM todo_v3.sync_snapshot_rows WHERE workspace_id=w) THEN RAISE EXCEPTION 'partial quota snapshot persisted';END IF;
 RAISE NOTICE 'V3_SNAPSHOT_QUOTA_ROLLBACK_OK';
END $$;
ROLLBACK;
