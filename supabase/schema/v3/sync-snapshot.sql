-- Fixed, short-lived bootstrap images. Install only in independent V3.
BEGIN;
CREATE TABLE todo_v3.sync_snapshots(
 workspace_id uuid NOT NULL REFERENCES todo_v3.workspaces(id),
 id uuid NOT NULL, device_id uuid NOT NULL, generation bigint NOT NULL CHECK(generation>0),
 cursor bigint NOT NULL CHECK(cursor>=0), expires_at timestamptz NOT NULL,
 row_count integer NOT NULL CHECK(row_count BETWEEN 0 AND 100000),
 byte_count bigint NOT NULL CHECK(byte_count BETWEEN 0 AND 134217728),
 PRIMARY KEY(workspace_id,id),
 FOREIGN KEY(workspace_id,device_id) REFERENCES todo_v3.devices(workspace_id,device_id)
);
CREATE INDEX sync_snapshots_expiry ON todo_v3.sync_snapshots(expires_at,workspace_id,id);
CREATE TABLE todo_v3.sync_snapshot_rows(
 workspace_id uuid NOT NULL,snapshot_id uuid NOT NULL,id uuid NOT NULL,body jsonb NOT NULL,
 PRIMARY KEY(workspace_id,snapshot_id,id),
 FOREIGN KEY(workspace_id,snapshot_id) REFERENCES todo_v3.sync_snapshots(workspace_id,id) ON DELETE CASCADE
);
ALTER TABLE todo_v3.sync_snapshots ENABLE ROW LEVEL SECURITY;
ALTER TABLE todo_v3.sync_snapshot_rows ENABLE ROW LEVEL SECURITY;
CREATE POLICY backend_snapshots ON todo_v3.sync_snapshots TO todo_v3_backend USING(true) WITH CHECK(true);
CREATE POLICY backend_snapshot_rows ON todo_v3.sync_snapshot_rows TO todo_v3_backend USING(true) WITH CHECK(true);
GRANT SELECT,INSERT,UPDATE,DELETE ON todo_v3.sync_snapshots TO todo_v3_backend;
GRANT SELECT,INSERT ON todo_v3.sync_snapshot_rows TO todo_v3_backend;
CREATE FUNCTION todo_v3.sync_snapshot_bytes() RETURNS integer LANGUAGE sql IMMUTABLE SET search_path='' AS $$ SELECT 134217728 $$;
CREATE FUNCTION todo_v3.snapshot_open(actor uuid,w uuid,d uuid,g bigint) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE h bigint; sid uuid:=gen_random_uuid(); entry record; body jsonb; n integer; bytes bigint:=0; items integer:=0; used bigint; active integer; expiry timestamptz;
BEGIN
 -- Serialize creation/quota and authoritative writes only during materialization.
 SELECT head INTO h FROM todo_v3.workspaces WHERE id=w FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'unknown workspace' USING ERRCODE='42501';END IF;
 PERFORM todo_v3.authorize(actor,w,d,g,false);
 DELETE FROM todo_v3.sync_snapshots WHERE workspace_id=w AND expires_at<=clock_timestamp();
 SELECT count(*),coalesce(sum(byte_count),0) INTO active,used FROM todo_v3.sync_snapshots WHERE workspace_id=w;
 IF active>=8 THEN RAISE EXCEPTION 'snapshot quota exhausted' USING ERRCODE='TV301';END IF;
 expiry:=clock_timestamp()+interval '10 minutes';
 INSERT INTO todo_v3.sync_snapshots VALUES(w,sid,d,g,h,expiry,0,0);
 FOR entry IN SELECT id,kind FROM todo_v3.entity_ids WHERE workspace_id=w ORDER BY id LOOP
  body:=todo_v3.entity_json(w,entry.id,entry.kind);
  n:=octet_length(body::text)+2;
  items:=items+1;bytes:=bytes+n;
  IF items>100000 OR bytes>todo_v3.sync_snapshot_bytes() OR used+bytes>268435456 OR n>todo_v3.sync_response_bytes()-512 THEN
   RAISE EXCEPTION 'snapshot quota exhausted' USING ERRCODE='TV301';
  END IF;
  INSERT INTO todo_v3.sync_snapshot_rows VALUES(w,sid,entry.id,body);
 END LOOP;
 -- TTL starts after the image is complete, not before materialization.
 expiry:=clock_timestamp()+interval '10 minutes';
 UPDATE todo_v3.sync_snapshots SET row_count=items,byte_count=bytes,expires_at=expiry WHERE workspace_id=w AND id=sid;
 RETURN jsonb_build_object('workspaceId',w,'snapshotId',sid,'cursor',h::text,'total',items);
