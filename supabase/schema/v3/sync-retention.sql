-- Independent V3 retention policy. No scheduling or destructive execution on install.
BEGIN;
-- Existing devices get a full grace window on upgrade. Only a successful,
-- non-regressive acknowledgement at or above the floor renews the lease.
ALTER TABLE todo_v3.devices ADD COLUMN last_ack_at timestamptz NOT NULL DEFAULT statement_timestamp();
GRANT UPDATE(last_ack_at) ON todo_v3.devices TO todo_v3_backend;
CREATE INDEX devices_retention_lease ON todo_v3.devices(workspace_id,last_ack_at,ack_cursor) WHERE NOT revoked;
CREATE OR REPLACE FUNCTION todo_v3.ack(actor uuid,w uuid,d uuid,g bigint,confirmed bigint) RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE h bigint;f bigint;
BEGIN
 SELECT head,floor INTO h,f FROM todo_v3.workspaces WHERE id=w FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'unknown workspace' USING ERRCODE='42501';END IF;
 PERFORM todo_v3.authorize(actor,w,d,g,false);
 IF confirmed IS NULL OR confirmed<0 OR confirmed>h THEN RAISE EXCEPTION 'invalid acknowledgement';END IF;
 UPDATE todo_v3.devices SET last_ack_at=CASE WHEN confirmed>=f AND confirmed>=ack_cursor THEN greatest(last_ack_at,statement_timestamp()) ELSE last_ack_at END,
  ack_cursor=greatest(ack_cursor,confirmed) WHERE workspace_id=w AND device_id=d;
END $$;

-- An operator-only, bounded retention pass. Never revokes a device or deletes
-- receipts, entity identities, tombstones, or live state. Recent devices and
-- valid fixed images pin history; dormant devices recover via existing reset.
-- Retain the latest 1000 commit cursors, NOT 30 days of commit timestamps.
CREATE FUNCTION todo_v3.compact_retained(w uuid,batch_size integer) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE h bigint;f bigint;cut bigint;device_pin bigint;snapshot_pin bigint;n integer;as_of timestamptz:=statement_timestamp();recent integer;dormant integer;
BEGIN
 IF batch_size IS NULL OR batch_size NOT BETWEEN 1 AND 1000 THEN RAISE EXCEPTION 'invalid retention batch' USING ERRCODE='22023';END IF;
 SELECT head,floor INTO h,f FROM todo_v3.workspaces WHERE id=w FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'unknown workspace' USING ERRCODE='22023';END IF;
 SELECT min(ack_cursor) FILTER(WHERE last_ack_at>=as_of-interval '30 days'),
  count(*) FILTER(WHERE last_ack_at>=as_of-interval '30 days'),
  count(*) FILTER(WHERE last_ack_at<as_of-interval '30 days')
 INTO device_pin,recent,dormant FROM todo_v3.devices WHERE workspace_id=w AND NOT revoked;
 SELECT min(s.cursor) INTO snapshot_pin FROM todo_v3.sync_snapshots s
 JOIN todo_v3.devices d ON d.workspace_id=s.workspace_id AND d.device_id=s.device_id
 WHERE s.workspace_id=w AND s.expires_at>as_of AND s.cursor>=f AND NOT d.revoked AND d.generation=s.generation;
 cut:=greatest(f,least(greatest(0,h-1000),coalesce(device_pin,h),coalesce(snapshot_pin,h),f+least(batch_size::bigint,h-f)));
 IF cut>f THEN
  DELETE FROM todo_v3.commits WHERE workspace_id=w AND cursor>f AND cursor<=cut;
  GET DIAGNOSTICS n=ROW_COUNT;
  IF n<>cut-f THEN RAISE EXCEPTION 'retention commit gap';END IF;
  UPDATE todo_v3.workspaces SET floor=cut WHERE id=w;
 ELSE n:=0;END IF;
 RETURN jsonb_build_object('head',h::text,'beforeFloor',f::text,'floor',cut::text,'deleted',n,'recentDevices',recent,'dormantDevices',dormant,'devicePin',device_pin::text,'snapshotPin',snapshot_pin::text);
END $$;

-- Expired, compacted or irreversibly revoked images cannot be consumed.
-- Keep cleanup separate from the request path; skip a locked image rather
-- than wait on an in-flight reader. A batch counts images, not child rows.
CREATE OR REPLACE FUNCTION todo_v3.cleanup_sync_snapshots(batch_size integer) RETURNS integer LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE n integer;
BEGIN
 IF batch_size IS NULL OR batch_size NOT BETWEEN 1 AND 100 THEN RAISE EXCEPTION 'invalid cleanup limit' USING ERRCODE='22023';END IF;
 WITH expired AS (
  SELECT s.workspace_id,s.id FROM todo_v3.sync_snapshots s
  JOIN todo_v3.workspaces w ON w.id=s.workspace_id
  JOIN todo_v3.devices d ON d.workspace_id=s.workspace_id AND d.device_id=s.device_id
  WHERE s.expires_at<=statement_timestamp() OR s.cursor<w.floor OR d.revoked OR d.generation<>s.generation
  ORDER BY s.expires_at,s.workspace_id,s.id LIMIT batch_size FOR UPDATE OF s SKIP LOCKED
 )
 DELETE FROM todo_v3.sync_snapshots s USING expired e WHERE s.workspace_id=e.workspace_id AND s.id=e.id;
 GET DIAGNOSTICS n=ROW_COUNT;RETURN n;
END $$;
REVOKE EXECUTE ON FUNCTION todo_v3.compact_retained(uuid,integer),todo_v3.cleanup_sync_snapshots(integer) FROM PUBLIC,anon,authenticated,service_role,todo_v3_backend;
COMMIT;
