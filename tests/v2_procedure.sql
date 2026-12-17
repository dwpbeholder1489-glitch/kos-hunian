
-- V2 procedure copied from private draft, replacing only manifest literals, identifiers,
-- expected sums and original invoice number with synthetic equivalents.
CREATE FUNCTION pg_temp.prasara_b2_apply(p_confirm text) RETURNS jsonb
LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,public,pg_temp AS $$
#variable_conflict use_column
DECLARE
 k constant uuid:=sid(1);
 b constant uuid:=sid(3);
 note_id constant uuid:=sid(700);
 r record; p public.products; sl public.sale_lines; sh public.sales; bl public.purchase_lines;
 old_note public.purchases; n integer; dx numeric; dv numeric; old_q numeric; new_q numeric;
 before_sales jsonb; before_purchases jsonb; before_sale_lines jsonb; before_purchase_lines jsonb; new_hpp numeric; sync_n integer;
 old_stock jsonb; fp text; movement_id uuid; before_hdr jsonb;
BEGIN
 IF p_confirm IS DISTINCT FROM 'APPROVED_B2_STAGING_ONLY' THEN RAISE EXCEPTION 'Approval tidak ada'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.kos WHERE id=k AND owner_id=auth.uid() AND closed_at IS NULL AND setup_status='active') THEN RAISE EXCEPTION 'Bukan owner/tenant tidak aktif'; END IF;
 IF (SELECT count(*) FROM public.branches WHERE kos_id=k)<>1 OR NOT EXISTS(SELECT 1 FROM public.branches WHERE kos_id=k AND id=b AND active) THEN RAISE EXCEPTION 'Konfigurasi cabang berubah'; END IF;
 PERFORM pg_advisory_xact_lock(hashtext('acct:'||k::text));
 IF public.acct_period_closed(k,(now() AT TIME ZONE 'Asia/Jakarta')::date) OR EXISTS(SELECT 1 FROM b2_sale x WHERE public.acct_period_closed(k,x.sale_date)) OR public.acct_period_closed(k,current_date) THEN RAISE EXCEPTION 'Periode tertutup'; END IF;
 IF EXISTS(SELECT 1 FROM public.config_history WHERE kos_id=k AND action='audit_b2_20261217') THEN RAISE EXCEPTION 'Paket telah dicatat'; END IF;
 PERFORM id FROM public.sales WHERE kos_id=k AND id IN(SELECT sale_id FROM b2_sale) ORDER BY id FOR UPDATE;
 PERFORM id FROM public.products WHERE kos_id=k AND id IN(SELECT id FROM b2_open UNION SELECT product_id FROM b2_sale UNION SELECT l.product_id FROM b2_note z JOIN public.purchase_lines l ON l.id=z.id) ORDER BY id FOR UPDATE;
 PERFORM id FROM public.sale_lines WHERE kos_id=k AND id IN(SELECT id FROM b2_sale) ORDER BY id FOR UPDATE;
 SELECT md5(string_agg(concat_ws('|',id,sale_id,product_id,unit,qty::text,unit_qty::text,cost::text,line_total::text,branch_id,new_conv::text,new_cost::text),E'\n' ORDER BY id)) INTO fp FROM b2_sale;
 IF fp IS DISTINCT FROM (SELECT b2_baseline.fp FROM b2_baseline) OR (SELECT count(*) FROM b2_sale)<>58 OR (SELECT count(DISTINCT sale_id) FROM b2_sale)<>19 OR (SELECT sum(qty*(new_conv-unit_qty)) FROM b2_sale)<>88 OR (SELECT sum(round(qty*new_conv*new_cost,2)-round(qty*unit_qty*cost,2)) FROM b2_sale)<>28400 THEN RAISE EXCEPTION 'Manifest transaksi berubah'; END IF;
 IF EXISTS(SELECT 1 FROM b2_sale x JOIN public.sale_lines l ON l.id=x.id JOIN public.sales s ON s.id=l.sale_id JOIN public.products p ON p.id=l.product_id WHERE s.status<>'selesai' OR s.branch_id IS DISTINCT FROM b OR p.cost<>x.current_cost OR p.is_kit OR p.track_expiry OR p.consign_contact_id IS NOT NULL OR l.qty<>x.qty OR l.cost<>x.cost OR l.unit_qty<>x.unit_qty OR l.unit<>x.unit OR l.line_total<>x.line_total OR l.product_id<>x.product_id OR l.sale_id<>x.sale_id OR EXISTS(SELECT 1 FROM public.sale_returns rr WHERE rr.sale_id=s.id) OR EXISTS(SELECT 1 FROM public.sale_line_parts pt WHERE pt.sale_line_id=l.id)) THEN RAISE EXCEPTION 'Target berubah/retur/paket/batch/konsinyasi'; END IF;
 IF EXISTS(SELECT 1 FROM b2_sale x WHERE x.new_conv<>x.unit_qty AND NOT EXISTS(SELECT 1 FROM public.product_units u WHERE u.kos_id=k AND u.product_id=x.product_id AND u.name=x.new_unit AND u.qty=x.new_conv)) THEN RAISE EXCEPTION 'Konversi katalog berubah'; END IF;
 IF EXISTS(SELECT 1 FROM public.sales s WHERE s.kos_id=k AND s.id IN(SELECT sale_id FROM b2_sale) AND s.cost_total IS DISTINCT FROM (SELECT sum(round(l.qty*l.unit_qty*l.cost,2)) FROM public.sale_lines l WHERE l.sale_id=s.id)) THEN RAISE EXCEPTION 'HPP header sebelum koreksi tidak sesuai'; END IF;
 IF EXISTS(SELECT 1 FROM (SELECT l.sale_id,l.product_id,sum(l.qty*l.unit_qty) q,sum(round(l.qty*l.unit_qty*l.cost,2)) v FROM public.sale_lines l WHERE l.kos_id=k AND (l.sale_id,l.product_id) IN(SELECT sale_id,product_id FROM b2_sale) GROUP BY 1,2) a LEFT JOIN (SELECT ref_id,product_id,-sum(delta) q,-sum(value) v FROM public.stock_moves WHERE kos_id=k AND kind='jual' GROUP BY 1,2) m ON m.ref_id=a.sale_id AND m.product_id=a.product_id WHERE a.q IS DISTINCT FROM m.q OR a.v IS DISTINCT FROM m.v) THEN RAISE EXCEPTION 'Mutasi lama tidak sesuai'; END IF;
 IF EXISTS(WITH d AS(SELECT source_type,source_id,sys_key,round(sum(amount),2) amt FROM public.acct_desired(k) GROUP BY 1,2,3), a AS(SELECT l.source_type,l.source_id,a.sys_key,round(sum(l.debit-l.credit),2) amt FROM public.acct_lines l JOIN public.acct_accounts a ON a.id=l.account_id WHERE l.kos_id=k AND l.source_type IS NOT NULL GROUP BY 1,2,3), z AS(SELECT coalesce(d.source_type,a.source_type) st,coalesce(d.source_id,a.source_id) sid,coalesce(d.sys_key,a.sys_key) key,coalesce(d.amt,0)-coalesce(a.amt,0) delta FROM d FULL JOIN a USING(source_type,source_id,sys_key)) SELECT 1 FROM z WHERE delta<>0 AND NOT EXISTS(SELECT 1 FROM b2_initial_journal e WHERE e.st=z.st AND e.sid=z.sid AND e.sys_key=z.key AND e.delta=z.delta)) THEN RAISE EXCEPTION 'Jurnal global memiliki selisih di luar scope'; END IF;
 SELECT jsonb_agg(to_jsonb(s)-'cost_total' ORDER BY id) INTO before_sales FROM public.sales s WHERE kos_id=k;
 SELECT jsonb_agg(to_jsonb(s)-'note' ORDER BY id) INTO before_purchases FROM public.purchases s WHERE kos_id=k;
 SELECT jsonb_object_agg(id::text,stock) INTO old_stock FROM public.products WHERE kos_id=k;
 SELECT jsonb_agg(CASE WHEN id IN (SELECT id FROM b2_sale) THEN to_jsonb(l)-'unit'-'unit_qty'-'cost' ELSE to_jsonb(l) END ORDER BY id) INTO before_sale_lines FROM public.sale_lines l WHERE kos_id=k;
 SELECT jsonb_agg(to_jsonb(l) ORDER BY id) INTO before_purchase_lines FROM public.purchase_lines l WHERE kos_id=k;
 IF EXISTS(SELECT 1 FROM public.supplier_invoices WHERE kos_id=k AND purchase_id=note_id) THEN RAISE EXCEPTION 'Nota stok awal sudah punya faktur'; END IF;
 FOR r IN SELECT * FROM b2_open ORDER BY id LOOP
   SELECT * INTO STRICT p FROM public.products WHERE id=r.id AND kos_id=k;
   SELECT qty INTO old_q FROM public.stock_levels WHERE kos_id=k AND product_id=p.id AND branch_id=b FOR UPDATE;
   IF p.stock<>r.master OR p.cost<>r.unit_cost OR old_q IS DISTINCT FROM r.branch_old OR p.track_expiry OR p.is_kit OR p.consign_contact_id IS NOT NULL OR (SELECT sum(delta) FROM public.stock_moves WHERE kos_id=k AND product_id=p.id AND kind<>'transfer') IS DISTINCT FROM r.branch_old THEN RAISE EXCEPTION 'Saldo awal berubah: %',p.name; END IF;
   dx:=r.master-COALESCE(r.branch_old,0); dv:=round(dx*r.unit_cost,2);
   INSERT INTO public.stock_moves(kos_id,product_id,kind,delta,stock_after,value,note,branch_id,created_by)
   VALUES(k,p.id,'awal',dx,p.stock,dv,'AUDIT B2: saldo awal sebelumnya hanya di master; estimasi biaya; bukan pembelian',b,auth.uid()) RETURNING id INTO movement_id;
   INSERT INTO b2_journal_expected VALUES ('stock_move',movement_id,'persediaan',dv),('stock_move',movement_id,'saldo_awal',-dv);
   PERFORM public.config_log(k,'audit_b2_stock',p.id::text,jsonb_build_object('master',p.stock,'branch',old_q),jsonb_build_object('master',p.stock,'branch',p.stock,'move_id',movement_id,'value',dv),'Rekonsiliasi saldo awal estimasi','tinggi',auth.uid()::text);
   IF (SELECT qty FROM public.stock_levels WHERE product_id=p.id AND branch_id=b AND kos_id=k) IS DISTINCT FROM p.stock THEN RAISE EXCEPTION 'Saldo cabang tidak cocok'; END IF;
 END LOOP;
 FOR r IN SELECT * FROM b2_sale ORDER BY sale_date,sale_id,id LOOP
   SELECT * INTO STRICT p FROM public.products WHERE id=r.product_id AND kos_id=k;
   SELECT * INTO STRICT sl FROM public.sale_lines WHERE id=r.id AND kos_id=k;
   dx:= -r.qty*(r.new_conv-r.unit_qty);
   dv:= -(round(r.qty*r.new_conv*r.new_cost,2)-round(r.qty*r.unit_qty*r.cost,2));
   IF dx<>0 THEN
     UPDATE public.products SET stock=stock+dx WHERE id=p.id AND kos_id=k RETURNING stock INTO new_q;
   ELSE new_q:=p.stock; END IF;
   INSERT INTO public.stock_moves(kos_id,product_id,kind,delta,stock_after,value,note,ref_id,branch_id,created_by)
   VALUES(k,p.id,'jual',dx,new_q,dv,'AUDIT B2: koreksi historis line '||r.id||'; '||r.number,r.sale_id,b,auth.uid()) RETURNING id INTO movement_id;
   UPDATE public.sale_lines SET unit=r.new_unit,unit_qty=r.new_conv,cost=r.new_cost WHERE id=r.id AND kos_id=k AND sale_id=r.sale_id;
   GET DIAGNOSTICS n=ROW_COUNT; IF n<>1 THEN RAISE EXCEPTION 'Baris penjualan gagal'; END IF;
   PERFORM public.config_log(k,'audit_b2_sale_line',r.id::text,to_jsonb(sl),jsonb_build_object('unit',r.new_unit,'unit_qty',r.new_conv,'cost',r.new_cost,'move_id',movement_id,'hpp_delta',-dv),'Koreksi satuan/estimasi HPP historis','tinggi',auth.uid()::text);
 END LOOP;
 FOR r IN SELECT DISTINCT sale_id FROM b2_sale ORDER BY sale_id LOOP
   SELECT * INTO STRICT sh FROM public.sales WHERE id=r.sale_id AND kos_id=k;
   SELECT sum(round(qty*unit_qty*cost,2)) INTO new_hpp FROM public.sale_lines WHERE sale_id=sh.id AND kos_id=k;
   UPDATE public.sales SET cost_total=new_hpp WHERE id=sh.id AND kos_id=k;
   PERFORM public.config_log(k,'audit_b2_sale_header',sh.id::text,to_jsonb(sh),jsonb_build_object('cost_total',new_hpp),'Sinkron total HPP tanpa perubahan pembayaran','tinggi',auth.uid()::text);
 END LOOP;
 SELECT * INTO STRICT old_note FROM public.purchases WHERE id=note_id AND kos_id=k FOR UPDATE;
 IF old_note.number<>'SYN-OPEN' OR old_note.total<>0 OR old_note.status<>'selesai' OR old_note.note IS NOT NULL OR (SELECT count(*) FROM public.purchase_lines WHERE purchase_id=note_id AND kos_id=k)<>7 OR EXISTS(SELECT 1 FROM public.purchase_returns WHERE purchase_id=note_id) THEN RAISE EXCEPTION 'Nota awal berubah/ada retur'; END IF;
 IF EXISTS(SELECT 1 FROM public.acct_lines WHERE kos_id=k AND source_type='purchase' AND source_id=note_id) THEN RAISE EXCEPTION 'Nota sudah dijurnal'; END IF;
 FOR r IN SELECT * FROM b2_note ORDER BY id LOOP
   SELECT * INTO STRICT bl FROM public.purchase_lines WHERE id=r.id AND kos_id=k AND purchase_id=note_id;
   SELECT * INTO STRICT p FROM public.products WHERE id=bl.product_id AND kos_id=k;
   IF bl.price<>0 OR bl.line_total<>0 OR bl.qty_received*bl.unit_qty<>r.base_qty OR p.cost<>r.unit_cost OR p.track_expiry OR p.is_kit OR p.consign_contact_id IS NOT NULL OR NOT EXISTS(SELECT 1 FROM public.stock_moves WHERE id=r.move_id AND kos_id=k AND product_id=p.id AND ref_id=note_id AND kind='beli' AND delta=r.base_qty AND value=0) OR EXISTS(SELECT 1 FROM public.stock_moves WHERE kos_id=k AND product_id=p.id AND kind='awal') THEN RAISE EXCEPTION 'Saldo awal nota tidak cocok'; END IF;
   dv:=round(r.base_qty*r.unit_cost,2);
   INSERT INTO public.stock_moves(kos_id,product_id,kind,delta,stock_after,value,note,ref_id,branch_id,created_by)
   VALUES(k,p.id,'awal',0,p.stock,dv,'AUDIT B2: valuasi stok awal SYN-OPEN; tanpa kuantitas tambahan',note_id,b,auth.uid()) RETURNING id INTO movement_id;
   INSERT INTO b2_journal_expected VALUES ('stock_move',movement_id,'persediaan',dv),('stock_move',movement_id,'saldo_awal',-dv);
   PERFORM public.config_log(k,'audit_b2_opening_note',bl.id::text,to_jsonb(bl),jsonb_build_object('move_id',movement_id,'value',dv,'extra_qty',0),'Klasifikasi stok awal; nilai estimasi','tinggi',auth.uid()::text);
 END LOOP;
 UPDATE public.purchases SET note='AUDIT B2: pencatatan stok awal, bukan utang baru. Valuasi terpisah; jangan void tanpa membalik koreksi terkait.' WHERE id=note_id AND kos_id=k AND note IS NULL;
 GET DIAGNOSTICS n=ROW_COUNT; IF n<>1 THEN RAISE EXCEPTION 'Penanda nota gagal'; END IF;
 IF EXISTS(WITH d AS (
   SELECT source_type st,source_id sid,sys_key,round(sum(amount),2) amt FROM public.acct_desired(k) GROUP BY 1,2,3
 ), a AS (
   SELECT l.source_type st,l.source_id sid,a.sys_key,round(sum(l.debit-l.credit),2) amt FROM public.acct_lines l JOIN public.acct_accounts a ON a.id=l.account_id WHERE l.kos_id=k AND l.source_type IS NOT NULL GROUP BY 1,2,3
 ), actual AS (
   SELECT st,sid,sys_key,coalesce(d.amt,0)-coalesce(a.amt,0) delta FROM d FULL JOIN a USING(st,sid,sys_key) WHERE coalesce(d.amt,0)<>coalesce(a.amt,0)
 ) SELECT 1 FROM actual FULL JOIN b2_journal_expected e USING(st,sid,sys_key) WHERE actual.delta IS DISTINCT FROM e.delta) THEN RAISE EXCEPTION 'Manifest selisih jurnal tidak cocok; batalkan'; END IF;
 sync_n:=public.acct_sync(k);
 IF sync_n<>43 THEN RAISE EXCEPTION 'Jumlah jurnal berbeda: %',sync_n; END IF;
 IF EXISTS(WITH d AS (SELECT source_type st,source_id sid,sys_key,round(sum(amount),2) amt FROM public.acct_desired(k) GROUP BY 1,2,3),a AS (SELECT l.source_type st,l.source_id sid,a.sys_key,round(sum(l.debit-l.credit),2) amt FROM public.acct_lines l JOIN public.acct_accounts a ON a.id=l.account_id WHERE l.kos_id=k AND l.source_type IS NOT NULL GROUP BY 1,2,3) SELECT 1 FROM d FULL JOIN a USING(st,sid,sys_key) WHERE coalesce(d.amt,0)<>coalesce(a.amt,0)) THEN RAISE EXCEPTION 'Masih ada jurnal tidak sinkron'; END IF;
 IF before_sale_lines IS DISTINCT FROM (SELECT jsonb_agg(CASE WHEN id IN (SELECT id FROM b2_sale) THEN to_jsonb(l)-'unit'-'unit_qty'-'cost' ELSE to_jsonb(l) END ORDER BY id) FROM public.sale_lines l WHERE kos_id=k) OR before_purchase_lines IS DISTINCT FROM (SELECT jsonb_agg(to_jsonb(l) ORDER BY id) FROM public.purchase_lines l WHERE kos_id=k) THEN RAISE EXCEPTION 'Baris transaksi berubah di luar scope'; END IF;
 IF EXISTS(SELECT 1 FROM b2_sale x JOIN public.sale_lines l ON l.id=x.id WHERE l.unit IS DISTINCT FROM x.new_unit OR l.unit_qty IS DISTINCT FROM x.new_conv OR l.cost IS DISTINCT FROM x.new_cost) THEN RAISE EXCEPTION 'Hasil koreksi baris tidak cocok'; END IF;
 IF EXISTS(SELECT 1 FROM (SELECT l.sale_id,l.product_id,sum(l.qty*l.unit_qty) q,sum(round(l.qty*l.unit_qty*l.cost,2)) v FROM public.sale_lines l WHERE l.kos_id=k AND (l.sale_id,l.product_id) IN(SELECT sale_id,product_id FROM b2_sale) GROUP BY 1,2) a LEFT JOIN (SELECT ref_id,product_id,-sum(delta) q,-sum(value) v FROM public.stock_moves WHERE kos_id=k AND kind='jual' GROUP BY 1,2) m ON m.ref_id=a.sale_id AND m.product_id=a.product_id WHERE a.q IS DISTINCT FROM m.q OR a.v IS DISTINCT FROM m.v) THEN RAISE EXCEPTION 'Mutasi hasil koreksi tidak sesuai'; END IF;
 IF before_sales IS DISTINCT FROM (SELECT jsonb_agg(to_jsonb(s)-'cost_total' ORDER BY id) FROM public.sales s WHERE kos_id=k) OR before_purchases IS DISTINCT FROM (SELECT jsonb_agg(to_jsonb(s)-'note' ORDER BY id) FROM public.purchases s WHERE kos_id=k) THEN RAISE EXCEPTION 'Pembayaran/identitas transaksi berubah'; END IF;
 IF EXISTS(SELECT 1 FROM public.products p WHERE p.kos_id=k AND p.stock IS DISTINCT FROM ((old_stock->>p.id::text)::numeric - COALESCE((SELECT sum(x.qty*(x.new_conv-x.unit_qty)) FROM b2_sale x WHERE x.product_id=p.id),0))) THEN RAISE EXCEPTION 'Stok pusat berubah di luar koreksi'; END IF;
 IF EXISTS(SELECT 1 FROM b2_open o JOIN public.products p ON p.id=o.id LEFT JOIN public.stock_levels s ON s.product_id=p.id AND s.branch_id=b WHERE s.qty IS DISTINCT FROM p.stock) THEN RAISE EXCEPTION 'Rekonsiliasi cabang gagal'; END IF;
 IF EXISTS(SELECT 1 FROM b2_sale x JOIN public.products p ON p.id=x.product_id LEFT JOIN public.stock_levels s ON s.product_id=p.id AND s.branch_id=b WHERE x.new_conv<>x.unit_qty AND s.qty IS DISTINCT FROM p.stock) THEN RAISE EXCEPTION 'Saldo produk koreksi transaksi tidak cocok'; END IF;
 IF EXISTS(SELECT 1 FROM public.acct_lines WHERE kos_id=k GROUP BY entry_id HAVING sum(debit-credit)<>0) THEN RAISE EXCEPTION 'Jurnal tidak seimbang'; END IF;
 IF (SELECT sum(cost_total) FROM public.sales WHERE kos_id=k AND status='selesai')<>29200 OR (SELECT sum(total) FROM public.sales WHERE kos_id=k AND status='selesai')<>190000 THEN RAISE EXCEPTION 'Total hasil berbeda dari simulasi'; END IF;
 PERFORM public.config_log(k,'audit_b2_20261217','paket',NULL,jsonb_build_object('sale_lines',58,'stock_open',15,'opening_note',7,'sync_journals',sync_n),'Paket B2 — seluruh nilai estimasi telah disetujui','tinggi',auth.uid()::text);
 RETURN jsonb_build_object('sales_changed',19,'sale_lines',58,'qty_out',88,'hpp_delta',28400,'journal_sync',sync_n);
