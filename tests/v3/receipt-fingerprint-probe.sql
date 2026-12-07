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
