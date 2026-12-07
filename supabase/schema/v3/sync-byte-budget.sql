-- Independent V3 read budget. Historical deployed migration is immutable.
-- Apply only in the isolated fresh baseline or disposable test cluster.
BEGIN;
CREATE FUNCTION todo_v3.sync_response_bytes() RETURNS integer
LANGUAGE sql IMMUTABLE PARALLEL SAFE SET search_path='' AS $$ SELECT 8388608 $$;
REVOKE EXECUTE ON FUNCTION todo_v3.sync_response_bytes() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION todo_v3.sync_response_bytes() TO todo_v3_backend;
CREATE OR REPLACE FUNCTION todo_v3.bootstrap_page(actor uuid,w uuid,d uuid,g bigint,expected bigint,after_id uuid,page_size integer) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE h bigint; items jsonb[]:='{}'; entry record; body jsonb; bytes integer; n integer; next_id uuid; more boolean:=false;
BEGIN
 SELECT head INTO h FROM todo_v3.workspaces WHERE id=w FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'unknown workspace' USING ERRCODE='42501';END IF;
 PERFORM todo_v3.authorize(actor,w,d,g,false);
 IF page_size IS NULL OR page_size NOT BETWEEN 1 AND 100 OR (expected IS NULL)<>(after_id IS NULL) OR expected<0 OR expected>h THEN RAISE EXCEPTION 'invalid bootstrap page';END IF;
 IF expected IS NOT NULL AND expected<>h THEN RETURN jsonb_build_object('status','restart','workspaceId',w,'cursor',h::text);END IF;
 IF after_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM todo_v3.entity_ids WHERE workspace_id=w AND id=after_id) THEN RAISE EXCEPTION 'invalid bootstrap anchor';END IF;
 -- Count JSONB text bytes including a possible UUID continuation and separators.
 -- Fetch only identifiers first; never aggregate an unbounded set of row bodies.
 bytes:=octet_length(jsonb_build_object('status','ok','workspaceId',w,'cursor',h::text,'rows','[]'::jsonb,'next',w)::text);
 FOR entry IN SELECT id,kind FROM todo_v3.entity_ids WHERE workspace_id=w AND (after_id IS NULL OR id>after_id) ORDER BY id LIMIT page_size+1 LOOP
  IF cardinality(items)=page_size THEN more:=true;EXIT;END IF;
  body:=todo_v3.entity_json(w,entry.id,entry.kind);
  n:=octet_length(body::text)+CASE WHEN cardinality(items)>0 THEN 2 ELSE 0 END;
  IF bytes+n>todo_v3.sync_response_bytes() THEN
   IF cardinality(items)=0 THEN RAISE EXCEPTION 'sync-response-too-large' USING ERRCODE='TV301';END IF;
   more:=true;EXIT;
  END IF;
  items:=array_append(items,body);bytes:=bytes+n;next_id:=entry.id;
 END LOOP;
 RETURN jsonb_build_object('status','ok','workspaceId',w,'cursor',h::text,'rows',to_jsonb(items),'next',CASE WHEN more THEN next_id ELSE NULL END);
END $$;
-- Bound a complete reassembled frame separately from each network response.
CREATE FUNCTION todo_v3.sync_frame_bytes() RETURNS integer LANGUAGE sql IMMUTABLE PARALLEL SAFE SET search_path='' AS $$ SELECT 67108864 $$;
REVOKE EXECUTE ON FUNCTION todo_v3.sync_frame_bytes() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION todo_v3.sync_frame_bytes() TO todo_v3_backend;
CREATE OR REPLACE FUNCTION todo_v3.pull(actor uuid,w uuid,d uuid,g bigint,after_cursor bigint,page_size integer) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE h bigint; f bigint; items jsonb[]:='{}'; entry record; body jsonb; bytes integer; n integer; last_cursor bigint;
BEGIN
 SELECT head,floor INTO h,f FROM todo_v3.workspaces WHERE id=w FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'unknown workspace' USING ERRCODE='42501';END IF;
 PERFORM todo_v3.authorize(actor,w,d,g,false);
 IF after_cursor IS NULL OR after_cursor<0 OR after_cursor>h OR page_size IS NULL OR page_size NOT BETWEEN 1 AND 100 THEN RAISE EXCEPTION 'invalid pull';END IF;
 IF after_cursor<f THEN RETURN jsonb_build_object('status','reset-required','head',h::text);END IF;
 bytes:=octet_length(jsonb_build_object('status','ok','head',h::text,'commits','[]'::jsonb)::text);
 last_cursor:=after_cursor;
 -- Each commit remains indivisible. Stop before the next over-budget frame.
 FOR entry IN SELECT cursor,changes FROM todo_v3.commits WHERE workspace_id=w AND cursor>after_cursor ORDER BY cursor LIMIT page_size LOOP
  IF entry.cursor<>last_cursor+1 THEN RAISE EXCEPTION 'commit sequence gap';END IF;
  body:=jsonb_build_object('workspaceId',w,'from',last_cursor::text,'to',entry.cursor::text,'changes',entry.changes);
  n:=octet_length(body::text)+CASE WHEN cardinality(items)>0 THEN 2 ELSE 0 END;
  IF bytes+n>todo_v3.sync_response_bytes() THEN
   IF cardinality(items)=0 THEN
    IF n>todo_v3.sync_frame_bytes() THEN RAISE EXCEPTION 'sync-response-too-large' USING ERRCODE='TV301';END IF;
    RETURN jsonb_build_object('status','fragment-required','head',h::text,'from',last_cursor::text,'to',entry.cursor::text,'total',jsonb_array_length(entry.changes),'fingerprint',encode(sha256(convert_to(entry.changes::text,'UTF8')),'hex'));
   END IF;
   EXIT;
  END IF;
  items:=array_append(items,body);bytes:=bytes+n;last_cursor:=entry.cursor;
 END LOOP;
 IF cardinality(items)=0 AND last_cursor<>h THEN RAISE EXCEPTION 'commit sequence gap';END IF;
 RETURN jsonb_build_object('status','ok','head',h::text,'commits',to_jsonb(items));
END $$;
-- No unbounded RPC escape hatch. The obsolete single-image endpoint is
-- retained only for small workspaces; the application uses bootstrap-page.
CREATE OR REPLACE FUNCTION todo_v3.bootstrap(actor uuid,w uuid,d uuid,g bigint) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE page jsonb;
BEGIN
 page:=todo_v3.bootstrap_page(actor,w,d,g,NULL,NULL,100);
 IF page->'next'<>'null'::jsonb THEN RAISE EXCEPTION 'sync-response-too-large' USING ERRCODE='TV301';END IF;
 RETURN jsonb_build_object('workspaceId',w,'cursor',page->'cursor','rows',page->'rows');
END $$;
COMMIT;
