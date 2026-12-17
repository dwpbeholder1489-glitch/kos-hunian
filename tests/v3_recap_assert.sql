-- Exercise the exact modified inventory block; full biz_recap_core includes unrelated modules.
CREATE FUNCTION pg_temp.recap_inventory_block(p_kos uuid,p_from date,p_to date) RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE r jsonb:='{}'::jsonb;
BEGIN
  if exists (select 1 from stock_moves where kos_id = p_kos) then
    r := r || jsonb_build_object('persediaan', (
      with m as (select kind, delta, value, (created_at at time zone 'Asia/Jakarta')::date d from stock_moves where kos_id = p_kos and kind <> 'transfer')
      select jsonb_build_object(
        'awal', jsonb_build_object('qty', round(coalesce(sum(delta) filter (where d < p_from), 0), 3), 'nilai', round(coalesce(sum(value) filter (where d < p_from), 0), 2)),
        'akhir', jsonb_build_object('qty', round(coalesce(sum(delta) filter (where d <= p_to), 0), 3), 'nilai', round(coalesce(sum(value) filter (where d <= p_to), 0), 2)),
        'jenis', (select coalesce(jsonb_agg(jsonb_build_object('kind', kind, 'n', n, 'qty', round(q, 3), 'nilai', round(v, 2)) order by kind), '[]') from (
            select kind, count(*) n, sum(delta) q, sum(value) v from m where d between p_from and p_to group by 1) z),
        'jual_qty_mutasi', round(coalesce(-sum(delta) filter (where d between p_from and p_to and kind = 'jual'), 0), 3),
        'jual_qty', (select round(coalesce(-sum(sm.delta),0),3) from stock_moves sm join sales ss on ss.id=sm.ref_id and ss.kos_id=sm.kos_id
                     where sm.kos_id=p_kos and sm.kind='jual' and sm.delta<0 and ss.status='selesai' and ss.sale_date between p_from and p_to),
        'basis_jual_qty','tanggal_transaksi','basis_mutasi','waktu_dicatat')
      from m));
  end if;
 RETURN r->'persediaan';
END $$;
DO $$ DECLARE v_today date:=(now() at time zone 'Asia/Jakarta')::date; now_report jsonb; old_report jsonb; BEGIN
 now_report:=pg_temp.recap_inventory_block(sid(1),v_today,v_today);
 old_report:=pg_temp.recap_inventory_block(sid(1),v_today-2,v_today-2);
 IF (now_report->>'jual_qty')::numeric<>0 OR (now_report->>'jual_qty_mutasi')::numeric<>88 THEN RAISE EXCEPTION 'recap correction-day quantity mismatch: %',now_report; END IF;
 IF (old_report->>'jual_qty')::numeric<>146 OR (old_report->>'jual_qty_mutasi')::numeric<>58 THEN RAISE EXCEPTION 'recap original sale quantity mismatch: %',old_report; END IF;
 IF now_report->>'basis_jual_qty'<>'tanggal_transaksi' OR now_report->>'basis_mutasi'<>'waktu_dicatat' THEN RAISE EXCEPTION 'recap basis mismatch'; END IF;
END $$;
SELECT 'PASS exact biz_recap_core inventory block: 146 historical sales units, 88 recorded correction units, zero new sale units' AS test;
