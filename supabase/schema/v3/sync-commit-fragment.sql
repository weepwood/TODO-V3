-- Stateless recovery of an immutable commit, under the same authorization fence.
BEGIN;
CREATE FUNCTION todo_v3.commit_fragment(actor uuid,w uuid,d uuid,g bigint,after_cursor bigint,start_offset integer) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE h bigint; f bigint; c bigint; changes jsonb; items jsonb[]:='{}'; item jsonb; total integer; fingerprint text; bytes integer; n integer; i integer; envelope jsonb;
BEGIN
 SELECT head,floor INTO h,f FROM todo_v3.workspaces WHERE id=w FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'unknown workspace' USING ERRCODE='42501';END IF;
 PERFORM todo_v3.authorize(actor,w,d,g,false);
 IF after_cursor IS NULL OR after_cursor<0 OR after_cursor>=h OR start_offset IS NULL OR start_offset NOT BETWEEN 0 AND 999 THEN RAISE EXCEPTION 'invalid fragment request' USING ERRCODE='22023';END IF;
 IF after_cursor<f THEN RETURN jsonb_build_object('status','reset-required','head',h::text);END IF;
 c:=after_cursor+1;
 SELECT commits.changes INTO changes FROM todo_v3.commits WHERE workspace_id=w AND cursor=c;
 IF NOT FOUND THEN RAISE EXCEPTION 'commit sequence gap';END IF;
 total:=jsonb_array_length(changes);
 IF start_offset>=total THEN RAISE EXCEPTION 'invalid fragment offset' USING ERRCODE='22023';END IF;
 IF octet_length(changes::text)>todo_v3.sync_frame_bytes() THEN RAISE EXCEPTION 'sync-response-too-large' USING ERRCODE='TV301';END IF;
 fingerprint:=encode(sha256(convert_to(changes::text,'UTF8')),'hex');
 envelope:=jsonb_build_object('status','ok','workspaceId',w,'head',h::text,'from',after_cursor::text,'to',c::text,'total',total,'fingerprint',fingerprint,'offset',start_offset,'next',1000,'changes','[]'::jsonb);
 bytes:=octet_length(envelope::text);
 FOR i IN start_offset..least(start_offset+100,total)-1 LOOP
  item:=changes->i;
  n:=octet_length(item::text)+CASE WHEN cardinality(items)>0 THEN 2 ELSE 0 END;
  IF bytes+n>todo_v3.sync_response_bytes() THEN
   IF cardinality(items)=0 THEN RAISE EXCEPTION 'sync-response-too-large' USING ERRCODE='TV301';END IF;
   EXIT;
  END IF;
  items:=array_append(items,item);bytes:=bytes+n;
 END LOOP;
 RETURN envelope||jsonb_build_object('changes',to_jsonb(items),'next',CASE WHEN start_offset+cardinality(items)<total THEN start_offset+cardinality(items) ELSE NULL END);
END $$;
REVOKE EXECUTE ON FUNCTION todo_v3.commit_fragment(uuid,uuid,uuid,bigint,bigint,integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION todo_v3.commit_fragment(uuid,uuid,uuid,bigint,bigint,integer) TO todo_v3_backend;
-- Explicit service-only RPC; keep the historic gateway definition unchanged.
CREATE FUNCTION public.todo_v3_commit_fragment_epoch2(p_actor uuid,p_payload jsonb) RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$
 SELECT todo_v3.commit_fragment(p_actor,(p_payload->>'workspaceId')::uuid,(p_payload->>'deviceId')::uuid,(p_payload->>'generation')::bigint,(p_payload->>'cursor')::bigint,(p_payload->>'offset')::integer)
$$;
REVOKE EXECUTE ON FUNCTION public.todo_v3_commit_fragment_epoch2(uuid,jsonb) FROM PUBLIC,anon,authenticated,todo_v3_backend;
GRANT EXECUTE ON FUNCTION public.todo_v3_commit_fragment_epoch2(uuid,jsonb) TO service_role;
NOTIFY pgrst, 'reload schema';
COMMIT;
