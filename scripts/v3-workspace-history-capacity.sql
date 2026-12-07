-- Operator-only exact logical counts/serialized UTF-8 payload bytes.
-- Invoke with psql -v workspace_id=<uuid> on the independent V3 database.
-- Full scan of one workspace's history; not suitable for frequent polling.
BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;
SET LOCAL statement_timeout='30s';
SET LOCAL lock_timeout='2s';
WITH scope AS (
 SELECT id,head,floor FROM todo_v3.workspaces WHERE id=:'workspace_id'::uuid
), receipts AS (
 SELECT count(*) AS rows,count(*) FILTER(WHERE r.request='{}'::jsonb AND r.receipt='{}'::jsonb) AS redacted_rows,
 count(r.undo_patch) AS undo_rows,coalesce(sum(octet_length(convert_to(r.request::text,'UTF8'))),0) AS request_bytes,
 coalesce(sum(octet_length(convert_to(r.receipt::text,'UTF8'))),0) AS receipt_bytes,
 coalesce(sum(octet_length(convert_to(r.undo_patch::text,'UTF8'))),0) AS undo_bytes
 FROM todo_v3.receipts r JOIN scope w ON w.id=r.workspace_id
), commits AS (
 SELECT count(*) AS rows,coalesce(sum(octet_length(convert_to(c.changes::text,'UTF8'))),0) AS payload_bytes,
 min(c.cursor) AS first_cursor,max(c.cursor) AS last_cursor
 FROM todo_v3.commits c JOIN scope w ON w.id=c.workspace_id
), snapshots AS (
 SELECT count(*) AS rows,coalesce(sum(s.row_count),0) AS declared_rows,
 coalesce(sum(s.byte_count),0) AS declared_bytes,
 count(*) FILTER(WHERE s.expires_at<=statement_timestamp() OR s.cursor<w.floor OR d.revoked OR d.generation<>s.generation) AS invalid_images
 FROM todo_v3.sync_snapshots s JOIN scope w ON w.id=s.workspace_id
 JOIN todo_v3.devices d ON d.workspace_id=s.workspace_id AND d.device_id=s.device_id
), snapshot_rows AS (
 SELECT count(*) AS rows,coalesce(sum(octet_length(convert_to(r.body::text,'UTF8'))),0) AS payload_bytes
 FROM todo_v3.sync_snapshot_rows r JOIN scope w ON w.id=r.workspace_id
), devices AS (
 SELECT count(*) AS rows,count(*) FILTER(WHERE d.revoked) AS revoked,
 count(*) FILTER(WHERE NOT d.revoked AND d.last_ack_at>=statement_timestamp()-interval '30 days') AS recent,
 count(*) FILTER(WHERE NOT d.revoked AND d.last_ack_at<statement_timestamp()-interval '30 days') AS dormant,
 min(d.ack_cursor) FILTER(WHERE NOT d.revoked AND d.last_ack_at>=statement_timestamp()-interval '30 days') AS recent_pin
 FROM todo_v3.devices d JOIN scope w ON w.id=d.workspace_id
)
SELECT jsonb_build_object(
 'head',w.head::text,'floor',w.floor::text,'expectedCommitRows',w.head-w.floor,
 'commitCountMatches',c.rows=w.head-w.floor,
 'commitRangeMatches',c.rows=w.head-w.floor AND CASE WHEN c.rows=0 THEN c.first_cursor IS NULL AND c.last_cursor IS NULL ELSE c.first_cursor=w.floor+1 AND c.last_cursor=w.head END,
 'receipts',to_jsonb(r),'commits',to_jsonb(c),'snapshots',to_jsonb(s),'snapshotRows',to_jsonb(sr),
 'devices',to_jsonb(d),
 'entityIds',(SELECT count(*) FROM todo_v3.entity_ids i WHERE i.workspace_id=w.id),
 'taskTombstones',(SELECT count(*) FROM todo_v3.task_tombstones i WHERE i.workspace_id=w.id),
 'childTombstones',(SELECT count(*) FROM todo_v3.child_tombstones i WHERE i.workspace_id=w.id)
)
FROM scope w CROSS JOIN receipts r CROSS JOIN commits c CROSS JOIN snapshots s CROSS JOIN snapshot_rows sr CROSS JOIN devices d;
COMMIT;