END $$;

CREATE TEMP TABLE preflight AS SELECT (SELECT count(*) FROM stock_moves) moves,(SELECT count(*) FROM acct_entries) entries,(SELECT count(*) FROM config_history) audit_n,(SELECT sum(stock) FROM products) qty,(SELECT sum(cost_total) FROM sales) hpp;
DO $$ BEGIN
 BEGIN PERFORM pg_temp.prasara_b2_apply('NO'); RAISE EXCEPTION 'expected approval rejection'; EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'Approval tidak ada' THEN RAISE; END IF; END;
 PERFORM set_config('request.jwt.claims',json_build_object('sub',sid(4),'role','authenticated')::text,true);
 BEGIN PERFORM pg_temp.prasara_b2_apply('APPROVED_B2_STAGING_ONLY'); RAISE EXCEPTION 'expected cashier rejection'; EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'Bukan owner/tenant tidak aktif' THEN RAISE; END IF; END;
 PERFORM set_config('request.jwt.claims',json_build_object('sub',sid(2),'role','authenticated')::text,true);
 INSERT INTO acct_periods VALUES(sid(1),date_trunc('month',current_date)::date,now());
 BEGIN PERFORM pg_temp.prasara_b2_apply('APPROVED_B2_STAGING_ONLY'); RAISE EXCEPTION 'expected period rejection'; EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'Periode tertutup' THEN RAISE; END IF; END;
 DELETE FROM acct_periods WHERE kos_id=sid(1);
 UPDATE sale_lines SET cost=1 WHERE id=sid(601);
 BEGIN PERFORM pg_temp.prasara_b2_apply('APPROVED_B2_STAGING_ONLY'); RAISE EXCEPTION 'expected target rejection'; EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'Target berubah/retur/paket/batch/konsinyasi' THEN RAISE; END IF; END;
 UPDATE sale_lines SET cost=0 WHERE id=sid(601);
 -- Fail late after A/B/C to exercise all-or-nothing rollback.
 UPDATE purchase_lines SET price=1 WHERE id=sid(711);
 BEGIN PERFORM pg_temp.prasara_b2_apply('APPROVED_B2_STAGING_ONLY'); RAISE EXCEPTION 'expected note rejection'; EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'Saldo awal nota tidak cocok' THEN RAISE; END IF; END;
 UPDATE purchase_lines SET price=0 WHERE id=sid(711);
 IF (SELECT count(*) FROM stock_moves)<>(SELECT moves FROM preflight) OR (SELECT count(*) FROM acct_entries)<>(SELECT entries FROM preflight) OR (SELECT count(*) FROM config_history)<>(SELECT audit_n FROM preflight) OR (SELECT sum(stock) FROM products)<>(SELECT qty FROM preflight) OR (SELECT sum(cost_total) FROM sales)<>(SELECT hpp FROM preflight) THEN RAISE EXCEPTION 'V2 rollback fingerprint mismatch'; END IF;