END $$;
CREATE FUNCTION todo_v3.snapshot_page(actor uuid,w uuid,d uuid,g bigint,sid uuid,after_id uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE h bigint; f bigint; s todo_v3.sync_snapshots%ROWTYPE; entry record; items jsonb[]:='{}'; next_id uuid; more boolean:=false; bytes integer; n integer; envelope jsonb;
BEGIN
 SELECT head,floor INTO h,f FROM todo_v3.workspaces WHERE id=w FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'unknown workspace' USING ERRCODE='42501';END IF;
 PERFORM todo_v3.authorize(actor,w,d,g,false);
 IF sid IS NULL THEN RAISE EXCEPTION 'invalid snapshot' USING ERRCODE='22023';END IF;
 SELECT * INTO s FROM todo_v3.sync_snapshots WHERE workspace_id=w AND id=sid AND device_id=d AND generation=g FOR SHARE;
 IF NOT FOUND OR s.expires_at<=clock_timestamp() OR s.cursor<f THEN RETURN jsonb_build_object('status','expired','workspaceId',w,'snapshotId',sid);END IF;
 IF after_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM todo_v3.sync_snapshot_rows WHERE workspace_id=w AND snapshot_id=sid AND id=after_id) THEN RAISE EXCEPTION 'invalid snapshot anchor' USING ERRCODE='22023';END IF;
 envelope:=jsonb_build_object('status','ok','workspaceId',w,'snapshotId',sid,'cursor',s.cursor::text,'total',s.row_count,'rows','[]'::jsonb,'next',w);
 bytes:=octet_length(envelope::text);
 FOR entry IN SELECT id,body FROM todo_v3.sync_snapshot_rows WHERE workspace_id=w AND snapshot_id=sid AND (after_id IS NULL OR id>after_id) ORDER BY id LIMIT 101 LOOP
  IF cardinality(items)=100 THEN more:=true;EXIT;END IF;
  n:=octet_length(entry.body::text)+CASE WHEN cardinality(items)>0 THEN 2 ELSE 0 END;
  IF bytes+n>todo_v3.sync_response_bytes() THEN
   IF cardinality(items)=0 THEN RAISE EXCEPTION 'sync-response-too-large' USING ERRCODE='TV301';END IF;
   more:=true;EXIT;
  END IF;
  items:=array_append(items,entry.body);bytes:=bytes+n;next_id:=entry.id;
 END LOOP;
 RETURN envelope||jsonb_build_object('rows',to_jsonb(items),'next',CASE WHEN more THEN next_id ELSE NULL END);
END $$;
CREATE FUNCTION todo_v3.snapshot_close(actor uuid,w uuid,d uuid,g bigint,sid uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
BEGIN
 PERFORM 1 FROM todo_v3.workspaces WHERE id=w FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'unknown workspace' USING ERRCODE='42501';END IF;
 PERFORM todo_v3.authorize(actor,w,d,g,false);
 DELETE FROM todo_v3.sync_snapshots WHERE workspace_id=w AND id=sid AND device_id=d AND generation=g;
 RETURN '{"ok":true}'::jsonb;
END $$;
-- Bounded operator-only cleanup of abandoned images, including inactive workspaces.
CREATE FUNCTION todo_v3.cleanup_sync_snapshots(batch_size integer) RETURNS integer LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE n integer;
BEGIN
 IF batch_size IS NULL OR batch_size NOT BETWEEN 1 AND 100 THEN RAISE EXCEPTION 'invalid cleanup limit' USING ERRCODE='22023';END IF;
 WITH expired AS (SELECT workspace_id,id FROM todo_v3.sync_snapshots WHERE expires_at<=clock_timestamp() ORDER BY expires_at,workspace_id,id LIMIT batch_size FOR UPDATE SKIP LOCKED)
 DELETE FROM todo_v3.sync_snapshots s USING expired e WHERE s.workspace_id=e.workspace_id AND s.id=e.id;
 GET DIAGNOSTICS n=ROW_COUNT;RETURN n;
END $$;
REVOKE EXECUTE ON FUNCTION todo_v3.sync_snapshot_bytes(),todo_v3.snapshot_open(uuid,uuid,uuid,bigint),todo_v3.snapshot_page(uuid,uuid,uuid,bigint,uuid,uuid),todo_v3.snapshot_close(uuid,uuid,uuid,bigint,uuid),todo_v3.cleanup_sync_snapshots(integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION todo_v3.sync_snapshot_bytes(),todo_v3.snapshot_open(uuid,uuid,uuid,bigint),todo_v3.snapshot_page(uuid,uuid,uuid,bigint,uuid,uuid),todo_v3.snapshot_close(uuid,uuid,uuid,bigint,uuid) TO todo_v3_backend;
CREATE FUNCTION public.todo_v3_snapshot_epoch2(p_actor uuid,p_action text,p_payload jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE w uuid:=(p_payload->>'workspaceId')::uuid; d uuid:=(p_payload->>'deviceId')::uuid; g bigint:=(p_payload->>'generation')::bigint; sid uuid:=(p_payload->>'snapshotId')::uuid;
BEGIN
 CASE p_action
 WHEN 'snapshot-open' THEN RETURN todo_v3.snapshot_open(p_actor,w,d,g);
 WHEN 'snapshot-page' THEN RETURN todo_v3.snapshot_page(p_actor,w,d,g,sid,(p_payload->>'afterId')::uuid);
 WHEN 'snapshot-close' THEN RETURN todo_v3.snapshot_close(p_actor,w,d,g,sid);
 ELSE RAISE EXCEPTION 'invalid snapshot action' USING ERRCODE='22023';
 END CASE;
END $$;
REVOKE EXECUTE ON FUNCTION public.todo_v3_snapshot_epoch2(uuid,text,jsonb) FROM PUBLIC,anon,authenticated,todo_v3_backend;
GRANT EXECUTE ON FUNCTION public.todo_v3_snapshot_epoch2(uuid,text,jsonb) TO service_role;
NOTIFY pgrst, 'reload schema';
COMMIT;
