BEGIN;
DO $$
DECLARE w uuid:='10000000-0000-4000-8000-000000099020'; a uuid:='20000000-0000-4000-8000-000000099020';
 d1 uuid:='30000000-0000-4000-8000-000000099021'; d2 uuid:='30000000-0000-4000-8000-000000099022';
 d3 uuid:='30000000-0000-4000-8000-000000099023'; sid uuid; sid2 uuid; r jsonb; removed integer; old_ack timestamptz; m jsonb; l uuid;
BEGIN
 PERFORM todo_v3.handshake(a,w,d1,true);PERFORM todo_v3.handshake(a,w,d2,false);PERFORM todo_v3.handshake(a,w,d3,false);
 SELECT id INTO l FROM todo_v3.lists WHERE workspace_id=w;
 -- Deliberately synthetic consecutive frames; never mutate real history.
 INSERT INTO todo_v3.commits SELECT w,i,jsonb_build_array(todo_v3.entity_json(w,l,'list')) FROM generate_series(1,3000) i;
 UPDATE todo_v3.workspaces SET head=3000 WHERE id=w;
 PERFORM todo_v3.ack(a,w,d1,1,3000);
 PERFORM todo_v3.ack(a,w,d2,1,1500);
 -- A newly registered, unread device pins until its grace expires.
 r:=todo_v3.compact_retained(w,1000);
 IF r->>'floor'<>'0' OR r->>'recentDevices'<>'3' THEN RAISE EXCEPTION 'new device not protected';END IF;
 UPDATE todo_v3.devices SET last_ack_at=statement_timestamp()-interval '31 days' WHERE workspace_id=w AND device_id=d3;
 r:=todo_v3.compact_retained(w,1000);
 IF r->>'floor'<>'1000' OR r->>'deleted'<>'1000' OR r->>'dormantDevices'<>'1' THEN RAISE EXCEPTION 'bounded retention failed: %',r;END IF;
 r:=todo_v3.compact_retained(w,1000);
 IF r->>'floor'<>'1500' OR r->>'deleted'<>'500' THEN RAISE EXCEPTION 'recent ack pin failed';END IF;
 SELECT last_ack_at INTO old_ack FROM todo_v3.devices WHERE workspace_id=w AND device_id=d3;
 PERFORM todo_v3.ack(a,w,d3,1,100);
 IF (SELECT last_ack_at FROM todo_v3.devices WHERE workspace_id=w AND device_id=d3)<>old_ack THEN RAISE EXCEPTION 'below-floor ack renewed lease';END IF;
 IF todo_v3.pull(a,w,d3,1,100,50)->>'status'<>'reset-required' THEN RAISE EXCEPTION 'dormant device cannot reset';END IF;
 m:=todo_v3.snapshot_open(a,w,d3,1);sid:=(m->>'snapshotId')::uuid;
 IF m->>'cursor'<>'3000' THEN RAISE EXCEPTION 'dormant snapshot failed';END IF;
 PERFORM todo_v3.ack(a,w,d3,1,3000);
 IF (SELECT last_ack_at FROM todo_v3.devices WHERE workspace_id=w AND device_id=d3)<=old_ack THEN RAISE EXCEPTION 'recovered device lease not renewed';END IF;
 UPDATE todo_v3.devices SET last_ack_at=statement_timestamp()-interval '31 days' WHERE workspace_id=w AND device_id=d2;
 PERFORM todo_v3.ack(a,w,d2,1,3000);
 UPDATE todo_v3.devices SET last_ack_at=statement_timestamp()-interval '1 day' WHERE workspace_id=w AND device_id=d2;
 SELECT last_ack_at INTO old_ack FROM todo_v3.devices WHERE workspace_id=w AND device_id=d2;
 PERFORM todo_v3.ack(a,w,d2,1,2000);
 IF (SELECT last_ack_at FROM todo_v3.devices WHERE workspace_id=w AND device_id=d2)<>old_ack THEN RAISE EXCEPTION 'regressive ack renewed lease';END IF;
 PERFORM todo_v3.ack(a,w,d2,1,3000);
 IF (SELECT last_ack_at FROM todo_v3.devices WHERE workspace_id=w AND device_id=d2)<=old_ack THEN RAISE EXCEPTION 'valid repeated ack did not renew';END IF;
 -- Pin via valid snapshot cursor (synthetic older fixed image).
 UPDATE todo_v3.sync_snapshots SET cursor=1750 WHERE workspace_id=w AND id=sid;
 r:=todo_v3.compact_retained(w,1000);
 IF r->>'floor'<>'1750' OR r->>'snapshotPin'<>'1750' THEN RAISE EXCEPTION 'snapshot retention pin failed: %',r;END IF;
 PERFORM todo_v3.snapshot_close(a,w,d3,1,sid);
 r:=todo_v3.compact_retained(w,1000);
 IF r->>'floor'<>'2000' OR (SELECT count(*) FROM todo_v3.commits WHERE workspace_id=w)<>1000 THEN RAISE EXCEPTION 'minimum tail failed';END IF;
 IF EXISTS(SELECT 1 FROM todo_v3.devices WHERE workspace_id=w AND revoked) THEN RAISE EXCEPTION 'retention revoked device';END IF;
 -- A failed gap deletion must leave floor and remaining rows unchanged.
 INSERT INTO todo_v3.commits SELECT w,i,jsonb_build_array(todo_v3.entity_json(w,l,'list')) FROM generate_series(3001,3100) i;
 UPDATE todo_v3.workspaces SET head=3100 WHERE id=w;
 DELETE FROM todo_v3.commits WHERE workspace_id=w AND cursor=2002;
 BEGIN
  PERFORM todo_v3.compact_retained(w,1000);RAISE EXCEPTION 'gap not detected';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'retention commit gap' THEN RAISE;END IF;END;
 IF (SELECT floor FROM todo_v3.workspaces WHERE id=w)<>2000 OR NOT EXISTS(SELECT 1 FROM todo_v3.commits WHERE workspace_id=w AND cursor=2001) THEN RAISE EXCEPTION 'gap rollback failed';END IF;
 m:=todo_v3.snapshot_open(a,w,d1,1);sid:=(m->>'snapshotId')::uuid;
 m:=todo_v3.snapshot_open(a,w,d2,1);sid2:=(m->>'snapshotId')::uuid;
 PERFORM todo_v3.revoke_device(a,w,d1,1,d2);
 removed:=todo_v3.cleanup_sync_snapshots(1);
 IF removed<>1 OR EXISTS(SELECT 1 FROM todo_v3.sync_snapshot_rows WHERE workspace_id=w AND snapshot_id=sid2) OR NOT EXISTS(SELECT 1 FROM todo_v3.sync_snapshots WHERE workspace_id=w AND id=sid) THEN RAISE EXCEPTION 'revoked snapshot cleanup failed';END IF;
 UPDATE todo_v3.sync_snapshots SET cursor=1999 WHERE workspace_id=w AND id=sid;
 IF todo_v3.cleanup_sync_snapshots(1)<>1 THEN RAISE EXCEPTION 'compacted snapshot cleanup failed';END IF;
 IF EXISTS(SELECT 1 FROM unnest(ARRAY['anon','authenticated','service_role','todo_v3_backend']) AS roles(r) WHERE has_function_privilege(roles.r,'todo_v3.compact_retained(uuid,integer)','EXECUTE') OR has_function_privilege(roles.r,'todo_v3.cleanup_sync_snapshots(integer)','EXECUTE')) THEN RAISE EXCEPTION 'maintenance permission leak';END IF;
 RAISE NOTICE 'V3_RETENTION_LEASE_SNAPSHOT_GAP_OK';
END $$;
ROLLBACK;