END $$;
SELECT 'PASS V2 owner, approval, closed period, target drift, late rollback' AS test;
SELECT pg_temp.prasara_b2_apply('APPROVED_B2_STAGING_ONLY') AS v2_result;
DO $$ BEGIN
 BEGIN PERFORM pg_temp.prasara_b2_apply('APPROVED_B2_STAGING_ONLY'); RAISE EXCEPTION 'expected duplicate'; EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'Paket telah dicatat' THEN RAISE; END IF; END;
 IF (SELECT count(*) FROM acct_entries)-(SELECT entries FROM preflight)<>43 THEN RAISE EXCEPTION 'V2 journal count mismatch'; END IF;
 IF (SELECT count(*) FROM config_history WHERE action='audit_b2_sale_line')<>58 THEN RAISE EXCEPTION 'V2 audit rows mismatch'; END IF;
END $$;
SELECT 'PASS V2 exact journal manifest, immutable snapshots and idempotency' AS test;
-- V2 guard with synthetic constants; install AFTER apply, within same transaction.
CREATE FUNCTION public.prasara_guard_b2_opening_note() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,public AS $$
DECLARE
 target_kos constant text:=sid(1)::text;
 target_note constant text:=sid(700)::text;
 row_data jsonb;
 key_name text:=CASE WHEN TG_TABLE_NAME='purchases' THEN 'id' ELSE 'purchase_id' END;
