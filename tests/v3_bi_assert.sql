
-- Real functions above (stock_health, retail_kpi, reorder_guidance) are installed from bi_date_patch.sql.
DO $$ DECLARE h jsonb; kpi jsonb; re jsonb; day0 date:=(now() at time zone 'Asia/Jakarta')::date; j jsonb; BEGIN
 h:=stock_health(sid(1));
 SELECT x INTO j FROM jsonb_array_elements(h->'rows') x WHERE x->>'product_id'=sid(201)::text;
 IF (j->>'sold30')::numeric<>12 OR ((j->>'last_sale')::timestamptz AT TIME ZONE 'Asia/Jakarta')::date<>day0-2 THEN RAISE EXCEPTION 'pack correction wrong business date'; END IF;
 SELECT x INTO j FROM jsonb_array_elements(h->'rows') x WHERE x->>'product_id'=sid(210)::text;
 IF (j->>'sold30')::numeric<>1 OR ((j->>'last_sale')::timestamptz AT TIME ZONE 'Asia/Jakarta')::date<>day0-2 THEN RAISE EXCEPTION 'zero-qty correction changed latest sale'; END IF;
 SELECT x INTO j FROM jsonb_array_elements(h->'rows') x WHERE x->>'product_id'=sid(106)::text;
 IF (j->>'age')::integer<90 THEN RAISE EXCEPTION 'opening adjustment incorrectly resets stock age'; END IF;
 kpi:=retail_kpi(sid(1),day0,day0);
 IF (kpi->>'omzet')::numeric<>0 OR (kpi->>'hpp')::numeric<>0 THEN RAISE EXCEPTION 'correction day has fake revenue/HPP'; END IF;
END $$;
SELECT 'PASS BI: zero-qty and pack corrections use original sale date; opening adjustment does not reset age' AS test;
SAVEPOINT old_sale;
UPDATE products SET min_stock=1000 WHERE id=sid(201);
DO $$ DECLARE h jsonb; r jsonb; j jsonb; day0 date:=(now() at time zone 'Asia/Jakarta')::date; BEGIN
 r:=reorder_guidance(sid(1),14); SELECT x INTO j FROM jsonb_array_elements(r->'items') x WHERE x->>'product_id'=sid(201)::text;
 IF j IS NULL OR (j->>'used')::numeric<>12 THEN RAISE EXCEPTION 'recent reorder should count original pack once: %',j; END IF;
 UPDATE sales SET sale_date=day0-100 WHERE id=sid(501);
 h:=stock_health(sid(1)); SELECT x INTO j FROM jsonb_array_elements(h->'rows') x WHERE x->>'product_id'=sid(201)::text;
 IF (j->>'sold30')::numeric<>0 OR (j->>'sold90')::numeric<>0 OR ((j->>'last_sale')::timestamptz AT TIME ZONE 'Asia/Jakarta')::date<>day0-100 THEN RAISE EXCEPTION 'old pack correction creates false demand: %',j; END IF;
 r:=reorder_guidance(sid(1),14); SELECT x INTO j FROM jsonb_array_elements(r->'items') x WHERE x->>'product_id'=sid(201)::text;
 IF j IS NULL OR (j->>'used')::numeric<>0 THEN RAISE EXCEPTION 'old correction creates false reorder demand: %',j; END IF;
 UPDATE sales SET sale_date=day0-2,status='batal' WHERE id=sid(501);
 h:=stock_health(sid(1)); SELECT x INTO j FROM jsonb_array_elements(h->'rows') x WHERE x->>'product_id'=sid(201)::text;
 IF (j->>'sold30')::numeric<>0 OR j->>'last_sale' IS NOT NULL THEN RAISE EXCEPTION 'voided sale counted'; END IF;
 r:=reorder_guidance(sid(1),14); SELECT x INTO j FROM jsonb_array_elements(r->'items') x WHERE x->>'product_id'=sid(201)::text;
 IF j IS NULL OR (j->>'used')::numeric<>0 THEN RAISE EXCEPTION 'voided sale counted in reorder'; END IF;
END $$;
ROLLBACK TO old_sale;
SELECT 'PASS BI: actual reorder_guidance excludes old and voided sales; sold30 and sold90 correct' AS test;
SAVEPOINT stockout_test;
UPDATE stock_moves SET stock_after=0 WHERE kos_id=sid(1) AND product_id=sid(201) AND note LIKE 'AUDIT B2:%';
DO $$ DECLARE k jsonb; BEGIN
 k:=retail_kpi(sid(1),(now() at time zone 'Asia/Jakarta')::date,(now() at time zone 'Asia/Jakarta')::date);
 IF (k->>'sempat_habis')::int<>0 THEN RAISE EXCEPTION 'correction falsely counted as new stockout'; END IF;
END $$;
ROLLBACK TO stockout_test;
SELECT 'PASS BI: historical correction not counted as stockout event today' AS test;
DO $$ DECLARE v jsonb; BEGIN
 v:=inventory_valuation(sid(1),NULL);
 IF (v->>'selisih')::numeric<>0 THEN RAISE EXCEPTION 'valuation changed by BI patch'; END IF;
END $$;
SELECT 'PASS BI: valuation remains reconciled' AS test;
