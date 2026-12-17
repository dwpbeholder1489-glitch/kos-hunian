-- Candidate full function. Only inventory block modified; no production identifiers.
CREATE OR REPLACE FUNCTION public.biz_recap_core(p_kos uuid, p_from date, p_to date, p_branch uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_type text; v_tpl text; v_grain text; r jsonb; v_today date := (now() at time zone 'Asia/Jakarta')::date;
begin
  select business_type, template_code into v_type, v_tpl from kos where id = p_kos;
  if v_type is null then raise exception 'Bisnis tidak ditemukan'; end if;
  v_grain := case when p_to - p_from <= 62 then 'day' else 'month' end;

  r := jsonb_build_object('jenis', v_type, 'template', v_tpl, 'from', p_from, 'to', p_to, 'branch', p_branch,
    'ringkas', biz_figures_total(p_kos, p_from, p_to, p_branch));

  -- Laba rugi per kelompok akun & per akun beban (jurnal periode; dengan filter lokasi bila dipilih)
  r := r || jsonb_build_object('kelas', (
    select coalesce(jsonb_object_agg(k, v), '{}') from (
      select biz_fin_class(a.type, a.sys_key) k,
             round(sum(case when a.type = 'pendapatan' then l.credit - l.debit else l.debit - l.credit end), 2) v
      from acct_lines l join acct_entries e on e.id = l.entry_id join acct_accounts a on a.id = l.account_id
      where l.kos_id = p_kos and e.entry_date between p_from and p_to and a.type in ('pendapatan', 'beban')
        and (p_branch is null or acct_line_branch(l.source_type, l.source_id) = p_branch)
      group by 1) z),
    'beban_akun', (
    select coalesce(jsonb_agg(jsonb_build_object('akun', name, 'sys', sys_key, 'kelas', k, 'nilai', v) order by v desc), '[]') from (
      select a.name, a.sys_key, biz_fin_class(a.type, a.sys_key) k, round(sum(l.debit - l.credit), 2) v
      from acct_lines l join acct_entries e on e.id = l.entry_id join acct_accounts a on a.id = l.account_id
      where l.kos_id = p_kos and e.entry_date between p_from and p_to and a.type = 'beban'
        and (p_branch is null or acct_line_branch(l.source_type, l.source_id) = p_branch)
      group by 1, 2, 3 having sum(l.debit - l.credit) <> 0) z));

  -- Tren di dalam periode (harian ≤ 62 hari, selain itu bulanan), slot kosong tetap ada
  r := r || jsonb_build_object('grain', v_grain, 'tren', (
    select coalesce(jsonb_agg(jsonb_build_object('mulai', s.b, 'pendapatan', coalesce(f.pendapatan, 0), 'hpp', coalesce(f.hpp, 0),
             'biaya', coalesce(f.biaya, 0), 'transaksi', coalesce(f.transaksi, 0), 'pelanggan', coalesce(f.pelanggan, 0)) order by s.b), '[]')
    from (select g::date b from generate_series(case when v_grain = 'day' then p_from else date_trunc('month', p_from)::date end, p_to,
                                                 case when v_grain = 'day' then interval '1 day' else interval '1 month' end) g) s
    left join biz_figures(p_kos, p_from, p_to, v_grain, p_branch) f on f.b = s.b));

  -- Saldo per akun (semua lokasi): saldo sebelum periode, debit & kredit di dalam periode. Rumus kelompok di lib/recap.js.
  r := r || jsonb_build_object('akun', (
    select coalesce(jsonb_agg(jsonb_build_object('id', z.id, 'name', z.name, 'type', z.type, 'sys', z.sys_key, 'kelas', biz_fin_class(z.type, z.sys_key),
             'open', round(z.open, 2), 'dr', round(z.dr, 2), 'cr', round(z.cr, 2)) order by z.code), '[]')
    from (select a.id, a.code, a.name, a.type, a.sys_key,
                 coalesce(sum(l.debit - l.credit) filter (where e.entry_date < p_from), 0) open,
                 coalesce(sum(l.debit) filter (where e.entry_date between p_from and p_to), 0) dr,
                 coalesce(sum(l.credit) filter (where e.entry_date between p_from and p_to), 0) cr
          from acct_accounts a
          join acct_lines l on l.account_id = a.id and l.kos_id = p_kos
          join acct_entries e on e.id = l.entry_id and e.entry_date <= p_to
          where a.kos_id = p_kos
          group by a.id, a.code, a.name, a.type, a.sys_key) z
    where z.open <> 0 or z.dr <> 0 or z.cr <> 0));

  -- Kas & bank: total masuk/keluar per jurnal (pindah kas↔bank neto 0 tidak dihitung) + per slot waktu
  r := r || jsonb_build_object('kas', (
    with ent as (
      select e.entry_date d, sum(l.debit - l.credit) k
      from acct_entries e join acct_lines l on l.entry_id = e.id join acct_accounts a on a.id = l.account_id
      where e.kos_id = p_kos and e.entry_date between p_from and p_to and a.sys_key in ('kas', 'bank')
      group by e.id, e.entry_date having sum(l.debit - l.credit) <> 0),
    bk as (select case when v_grain = 'day' then d else date_trunc('month', d)::date end b,
                  coalesce(sum(k) filter (where k > 0), 0) masuk, coalesce(-sum(k) filter (where k < 0), 0) keluar
           from ent group by 1)
    select jsonb_build_object(
      'masuk', round((select coalesce(sum(masuk), 0) from bk), 2), 'keluar', round((select coalesce(sum(keluar), 0) from bk), 2),
      'buckets', (select coalesce(jsonb_agg(jsonb_build_object('mulai', s.b, 'masuk', round(coalesce(bk.masuk, 0), 2), 'keluar', round(coalesce(bk.keluar, 0), 2)) order by s.b), '[]')
                  from (select g::date b from generate_series(case when v_grain = 'day' then p_from else date_trunc('month', p_from)::date end, p_to,
                          case when v_grain = 'day' then interval '1 day' else interval '1 month' end) g) s left join bk on bk.b = s.b))));

  -- Pengeluaran per kategori (dokumen Pengeluaran/Kas; jurnal tetap sumber "biaya operasional")
  r := r || jsonb_build_object('pengeluaran', (
    select jsonb_build_object(
      'operasional', round(coalesce(sum(x.amount) filter (where x.kind = 'operasional'), 0), 2),
      'modal', round(coalesce(sum(x.amount) filter (where x.kind = 'modal'), 0), 2),
      'non_operasional', round(coalesce(sum(x.amount) filter (where x.kind = 'non_operasional'), 0), 2),
      'n', count(*),
      'kategori', (select coalesce(jsonb_agg(jsonb_build_object('id', cid, 'name', nm, 'kind', kd, 'total', t, 'n', c) order by t desc), '[]') from (
          select e2.category_id cid, coalesce(c.name, 'Tanpa kategori') nm, e2.kind kd, round(sum(e2.amount), 2) t, count(*) c
          from expenses e2 left join expense_categories c on c.id = e2.category_id
          where e2.kos_id = p_kos and e2.date between p_from and p_to and (p_branch is null or e2.branch_id = p_branch)
          group by 1, 2, 3) k))
    from expenses x where x.kos_id = p_kos and x.date between p_from and p_to and (p_branch is null or x.branch_id = p_branch)));

  -- Penjualan toko (rumus retail_report)
  if v_type = 'retail' then
    r := r || jsonb_build_object('penjualan', (
      with s as (select * from sales where kos_id = p_kos and status = 'selesai' and sale_date between p_from and p_to and (p_branch is null or branch_id = p_branch)),
      rt as (select x.* from sale_returns x join sales s0 on s0.id = x.sale_id where x.kos_id = p_kos and x.return_date between p_from and p_to
               and (p_branch is null or s0.branch_id = p_branch)),
      ln as (
        select l.product_id, l.name, l.qty * l.unit_qty q, l.line_total * case when s.subtotal > 0 then s.total / s.subtotal else 1 end - l.tax_amount o,
               l.qty * l.unit_qty * l.cost h
        from sale_lines l join s on s.id = l.sale_id
        union all
        select x.product_id, x.name, -x.qty * x.unit_qty, -x.amount, -x.qty * x.unit_qty * x.cost
        from sale_return_lines x join rt on rt.id = x.return_id),
      pr as (select ln.product_id, max(ln.name) name, sum(q) q, sum(o) o, sum(h) h from ln group by 1)
      select jsonb_build_object(
        'trx', (select count(*) from s),
        'bruto', round((select coalesce(sum(total - tax_amount + discount), 0) from s), 2),
        'diskon', round((select coalesce(sum(discount), 0) from s), 2),
        'promo', round((select coalesce(sum(promo_discount), 0) from s), 2),
        'retur', round((select coalesce(sum(total - tax_amount), 0) from rt), 2),
        'retur_n', (select count(*) from rt),
        'omzet', round((select coalesce(sum(total - tax_amount), 0) from s) - (select coalesce(sum(total - tax_amount), 0) from rt), 2),
        'ppn', round((select coalesce(sum(tax_amount), 0) from s), 2),
        'hpp', round((select coalesce(sum(cost_total), 0) from s) - (select coalesce(sum(cost_total), 0) from rt), 2),
        'bayar', jsonb_build_object('tunai', (select coalesce(sum(amt_tunai), 0) from s), 'transfer', (select coalesce(sum(amt_transfer), 0) from s),
                                    'kasbon', (select coalesce(sum(amt_kasbon), 0) from s), 'nota', (select coalesce(sum(amt_nota), 0) from s)),
        'grosir', round((select coalesce(sum(total - tax_amount), 0) from s where tier = 'grosir'), 2),
        'batal_n', (select count(*) from sales where kos_id = p_kos and status = 'batal' and sale_date between p_from and p_to and (p_branch is null or branch_id = p_branch)),
        'tanpa_modal', (select count(distinct s.id) from s join sale_lines l on l.sale_id = s.id where l.cost = 0 and l.line_total > 0),
        'kategori', (select coalesce(jsonb_agg(jsonb_build_object('id', cid, 'name', nm, 'qty', round(q, 3), 'omzet', round(o, 2), 'laba', round(o - h, 2)) order by o desc), '[]') from (
            select p.category_id cid, coalesce(c.name, 'Tanpa kategori') nm, sum(pr.q) q, sum(pr.o) o, sum(pr.h) h
            from pr left join products p on p.id = pr.product_id left join product_categories c on c.id = p.category_id group by 1, 2) k),
        'produk', (select coalesce(jsonb_agg(jsonb_build_object('id', product_id, 'name', name, 'qty', round(q, 3), 'omzet', round(o, 2), 'laba', round(o - h, 2)) order by o desc), '[]')
                   from (select * from pr order by o desc limit 10) t))));
  end if;

  -- Jasa & kuliner: layanan/menu terlaris dari pesanan selesai; Kos & jasa: angka operasional mentah (industry_kpi_period)
  if v_type = 'jasa' then
    r := r || jsonb_build_object('layanan', (
      select coalesce(jsonb_agg(jsonb_build_object('name', nm, 'qty', round(q, 3), 'unit', un, 'nilai', round(v, 2), 'pesanan', n) order by v desc), '[]') from (
        select l.name nm, max(l.unit) un, sum(l.qty) q, sum(l.line_total) v, count(distinct l.order_id) n
        from svc_order_lines l join svc_orders o on o.id = l.order_id
        where o.kos_id = p_kos and o.status = 'selesai' and o.completed_date between p_from and p_to
        group by 1 order by 4 desc limit 10) z),
      'uang_masuk_jasa', (select round(coalesce(sum(amount) filter (where kind <> 'kembali'), 0) - coalesce(sum(amount) filter (where kind = 'kembali'), 0), 2)
                          from svc_payments where kos_id = p_kos and status <> 'batal' and (paid_at at time zone 'Asia/Jakarta')::date between p_from and p_to));
  end if;
  if v_type in ('jasa', 'properti') then
    r := r || jsonb_build_object('operasional', industry_kpi_period(p_kos, p_from, p_to));
  end if;
  if v_type = 'properti' then
    r := r || jsonb_build_object('sewa', jsonb_build_object(
      'tagihan_terbit', (select coalesce(sum(amount), 0) from invoices where kos_id = p_kos and status = 'terbit' and (created_at at time zone 'Asia/Jakarta')::date between p_from and p_to),
      'tagihan_terbit_n', (select count(*) from invoices where kos_id = p_kos and status = 'terbit' and (created_at at time zone 'Asia/Jakarta')::date between p_from and p_to),
      'tunggakan_total', (select round(coalesce(sum(greatest(i.amount - coalesce((select sum(p.amount) from payments p where p.invoice_id = i.id and p.status = 'terverifikasi' and p.paid_at <= p_to), 0), 0)), 0), 2)
                          from invoices i where i.kos_id = p_kos and i.status = 'terbit' and i.due_date <= least(p_to, v_today)),
      'penghuni_aktif', (select count(distinct occupant_id) from leases where kos_id = p_kos and start_date <= p_to and (end_date is null or end_date >= p_to) and status <> 'batal'),
      'booking_baru', (select count(*) from bookings where kos_id = p_kos and (created_at at time zone 'Asia/Jakarta')::date between p_from and p_to)));
  end if;

  -- Pembelian (bila ada belanja)
  if exists (select 1 from purchases where kos_id = p_kos) then
    r := r || jsonb_build_object('pembelian', (
      with b as (select * from purchases where kos_id = p_kos and status in ('selesai', 'sebagian') and purchase_date between p_from and p_to and (p_branch is null or branch_id = p_branch))
      select jsonb_build_object(
        'n', (select count(*) from b), 'total', round((select coalesce(sum(total), 0) from b), 2),
        'utang', round((select coalesce(sum(total), 0) from b where pay_method = 'utang'), 2),
        'retur', round((select coalesce(sum(total), 0) from purchase_returns where kos_id = p_kos and return_date between p_from and p_to), 2),
        'retur_n', (select count(*) from purchase_returns where kos_id = p_kos and return_date between p_from and p_to),
        'dipesan_n', (select count(*) from purchases where kos_id = p_kos and status = 'dipesan' and purchase_date <= p_to and (p_branch is null or branch_id = p_branch)),
        'dipesan', round((select coalesce(sum(coalesce(order_total, total)), 0) from purchases where kos_id = p_kos and status = 'dipesan' and purchase_date <= p_to and (p_branch is null or branch_id = p_branch)), 2),
        'supplier', (select coalesce(jsonb_agg(jsonb_build_object('id', cid, 'name', nm, 'n', c, 'total', t) order by t desc), '[]') from (
            select b.contact_id cid, coalesce(k.name, 'Tanpa supplier') nm, count(*) c, round(sum(b.total), 2) t
            from b left join contacts k on k.id = b.contact_id group by 1, 2 order by 4 desc limit 10) z))));
  end if;

  -- Persediaan dari kartu stok (semua lokasi; 'transfer' bukan masuk/keluar bisnis)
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

  -- Pelanggan (segmen Analisis Bisnis) + kontak baru
  r := r || jsonb_build_object('pelanggan', (
    select jsonb_build_object(
      'aktif', count(*) filter (where n_now > 0), 'baru', count(*) filter (where seg = 'baru'), 'setia', count(*) filter (where seg = 'setia'),
      'kadang', count(*) filter (where seg = 'kadang'), 'tidak_aktif', count(*) filter (where seg = 'tidak_aktif'),
      'berulang', count(*) filter (where n_now >= 2), 'nilai', round(coalesce(sum(v_now), 0), 2),
      'terdaftar', (select count(*) from contacts where kos_id = p_kos and kind = 'pelanggan' and (created_at at time zone 'Asia/Jakarta')::date <= p_to
                     and (archived_at is null or (archived_at at time zone 'Asia/Jakarta')::date > p_to)),
      'terdaftar_baru', (select count(*) from contacts where kos_id = p_kos and kind = 'pelanggan' and (created_at at time zone 'Asia/Jakarta')::date between p_from and p_to))
    from biz_customer_rows(p_kos, p_from, p_to, p_branch)));

  -- Karyawan (SDM, gaji, kasbon, komisi) — hanya bila ada data
  if exists (select 1 from staff where kos_id = p_kos) or exists (select 1 from payroll_runs where kos_id = p_kos) then
    r := r || jsonb_build_object('karyawan', jsonb_build_object(
      'aktif', (select count(*) from staff where kos_id = p_kos and coalesce(join_date, p_from) <= p_to and (end_date is null or end_date >= p_from) and (active or end_date is not null)),
      'kehadiran', (select coalesce(jsonb_object_agg(status, n), '{}') from (select status, count(*) n from attendance where kos_id = p_kos and work_date between p_from and p_to group by 1) z),
      'jam', (select round(coalesce(sum(hours), 0), 1) from attendance where kos_id = p_kos and work_date between p_from and p_to),
      'lembur', (select round(coalesce(sum(overtime), 0), 1) from attendance where kos_id = p_kos and work_date between p_from and p_to),
      'gaji', (select round(coalesce(sum(total_net), 0), 2) from payroll_runs where kos_id = p_kos and status = 'dibayar' and paid_date between p_from and p_to),
      'gaji_n', (select count(*) from payroll_runs where kos_id = p_kos and status = 'dibayar' and paid_date between p_from and p_to),
      'kasbon', (select round(coalesce(sum(amount), 0), 2) from staff_advances where kos_id = p_kos and status = 'aktif' and date between p_from and p_to),
      'komisi', (select round(coalesce(sum(amount), 0), 2) from commission_payouts where kos_id = p_kos and month between date_trunc('month', p_from)::date and p_to)));
  end if;

  -- Aset tetap (penyusutan & nilai buku dari jurnal di lib/recap.js)
  if exists (select 1 from fixed_assets where kos_id = p_kos) then
    r := r || jsonb_build_object('aset', jsonb_build_object(
      'baru_n', (select count(*) from fixed_assets where kos_id = p_kos and start_date between p_from and p_to),
      'baru', (select round(coalesce(sum(cost), 0), 2) from fixed_assets where kos_id = p_kos and start_date between p_from and p_to),
      'lepas_n', (select count(*) from fixed_assets where kos_id = p_kos and status = 'dilepas' and disposed_date between p_from and p_to),
      'lepas', (select round(coalesce(sum(disposal_amount), 0), 2) from fixed_assets where kos_id = p_kos and status = 'dilepas' and disposed_date between p_from and p_to),
      'aktif', (select count(*) from fixed_assets where kos_id = p_kos and start_date <= p_to and (status = 'aktif' or disposed_date > p_to))));
  end if;

  -- Setoran pajak (kas)
  r := r || jsonb_build_object('setor_pajak', (select round(coalesce(sum(amount), 0), 2) from cash_entries where kos_id = p_kos and kind = 'bayar_pajak' and date between p_from and p_to));

  -- Proyek (bila dipakai)
  if exists (select 1 from prj_projects where kos_id = p_kos) then
    r := r || jsonb_build_object('proyek', jsonb_build_object(
      'mulai', (select count(*) from prj_projects where kos_id = p_kos and start_date between p_from and p_to),
      'selesai', (select count(*) from prj_projects where kos_id = p_kos and status = 'selesai' and (closed_at at time zone 'Asia/Jakarta')::date between p_from and p_to),
      'ditagih', (select round(coalesce(sum(amount), 0), 2) from prj_invoices where kos_id = p_kos and status <> 'batal' and issue_date between p_from and p_to),
      'diterima', (select round(coalesce(sum(amount) filter (where kind = 'bayar'), 0) - coalesce(sum(amount) filter (where kind = 'kembali'), 0), 2)
                   from prj_payments where kos_id = p_kos and status <> 'batal' and pay_date between p_from and p_to)));
  end if;

  -- Aktivitas (jumlah peristiwa per area & jenis; rinciannya lewat activity_feed yang memfilter hak akses)
  r := r || jsonb_build_object('aktivitas', (
    select jsonb_build_object('total', count(*),
      'area', (select coalesce(jsonb_object_agg(coalesce(area, '-'), n), '{}') from (
          select area, count(*) n from domain_events where kos_id = p_kos and (occurred_at at time zone 'Asia/Jakarta')::date between p_from and p_to group by 1) z),
      'jenis', (select coalesce(jsonb_agg(jsonb_build_object('type', t, 'label', event_label(t), 'area', ar, 'n', n) order by n desc), '[]') from (
          select event_type t, max(area) ar, count(*) n from domain_events where kos_id = p_kos and (occurred_at at time zone 'Asia/Jakarta')::date between p_from and p_to
          group by 1 order by 3 desc limit 12) z))
    from domain_events where kos_id = p_kos and (occurred_at at time zone 'Asia/Jakarta')::date between p_from and p_to));

  return r;
end $function$;