BEGIN
 IF TG_OP<>'INSERT' THEN row_data:=to_jsonb(OLD); IF row_data->>'kos_id'=target_kos AND row_data->>key_name=target_note THEN RAISE EXCEPTION 'Nota stok awal B2 dilindungi; gunakan prosedur pembalikan valuasi khusus'; END IF; END IF;
 IF TG_OP<>'DELETE' THEN row_data:=to_jsonb(NEW); IF row_data->>'kos_id'=target_kos AND row_data->>key_name=target_note THEN RAISE EXCEPTION 'Nota stok awal B2 dilindungi; gunakan prosedur pembalikan valuasi khusus'; END IF; END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF; RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.prasara_guard_b2_opening_note() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER prasara_b2_opening_note_guard BEFORE UPDATE OR DELETE ON public.purchases FOR EACH ROW EXECUTE FUNCTION public.prasara_guard_b2_opening_note();
CREATE TRIGGER prasara_b2_opening_lines_guard BEFORE INSERT OR UPDATE OR DELETE ON public.purchase_lines FOR EACH ROW EXECUTE FUNCTION public.prasara_guard_b2_opening_note();
CREATE TRIGGER prasara_b2_opening_returns_guard BEFORE INSERT OR UPDATE ON public.purchase_returns FOR EACH ROW EXECUTE FUNCTION public.prasara_guard_b2_opening_note();
CREATE TRIGGER prasara_b2_opening_invoice_guard BEFORE INSERT OR UPDATE ON public.supplier_invoices FOR EACH ROW EXECUTE FUNCTION public.prasara_guard_b2_opening_note();
DO $$ DECLARE q numeric; n bigint; BEGIN
 SELECT sum(stock) INTO q FROM products; SELECT count(*) INTO n FROM stock_moves;
 BEGIN PERFORM purchase_void(sid(700),'synthetic void'); RAISE EXCEPTION 'expected guard'; EXCEPTION WHEN raise_exception THEN IF SQLERRM NOT LIKE 'Nota stok awal B2 dilindungi%' THEN RAISE; END IF; END;
 BEGIN INSERT INTO purchase_returns(kos_id,purchase_id) VALUES(sid(1),sid(700)); RAISE EXCEPTION 'expected guard'; EXCEPTION WHEN raise_exception THEN IF SQLERRM NOT LIKE 'Nota stok awal B2 dilindungi%' THEN RAISE; END IF; END;
 BEGIN INSERT INTO supplier_invoices(kos_id,purchase_id,status) VALUES(sid(1),sid(700),'draf'); RAISE EXCEPTION 'expected guard'; EXCEPTION WHEN raise_exception THEN IF SQLERRM NOT LIKE 'Nota stok awal B2 dilindungi%' THEN RAISE; END IF; END;
 BEGIN UPDATE purchase_lines SET price=5 WHERE id=sid(711); RAISE EXCEPTION 'expected guard'; EXCEPTION WHEN raise_exception THEN IF SQLERRM NOT LIKE 'Nota stok awal B2 dilindungi%' THEN RAISE; END IF; END;
 IF (SELECT sum(stock) FROM products)<>q OR (SELECT count(*) FROM stock_moves)<>n THEN RAISE EXCEPTION 'guard rollback mismatch'; END IF;
