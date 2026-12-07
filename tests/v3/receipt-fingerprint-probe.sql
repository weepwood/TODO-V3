-- Read-only probe of the existing JSONB equality contract.
DO $$
DECLARE a jsonb:='{"protocolVersion":1,"command":{"type":"task.edit","patch":{"priority":1,"notes":"fixture"}}}';
 b jsonb:='{"command":{"patch":{"notes":"fixture","priority":1.0},"type":"task.edit"},"protocolVersion":1}';
 c jsonb:='{"command":{"patch":{"notes":"fixture","priority":1},"type":"task.edit"},"protocolVersion":1}';
BEGIN
 IF a IS DISTINCT FROM b OR a IS DISTINCT FROM c THEN RAISE EXCEPTION 'unexpected JSONB equality';END IF;
 IF sha256(convert_to(a::text,'UTF8'))=sha256(convert_to(b::text,'UTF8')) THEN RAISE EXCEPTION 'expected numeric scale counterexample';END IF;
 IF sha256(convert_to(a::text,'UTF8'))<>sha256(convert_to(c::text,'UTF8')) THEN RAISE EXCEPTION 'unexpected key-order difference';END IF;
 RAISE NOTICE 'V3_RECEIPT_FINGERPRINT_COUNTEREXAMPLE_OK: equal JSONB, unequal serialized hashes for 1 vs 1.0';
END $$;

-- Experiment only: normalize numeric scale recursively. Not installed in
-- the V3 schema and not used for idempotency or receipt maintenance.
CREATE FUNCTION pg_temp.receipt_normalize_v1(v jsonb) RETURNS jsonb
LANGUAGE plpgsql IMMUTABLE STRICT SET search_path='' AS $$
DECLARE result jsonb;
BEGIN
 CASE jsonb_typeof(v)
 WHEN 'number' THEN RETURN to_jsonb(trim_scale((v#>>'{}')::numeric));
 WHEN 'array' THEN
  SELECT coalesce(jsonb_agg(pg_temp.receipt_normalize_v1(value) ORDER BY ord),'[]'::jsonb) INTO result
  FROM jsonb_array_elements(v) WITH ORDINALITY AS items(value,ord);
 WHEN 'object' THEN
  SELECT coalesce(jsonb_object_agg(key,pg_temp.receipt_normalize_v1(value)),'{}'::jsonb) INTO result FROM jsonb_each(v);
 ELSE RETURN v;
 END CASE;
 RETURN result;
END $$;
DO $$
DECLARE a jsonb;b jsonb;pair record;i integer;n numeric;cases integer:=0;
BEGIN
 FOR pair IN SELECT * FROM (VALUES
  ('1','1.000'),('-0.0','0'),('1e3','1000.00'),('-0.00010','-0.0001'),
  ('{"a":[1.0,{"b":2.00}],"z":null}','{"z":null,"a":[1,{"b":2}]}'),
  ('{"汉字":"文本","b":1.0}','{"b":1,"汉字":"文本"}'),
  ('{"a":1,"a":2.00}','{"a":2}'),
  ('[1,2]','[2,1]'),('1','"1"'),('null','"null"'),('true','1'),('{}','[]'),
  ('{"a":null}','{}'),('0.01','0.0101'),('9007199254740992','9007199254740993')
 ) AS pairs(left_value,right_value) LOOP
  a:=pair.left_value::jsonb;b:=pair.right_value::jsonb;
  IF (a=b) IS DISTINCT FROM (pg_temp.receipt_normalize_v1(a)::text=pg_temp.receipt_normalize_v1(b)::text) THEN RAISE EXCEPTION 'candidate normalization mismatch';END IF;
  cases:=cases+1;
 END LOOP;
 FOR i IN 1..1000 LOOP
  n:=(i-500)::numeric/1000;
  a:=jsonb_build_object('x',jsonb_build_array(n,1.0),'y',jsonb_build_object('nested',n));
  b:=jsonb_build_object('y',jsonb_build_object('nested',round(n,10)),'x',jsonb_build_array(round(n,8),1.0000));
  IF a<>b OR pg_temp.receipt_normalize_v1(a)::text<>pg_temp.receipt_normalize_v1(b)::text THEN RAISE EXCEPTION 'equivalent numeric case mismatch';END IF;
  b:=jsonb_build_object('x',jsonb_build_array(n+0.00001,1.0),'y',jsonb_build_object('nested',n));
  IF a=b OR pg_temp.receipt_normalize_v1(a)::text=pg_temp.receipt_normalize_v1(b)::text THEN RAISE EXCEPTION 'distinct numeric case mismatch';END IF;
  cases:=cases+2;
 END LOOP;
 RAISE NOTICE 'V3_RECEIPT_NORMALIZATION_V1_EXPERIMENT_OK cases=%',cases;
END $$;
