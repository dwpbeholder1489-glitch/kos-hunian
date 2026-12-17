-- V3 synthetic adaptation: exact production lock list and nine fingerprint algorithms.
SET LOCAL lock_timeout='5s';
SET LOCAL statement_timeout='120s';
LOCK TABLE public.acct_accounts,public.acct_entries,public.acct_lines,public.acct_periods,
 public.branches,public.config_history,public.kos,public.kos_members,public.product_units,public.products,
 public.purchase_lines,public.purchase_returns,public.purchases,public.sale_line_parts,public.sale_lines,
 public.sale_returns,public.sales,public.stock_batches,public.stock_levels,public.stock_moves,public.supplier_invoices
 IN SHARE ROW EXCLUSIVE MODE NOWAIT;
CREATE TEMP TABLE v3_fingerprint(name text PRIMARY KEY,fp text) ON COMMIT DROP;
INSERT INTO v3_fingerprint VALUES
('sales',(SELECT md5(string_agg(to_jsonb(t)::text,E'\n' ORDER BY id)) FROM public.sales t WHERE kos_id=sid(1))),
('products',(SELECT md5(string_agg(to_jsonb(t)::text,E'\n' ORDER BY id)) FROM public.products t WHERE kos_id=sid(1))),
('purchases',(SELECT md5(string_agg(to_jsonb(t)::text,E'\n' ORDER BY id)) FROM public.purchases t WHERE kos_id=sid(1))),
('acct_lines',(SELECT md5(string_agg(to_jsonb(t)::text,E'\n' ORDER BY id)) FROM public.acct_lines t WHERE kos_id=sid(1))),
('sale_lines',(SELECT md5(string_agg(to_jsonb(t)::text,E'\n' ORDER BY id)) FROM public.sale_lines t WHERE kos_id=sid(1))),
('stock_moves',(SELECT md5(string_agg(to_jsonb(t)::text,E'\n' ORDER BY id)) FROM public.stock_moves t WHERE kos_id=sid(1))),
('acct_entries',(SELECT md5(string_agg(to_jsonb(t)::text,E'\n' ORDER BY id)) FROM public.acct_entries t WHERE kos_id=sid(1))),
('stock_levels',(SELECT md5(string_agg(to_jsonb(t)::text,E'\n' ORDER BY product_id,branch_id)) FROM public.stock_levels t WHERE kos_id=sid(1))),
('purchase_lines',(SELECT md5(string_agg(to_jsonb(t)::text,E'\n' ORDER BY id)) FROM public.purchase_lines t WHERE kos_id=sid(1)));
CREATE FUNCTION pg_temp.assert_v3_fingerprints() RETURNS void LANGUAGE plpgsql AS $$
BEGIN
 IF (SELECT md5(string_agg(to_jsonb(t)::text,E'\n' ORDER BY id)) FROM public.sales t WHERE kos_id=sid(1)) IS DISTINCT FROM (SELECT fp FROM v3_fingerprint WHERE name='sales') THEN RAISE EXCEPTION 'V3 fingerprint sales changed'; END IF;
 IF (SELECT md5(string_agg(to_jsonb(t)::text,E'\n' ORDER BY id)) FROM public.products t WHERE kos_id=sid(1)) IS DISTINCT FROM (SELECT fp FROM v3_fingerprint WHERE name='products') THEN RAISE EXCEPTION 'V3 fingerprint products changed'; END IF;
 IF (SELECT md5(string_agg(to_jsonb(t)::text,E'\n' ORDER BY id)) FROM public.purchases t WHERE kos_id=sid(1)) IS DISTINCT FROM (SELECT fp FROM v3_fingerprint WHERE name='purchases') THEN RAISE EXCEPTION 'V3 fingerprint purchases changed'; END IF;
 IF (SELECT md5(string_agg(to_jsonb(t)::text,E'\n' ORDER BY id)) FROM public.acct_lines t WHERE kos_id=sid(1)) IS DISTINCT FROM (SELECT fp FROM v3_fingerprint WHERE name='acct_lines') THEN RAISE EXCEPTION 'V3 fingerprint acct_lines changed'; END IF;
 IF (SELECT md5(string_agg(to_jsonb(t)::text,E'\n' ORDER BY id)) FROM public.sale_lines t WHERE kos_id=sid(1)) IS DISTINCT FROM (SELECT fp FROM v3_fingerprint WHERE name='sale_lines') THEN RAISE EXCEPTION 'V3 fingerprint sale_lines changed'; END IF;
 IF (SELECT md5(string_agg(to_jsonb(t)::text,E'\n' ORDER BY id)) FROM public.stock_moves t WHERE kos_id=sid(1)) IS DISTINCT FROM (SELECT fp FROM v3_fingerprint WHERE name='stock_moves') THEN RAISE EXCEPTION 'V3 fingerprint stock_moves changed'; END IF;
 IF (SELECT md5(string_agg(to_jsonb(t)::text,E'\n' ORDER BY id)) FROM public.acct_entries t WHERE kos_id=sid(1)) IS DISTINCT FROM (SELECT fp FROM v3_fingerprint WHERE name='acct_entries') THEN RAISE EXCEPTION 'V3 fingerprint acct_entries changed'; END IF;
 IF (SELECT md5(string_agg(to_jsonb(t)::text,E'\n' ORDER BY product_id,branch_id)) FROM public.stock_levels t WHERE kos_id=sid(1)) IS DISTINCT FROM (SELECT fp FROM v3_fingerprint WHERE name='stock_levels') THEN RAISE EXCEPTION 'V3 fingerprint stock_levels changed'; END IF;
 IF (SELECT md5(string_agg(to_jsonb(t)::text,E'\n' ORDER BY id)) FROM public.purchase_lines t WHERE kos_id=sid(1)) IS DISTINCT FROM (SELECT fp FROM v3_fingerprint WHERE name='purchase_lines') THEN RAISE EXCEPTION 'V3 fingerprint purchase_lines changed'; END IF;
END $$;
SELECT pg_temp.assert_v3_fingerprints();
DO $$ BEGIN
 BEGIN
  UPDATE products SET cost=cost+1 WHERE id=sid(210);
  PERFORM pg_temp.assert_v3_fingerprints();
  RAISE EXCEPTION 'expected fingerprint rejection';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'V3 fingerprint products changed' THEN RAISE; END IF; END;
 PERFORM pg_temp.assert_v3_fingerprints();
 BEGIN
  RAISE EXCEPTION 'B2 RELEASE BLOCKED: backup/restore, BI date semantics, production review and separate approval required';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM NOT LIKE 'B2 RELEASE BLOCKED:%' THEN RAISE; END IF; END;
END $$;
SELECT 'PASS V3 table locks, nine baseline fingerprints, drift rejection and release hard-stop rehearsal' AS test;