END $$;
SELECT 'PASS V2 four note guards and official purchase_void rollback' AS test;
DO $$ DECLARE v jsonb; kpi jsonb; d jsonb; h jsonb; BEGIN
 v:=inventory_valuation(sid(1),NULL);
 kpi:=retail_kpi(sid(1),(SELECT min(sale_date) FROM sales WHERE kos_id=sid(1)),current_date);
 d:=day_close_summary(sid(1),(SELECT min(sale_date) FROM sales WHERE kos_id=sid(1)),sid(3));
 h:=stock_health(sid(1));
 IF (v->>'selisih')::numeric<>0 OR (v->'total'->>'own')::numeric IS DISTINCT FROM (SELECT sum(value) FROM stock_moves WHERE kos_id=sid(1)) THEN RAISE EXCEPTION 'BI valuation mismatch'; END IF;
 IF (kpi->>'omzet')::numeric<>190000 OR (kpi->>'hpp')::numeric<>29200 OR (d->>'omzet')::numeric<>190000 OR (d->>'hpp')::numeric<>29200 OR (d->'kas'->>'akhir')::numeric<>190000 THEN RAISE EXCEPTION 'BI cash/revenue/HPP mismatch: % %',kpi,d; END IF;
 IF (SELECT (j->>'sold30')::numeric FROM jsonb_array_elements(h->'rows') j WHERE j->>'product_id'=sid(201)::text)<>12 THEN RAISE EXCEPTION 'stock_health quantity mismatch'; END IF;
END $$;
SELECT 'PASS V2 official retail_kpi, day_close_summary, cash_book_until, stock_health and valuation totals' AS test;
\if :historical
DO $$ DECLARE today_kpi jsonb; old_kpi jsonb; h jsonb; v jsonb; last_seen timestamptz; BEGIN
 today_kpi:=retail_kpi(sid(1),current_date,current_date);
 old_kpi:=retail_kpi(sid(1),current_date-2,current_date-2);
 h:=stock_health(sid(1));
 v:=inventory_valuation(sid(1),current_date-2);
 IF (today_kpi->>'omzet')::numeric<>0 OR (today_kpi->>'hpp')::numeric<>0 OR (old_kpi->>'omzet')::numeric<>190000 OR (old_kpi->>'hpp')::numeric<>29200 THEN RAISE EXCEPTION 'historical sales or HPP date mismatch'; END IF;
 SELECT (j->>'last_sale')::timestamptz INTO last_seen FROM jsonb_array_elements(h->'rows') j WHERE j->>'product_id'=sid(210)::text;
 IF last_seen::date<>current_date THEN RAISE EXCEPTION 'expected known stock_health timestamp issue not reproduced'; END IF;
 IF v->>'basis'<>'waktu_dicatat' OR v->>'selisih' IS NOT NULL THEN RAISE EXCEPTION 'historical valuation basis wrong'; END IF;
END $$;
SELECT 'PASS historical sales report: original date retains HPP, correction date no revenue' AS test;
SELECT 'KNOWN GAP stock_health: historical zero-quantity HPP correction is counted as latest sale; release blocked until reviewed' AS test;
\endif
-- Verify actual auth.uid claims and actual member_can role logic through RLS.
SET LOCAL ROLE authenticated;
DO $$BEGIN IF EXISTS(SELECT 1 FROM products WHERE kos_id=sid(999)) OR NOT EXISTS(SELECT 1 FROM products WHERE kos_id=sid(1)) THEN RAISE EXCEPTION 'owner select RLS'; END IF; END$$;
SELECT set_config('request.jwt.claims',json_build_object('sub',sid(4),'role','authenticated')::text,true);
DO $$BEGIN IF EXISTS(SELECT 1 FROM sales WHERE kos_id=sid(1)) OR EXISTS(SELECT 1 FROM acct_lines WHERE kos_id=sid(1)) THEN RAISE EXCEPTION 'cashier finance RLS'; END IF; END$$;
SELECT set_config('request.jwt.claims',json_build_object('sub',sid(5),'role','authenticated')::text,true);
DO $$BEGIN IF NOT EXISTS(SELECT 1 FROM products WHERE kos_id=sid(1)) OR EXISTS(SELECT 1 FROM acct_lines WHERE kos_id=sid(1)) THEN RAISE EXCEPTION 'warehouse scope RLS'; END IF; END$$;
SELECT set_config('request.jwt.claims',json_build_object('sub',sid(6),'role','authenticated')::text,true);
DO $$BEGIN IF EXISTS(SELECT 1 FROM products WHERE kos_id=sid(1)) THEN RAISE EXCEPTION 'inactive member RLS'; END IF; END$$;
SELECT set_config('request.jwt.claims',json_build_object('sub',sid(998),'role','authenticated')::text,true);
DO $$BEGIN IF EXISTS(SELECT 1 FROM products WHERE kos_id=sid(1)) OR EXISTS(SELECT 1 FROM sales WHERE kos_id=sid(1)) OR EXISTS(SELECT 1 FROM acct_lines WHERE kos_id=sid(1)) THEN RAISE EXCEPTION 'cross tenant RLS'; END IF; END$$;
RESET ROLE;
SELECT 'PASS actual auth.uid, member_can, role_allows: owner/cashier/warehouse/inactive/other tenant' AS test;
ROLLBACK;
