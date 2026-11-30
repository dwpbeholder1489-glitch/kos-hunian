-- Pencarian Bisnis (Intelligent Global Search), 29 Nov 2026.
-- SATU pintu data untuk pencarian di topbar, halaman /pencarian, dan Modul Bisnis: biz_search(...).
-- • Tanpa tabel baru, tanpa AI berbayar: bahasa sehari-hari, sinonim, salah ketik & periode diurai di browser (lib/search/*),
--   server hanya mencari ENTITAS (barang, pelanggan, supplier, nota, pesanan, kamar, penghuni, proyek, layanan) dan menghitung
--   RINGKASAN untuk maksud yang dikenali — angka ringkasan memakai fungsi laporan yang sama (retail_report, svc_report,
--   biz_figures_total, receivable_open_core, payable_open, invoice_summary) sehingga sama dengan halaman laporan.
-- • Hak akses: setiap jenis entitas & ringkasan memeriksa area peran (member_in) seperti RLS tabelnya; yang tidak boleh
--   dilewati (entitas) atau dicantumkan di "locked" TANPA angka (ringkasan). Hanya bisnis p_kos (isolasi antar bisnis).
-- • Toleransi salah ketik nama: pg_trgm (word_similarity) bila ekstensi tersedia; tanpa ekstensi tetap jalan (cocok kata saja).

do $$
declare s text;
begin
  select n.nspname into s from pg_extension e join pg_namespace n on n.oid = e.extnamespace where e.extname = 'pg_trgm';
  if s is null then
    begin
      create extension if not exists pg_trgm schema extensions;
      s := 'extensions';
    exception when others then s := null;
    end;
  end if;
  if s is not null then
    execute format('create or replace function public.srch_sim(a text, b text) returns real language sql immutable parallel safe as $f$ select %I.word_similarity(a, b) $f$', s);
  else
    create or replace function public.srch_sim(a text, b text) returns real language sql immutable parallel safe as $f$ select 0::real $f$;
  end if;
end $$;

-- Normalisasi teks pencarian: huruf kecil, tanpa tanda baca, spasi tunggal
create or replace function public.srch_norm(p text) returns text language sql immutable parallel safe as $$
  select btrim(regexp_replace(regexp_replace(lower(coalesce(p, '')), '[^a-z0-9\s\-/.]', ' ', 'g'), '\s+', ' ', 'g'))
$$;

-- Skor kecocokan 0..1 (0 = tidak cocok). q sudah dinormalisasi.
create or replace function public.srch_score(q text, t text) returns real language sql immutable parallel safe as $$
  select case
    when q = '' or t is null or btrim(t) = '' then 0
    when srch_norm(t) = q then 1
    when srch_norm(t) like q || '%' then 0.92
    when not exists (select 1 from unnest(string_to_array(q, ' ')) w where w <> '' and position(w in srch_norm(t)) = 0) then 0.8
    when length(q) >= 4 and srch_sim(q, srch_norm(t)) >= 0.4 then (srch_sim(q, srch_norm(t)) * 0.7)::real
    else 0 end
$$;

create or replace function public.biz_search(p_kos uuid, p_q text default '', p_intents text[] default '{}', p_from date default null, p_to date default null,
  p_cmp_from date default null, p_cmp_to date default null, p_limit int default 6)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_today date := (now() at time zone 'Asia/Jakarta')::date;
  v_q text := left(srch_norm(p_q), 80);
  v_lim int := least(greatest(coalesce(p_limit, 6), 1), 20);
  v_type text; v_tpl text; v_cat text;
  v_from date := coalesce(p_from, (now() at time zone 'Asia/Jakarta')::date);
  v_to date := coalesce(p_to, (now() at time zone 'Asia/Jakarta')::date);
  v_fin boolean; v_stock boolean; v_sell boolean; v_rent boolean; v_ops boolean; v_settings boolean;
  v_ent jsonb := '[]'::jsonb; v_sum jsonb := '{}'::jsonb; v_locked text[] := '{}'; v_rows jsonb;
  v_rr jsonb; v_cmp jsonb; v_i text; v_synced boolean := false;
begin
  if p_kos is null or not is_member(p_kos) then raise exception 'Tidak punya akses ke bisnis ini'; end if;
  if v_to < v_from then raise exception 'Periode tidak valid'; end if;
  if v_to - v_from > 400 then v_from := v_to - 400; end if;
  if (p_cmp_from is null) <> (p_cmp_to is null) or p_cmp_to < p_cmp_from or p_cmp_to - p_cmp_from > 400 then
    p_cmp_from := null; p_cmp_to := null; end if;
  select business_type, template_code, category_code into v_type, v_tpl, v_cat from kos where id = p_kos;
  v_fin := member_in('finance', p_kos); v_stock := member_in('stock', p_kos); v_sell := member_in('sell', p_kos);
  v_rent := member_in('rent', p_kos); v_ops := member_in('ops', p_kos); v_settings := member_in('settings', p_kos);

  -- ===================== ENTITAS =====================
  if length(v_q) >= 2 then
    -- Barang / bahan (RLS products: stock,finance; kasir juga perlu menemukan barang — tanpa modal)
    if v_stock or v_fin or v_sell then
      select coalesce(jsonb_agg(x order by x->>'score' desc, x->>'title'), '[]') into v_rows from (
        select jsonb_build_object('type', 'product', 'id', p.id, 'title', p.name, 'score', s.sc,
          'sku', p.sku, 'stock', p.stock, 'unit', p.base_unit, 'min', p.min_stock, 'kit', p.is_kit, 'active', p.active,
          'category', (select c.name from product_categories c where c.id = p.category_id),
          'price', (select u.price_retail from product_units u where u.product_id = p.id order by u.qty, u.sort limit 1)) x
        from products p
        cross join lateral (select greatest(srch_score(v_q, p.name), case when srch_norm(p.sku) = v_q then 1 else 0 end,
          case when exists (select 1 from product_units u where u.product_id = p.id and srch_norm(u.barcode) = v_q) then 1 else 0 end)::real as sc) s
        where p.kos_id = p_kos and s.sc > 0
        order by p.active desc, s.sc desc, p.name limit v_lim) z;
      v_ent := v_ent || v_rows;
    end if;
    -- Pelanggan & supplier (RLS contacts: stock,finance)
    if v_stock or v_fin then
      select coalesce(jsonb_agg(x), '[]') into v_rows from (
        select jsonb_build_object('type', case when c.kind = 'supplier' then 'supplier' else 'customer' end, 'id', c.id, 'title', c.name,
          'score', s.sc, 'phone', c.phone, 'tipe', c.tipe, 'archived', c.archived_at is not null) x
        from contacts c
        cross join lateral (select greatest(srch_score(v_q, c.name),
          case when length(regexp_replace(v_q, '\D', '', 'g')) >= 5 and regexp_replace(coalesce(c.phone, ''), '\D', '', 'g') like '%' || regexp_replace(v_q, '\D', '', 'g') || '%' then 0.9 else 0 end)::real as sc) s
        where c.kos_id = p_kos and s.sc > 0
        order by c.archived_at nulls first, s.sc desc, c.name limit v_lim) z;
      v_ent := v_ent || v_rows;
    end if;
    -- Nota penjualan (finance: semua; kasir: miliknya sendiri) — dicari lewat nomor
    if (v_fin or v_sell) and v_type = 'retail' then
      select coalesce(jsonb_agg(jsonb_build_object('type', 'sale', 'id', s.id, 'title', s.number, 'score', 0.95, 'date', s.sale_date, 'status', s.status,
          'amount', case when v_fin then s.total end, 'contact', (select c.name from contacts c where c.id = s.contact_id)) order by s.sale_date desc), '[]') into v_rows
      from (select * from sales s where s.kos_id = p_kos and srch_norm(s.number) like '%' || v_q || '%' and (v_fin or s.created_by = auth.uid())
            order by s.sale_date desc limit v_lim) s;
      v_ent := v_ent || v_rows;
    end if;
    -- Belanja ke supplier (stock,finance)
    if (v_stock or v_fin) then
      select coalesce(jsonb_agg(jsonb_build_object('type', 'purchase', 'id', p.id, 'title', p.number, 'score', 0.9, 'date', p.purchase_date, 'status', p.status,
          'amount', case when v_fin then p.total end, 'contact', (select c.name from contacts c where c.id = p.contact_id))), '[]') into v_rows
      from (select * from purchases p where p.kos_id = p_kos and srch_norm(p.number) like '%' || v_q || '%' order by p.purchase_date desc limit v_lim) p;
      v_ent := v_ent || v_rows;
    end if;
    -- Pesanan grosir (sell,finance)
    if (v_sell or v_fin) and v_type = 'retail' then
      select coalesce(jsonb_agg(jsonb_build_object('type', 'so_order', 'id', o.id, 'title', o.number, 'score', 0.9, 'date', o.order_date, 'status', o.status,
          'amount', case when v_fin then o.total end, 'contact', (select c.name from contacts c where c.id = o.contact_id))), '[]') into v_rows
      from (select * from so_orders o where o.kos_id = p_kos and srch_norm(o.number) like '%' || v_q || '%' order by o.order_date desc limit v_lim) o;
      v_ent := v_ent || v_rows;
    end if;
    -- Pesanan jasa/kuliner (sell,ops; nilai hanya finance)
    if (v_sell or v_ops or v_fin) and v_type = 'jasa' then
      select coalesce(jsonb_agg(x), '[]') into v_rows from (
        select jsonb_build_object('type', 'svc_order', 'id', o.id, 'title', o.number, 'score', greatest(case when srch_norm(o.number) like '%' || v_q || '%' then 0.95 else 0 end, srch_score(v_q, o.customer_name)),
          'contact', o.customer_name, 'status', o.status, 'date', (o.received_at at time zone 'Asia/Jakarta')::date, 'due', o.due_at,
          'amount', case when v_fin then o.total end) x
        from svc_orders o where o.kos_id = p_kos
          and (srch_norm(o.number) like '%' || v_q || '%' or srch_score(v_q, o.customer_name) > 0)
        order by o.received_at desc limit v_lim) z;
      v_ent := v_ent || v_rows;
    end if;
    -- Layanan / menu
    if (v_sell or v_ops or v_settings or v_fin) and v_type = 'jasa' then
      select coalesce(jsonb_agg(x), '[]') into v_rows from (
        select jsonb_build_object('type', 'service', 'id', v.id, 'title', v.name, 'score', srch_score(v_q, v.name), 'unit', v.unit, 'price', v.price, 'category', v.category, 'active', v.active) x
        from svc_services v where v.kos_id = p_kos and srch_score(v_q, v.name) > 0 order by v.active desc, srch_score(v_q, v.name) desc limit v_lim) z;
      v_ent := v_ent || v_rows;
    end if;
    -- Kamar/unit & penghuni (rent)
    if v_rent and v_type = 'properti' then
      select coalesce(jsonb_agg(x), '[]') into v_rows from (
        select jsonb_build_object('type', 'room', 'id', r.id, 'title', coalesce(nullif(r.name, ''), r.code), 'code', r.code,
          'score', s.sc, 'status', r.status, 'rent', r.rent) x
        from rooms r cross join lateral (select greatest(srch_score(v_q, r.code), srch_score(v_q, r.name))::real as sc) s
        where r.kos_id = p_kos and s.sc > 0
        order by s.sc desc, r.code limit v_lim) z;
      v_ent := v_ent || v_rows;
      select coalesce(jsonb_agg(x), '[]') into v_rows from (
        select jsonb_build_object('type', 'occupant', 'id', o.id, 'title', o.name, 'score', srch_score(v_q, o.name), 'phone', o.phone,
          'room', (select r.code from leases l join rooms r on r.id = l.room_id where l.occupant_id = o.id and l.status = 'aktif' order by l.start_date desc limit 1),
          'active', exists (select 1 from leases l where l.occupant_id = o.id and l.status = 'aktif'),
          'outstanding', (select coalesce(sum(i.outstanding), 0) from invoice_summary i where i.occupant_id = o.id and i.status <> 'batal')) x
        from occupants o where o.kos_id = p_kos and srch_score(v_q, o.name) > 0
        order by srch_score(v_q, o.name) desc limit v_lim) z;
      v_ent := v_ent || v_rows;
    end if;
    -- Proyek / event (prj_access: kelola atau lihat; nilai hanya finance)
    if exists (select 1 from prj_projects where kos_id = p_kos limit 1) then
      select coalesce(jsonb_agg(x), '[]') into v_rows from (
        select jsonb_build_object('type', 'project', 'id', p.id, 'title', p.name, 'number', p.number, 'kind', p.kind, 'status', p.status,
          'score', greatest(srch_score(v_q, p.name), case when srch_norm(p.number) like '%' || v_q || '%' then 0.95 else 0 end),
          'date', p.start_date, 'amount', case when v_fin then p.value end) x
        from prj_projects p where p.kos_id = p_kos
          and (srch_score(v_q, p.name) > 0 or srch_norm(p.number) like '%' || v_q || '%') and prj_access(p.id) is not null
        order by p.start_date desc nulls last limit v_lim) z;
      v_ent := v_ent || v_rows;
    end if;
  end if;

  -- ===================== RINGKASAN (maksud yang dikenali) =====================
  foreach v_i in array coalesce(p_intents, '{}') loop
    continue when v_sum ? v_i or v_i = any(v_locked);
    if v_i = 'penjualan' then
      if not v_fin then v_locked := v_locked || v_i; continue; end if;
      if v_type = 'retail' then
        v_rr := retail_report(p_kos, v_from, v_to);
        v_cmp := case when p_cmp_from is not null then retail_report(p_kos, p_cmp_from, p_cmp_to) end;
        v_sum := v_sum || jsonb_build_object(v_i, jsonb_build_object('kind', 'retail', 'omzet', v_rr->'omzet', 'trx', v_rr->'trx',
          'laba_kotor', (v_rr->>'omzet')::numeric - (v_rr->>'hpp')::numeric, 'tunai', v_rr->'bayar'->'tunai', 'transfer', v_rr->'bayar'->'transfer',
          'kasbon', v_rr->'bayar'->'kasbon', 'retur', v_rr->'retur', 'harian', v_rr->'harian',
          'cmp_omzet', v_cmp->'omzet', 'cmp_trx', v_cmp->'trx'));
      elsif v_type = 'jasa' then
        v_rr := svc_report(p_kos, v_from, v_to);
        v_cmp := case when p_cmp_from is not null then svc_report(p_kos, p_cmp_from, p_cmp_to) end;
        v_sum := v_sum || jsonb_build_object(v_i, jsonb_build_object('kind', 'jasa', 'pendapatan', v_rr->'pendapatan', 'selesai', v_rr->'selesai',
          'masuk', v_rr->'masuk', 'uang_masuk', v_rr->'uang_masuk', 'piutang', v_rr->'piutang', 'harian', v_rr->'harian', 'cmp_pendapatan', v_cmp->'pendapatan'));
      elsif v_type = 'properti' then
        v_sum := v_sum || jsonb_build_object(v_i, jsonb_build_object('kind', 'properti',
          'uang_masuk', (select coalesce(sum(amount), 0) from payments where kos_id = p_kos and status = 'terverifikasi' and paid_at between v_from and v_to),
          'n', (select count(*) from payments where kos_id = p_kos and status = 'terverifikasi' and paid_at between v_from and v_to),
          'cmp_uang_masuk', case when p_cmp_from is not null then (select coalesce(sum(amount), 0) from payments where kos_id = p_kos and status = 'terverifikasi' and paid_at between p_cmp_from and p_cmp_to) end));
      else
        v_i := 'laba';  -- bisnis lain: ringkasan pendapatan = laba rugi jurnal
      end if;
    end if;
    if v_i = 'laba' then
      if not v_fin then v_locked := v_locked || v_i; continue; end if;
      if not v_synced then perform acct_sync_internal(p_kos); v_synced := true; end if;
      v_rr := biz_figures_total(p_kos, v_from, v_to, null);
      v_cmp := case when p_cmp_from is not null then biz_figures_total(p_kos, p_cmp_from, p_cmp_to, null) end;
      v_sum := v_sum || jsonb_build_object('laba', jsonb_build_object('pendapatan', v_rr->'pendapatan', 'hpp', v_rr->'hpp', 'biaya', v_rr->'biaya',
        'laba', v_rr->'laba', 'transaksi', v_rr->'transaksi', 'cmp_laba', v_cmp->'laba', 'cmp_pendapatan', v_cmp->'pendapatan'));
    elsif v_i in ('stok_habis', 'stok_menipis') then
      if not (v_stock or v_fin) then v_locked := v_locked || v_i; continue; end if;
      v_sum := v_sum || jsonb_build_object(v_i, (
        select jsonb_build_object(
          'habis', count(*) filter (where p.stock <= 0),
          'menipis', count(*) filter (where p.stock > 0 and p.min_stock > 0 and p.stock <= p.min_stock),
          'tanpa_min', count(*) filter (where coalesce(p.min_stock, 0) = 0),
          'items', coalesce((select jsonb_agg(x order by (x->>'stock')::numeric, x->>'title') from (
              select jsonb_build_object('type', 'product', 'id', q.id, 'title', q.name, 'stock', q.stock, 'unit', q.base_unit, 'sku', q.sku, 'min', q.min_stock,
                'category', (select c.name from product_categories c where c.id = q.category_id)) x
              from products q where q.kos_id = p_kos and q.active and not coalesce(q.is_kit, false) and q.stock is not null
                and case when v_i = 'stok_habis' then q.stock <= 0 else q.stock > 0 and q.min_stock > 0 and q.stock <= q.min_stock end
              order by q.stock, q.name limit 8) z), '[]'))
        from products p where p.kos_id = p_kos and p.active and not coalesce(p.is_kit, false) and p.stock is not null));
    elsif v_i = 'terlaris' then
      if not v_fin then v_locked := v_locked || v_i; continue; end if;
      if v_type = 'retail' then
        v_rr := retail_report(p_kos, v_from, v_to);
        v_sum := v_sum || jsonb_build_object(v_i, jsonb_build_object('kind', 'retail', 'items', coalesce((
          select jsonb_agg(jsonb_build_object('id', e->>'product_id', 'title', e->>'name', 'qty', (e->>'qty')::numeric, 'omzet', (e->>'omzet')::numeric,
              'unit', (select base_unit from products where id = (e->>'product_id')::uuid)) order by (e->>'qty')::numeric desc)
          from (select e from jsonb_array_elements(v_rr->'produk') e where (e->>'qty')::numeric > 0 order by (e->>'qty')::numeric desc limit 5) t(e)), '[]')));
      elsif v_type = 'jasa' then
        v_rr := svc_report(p_kos, v_from, v_to);
        v_sum := v_sum || jsonb_build_object(v_i, jsonb_build_object('kind', 'jasa', 'items', coalesce((select jsonb_agg(e) from (select e from jsonb_array_elements(v_rr->'layanan') e limit 5) t(e)), '[]')));
      end if;
    elsif v_i = 'kasbon' then
      if not v_fin then v_locked := v_locked || v_i; continue; end if;
      if v_type = 'retail' then
        v_sum := v_sum || jsonb_build_object(v_i, (select jsonb_build_object('kind', 'retail', 'total', coalesce(sum(r.open_amount), 0), 'pelanggan', count(distinct r.contact_id),
            'jatuh_tempo', count(distinct r.contact_id) filter (where r.due_date < v_today), 'lewat', coalesce(sum(r.open_amount) filter (where r.due_date < v_today), 0),
            'items', coalesce((select jsonb_agg(x order by (x->>'amount')::numeric desc) from (
                select jsonb_build_object('type', 'customer', 'id', r2.contact_id, 'title', c.name, 'amount', sum(r2.open_amount), 'lewat', bool_or(r2.due_date < v_today), 'due', min(r2.due_date)) x
                from receivable_open_core(p_kos, null) r2 join contacts c on c.id = r2.contact_id group by r2.contact_id, c.name order by sum(r2.open_amount) desc limit 5) z), '[]'))
          from receivable_open_core(p_kos, null) r));
      elsif v_type = 'jasa' then
        v_sum := v_sum || jsonb_build_object(v_i, jsonb_build_object('kind', 'jasa', 'total', (svc_report(p_kos, v_today, v_today))->'piutang'));
      elsif v_type = 'properti' then
        v_i := 'tagihan';
      end if;
    elsif v_i = 'utang' then
      if not v_fin then v_locked := v_locked || v_i; continue; end if;
      v_sum := v_sum || jsonb_build_object(v_i, (select jsonb_build_object('total', coalesce(sum(u.open_amount), 0), 'supplier', count(distinct u.contact_id),
          'jatuh_tempo', count(distinct u.contact_id) filter (where u.due_date < v_today), 'lewat', coalesce(sum(u.open_amount) filter (where u.due_date < v_today), 0),
          'items', coalesce((select jsonb_agg(x order by (x->>'amount')::numeric desc) from (
              select jsonb_build_object('type', 'supplier', 'id', u2.contact_id, 'title', c.name, 'amount', sum(u2.open_amount), 'lewat', bool_or(u2.due_date < v_today), 'due', min(u2.due_date)) x
              from payable_open(p_kos, null) u2 join contacts c on c.id = u2.contact_id group by u2.contact_id, c.name order by sum(u2.open_amount) desc limit 5) z), '[]'))
        from payable_open(p_kos, null) u));
    elsif v_i = 'pengeluaran' then
      if not v_fin then v_locked := v_locked || v_i; continue; end if;
      v_sum := v_sum || jsonb_build_object(v_i, jsonb_build_object(
        'total', (select coalesce(sum(amount), 0) from expenses where kos_id = p_kos and kind = 'operasional' and date between v_from and v_to),
        'modal', (select coalesce(sum(amount), 0) from expenses where kos_id = p_kos and kind <> 'operasional' and date between v_from and v_to),
        'n', (select count(*) from expenses where kos_id = p_kos and date between v_from and v_to),
        'cmp_total', case when p_cmp_from is not null then (select coalesce(sum(amount), 0) from expenses where kos_id = p_kos and kind = 'operasional' and date between p_cmp_from and p_cmp_to) end,
        'items', coalesce((select jsonb_agg(x order by (x->>'amount')::numeric desc) from (
          select jsonb_build_object('title', coalesce(c.name, 'Tanpa kategori'), 'amount', sum(e.amount)) x from expenses e left join expense_categories c on c.id = e.category_id
          where e.kos_id = p_kos and e.kind = 'operasional' and e.date between v_from and v_to group by c.name order by sum(e.amount) desc limit 5) z), '[]')));
    elsif v_i = 'kamar_kosong' then
      if not v_rent or v_type <> 'properti' then v_locked := v_locked || v_i; continue; end if;
      v_sum := v_sum || jsonb_build_object(v_i, (select jsonb_build_object('tersedia', count(*) filter (where status = 'tersedia'), 'terisi', count(*) filter (where status = 'terisi'),
          'perbaikan', count(*) filter (where status = 'perbaikan'), 'total', count(*) filter (where status <> 'tidak_disewakan'),
          'items', coalesce((select jsonb_agg(jsonb_build_object('type', 'room', 'id', r.id, 'title', coalesce(nullif(r.name, ''), r.code), 'code', r.code, 'rent', r.rent, 'status', r.status) order by r.code)
            from (select * from rooms where kos_id = p_kos and status = 'tersedia' order by code limit 8) r), '[]'))
        from rooms where kos_id = p_kos));
    elsif v_i = 'pesanan' then
      if not (v_sell or v_ops or v_fin) or v_type <> 'jasa' then v_locked := v_locked || v_i; continue; end if;
      v_sum := v_sum || jsonb_build_object(v_i, (select jsonb_build_object(
          'aktif', count(*), 'permintaan', count(*) filter (where status = 'permintaan'), 'diterima', count(*) filter (where status = 'diterima'),
          'proses', count(*) filter (where status = 'proses'), 'siap', count(*) filter (where status = 'siap'),
          'terlambat', count(*) filter (where due_at < now() and status in ('diterima', 'proses')),
          'items', coalesce((select jsonb_agg(jsonb_build_object('type', 'svc_order', 'id', o.id, 'title', o.number, 'contact', o.customer_name, 'status', o.status, 'due', o.due_at,
              'late', o.due_at < now() and o.status in ('diterima', 'proses')) order by o.due_at nulls last)
            from (select * from svc_orders where kos_id = p_kos and status in ('permintaan', 'diterima', 'proses', 'siap') order by due_at nulls last limit 6) o), '[]'))
        from svc_orders where kos_id = p_kos and status in ('permintaan', 'diterima', 'proses', 'siap')));
    elsif v_i = 'proyek' then
      if not exists (select 1 from prj_projects where kos_id = p_kos limit 1) then continue; end if;
      v_sum := v_sum || jsonb_build_object(v_i, (select jsonb_build_object('aktif', count(*) filter (where p.status = 'berjalan'), 'penawaran', count(*) filter (where p.status = 'penawaran'),
          'items', coalesce((select jsonb_agg(jsonb_build_object('type', 'project', 'id', q.id, 'title', q.name, 'number', q.number, 'status', q.status, 'date', q.start_date) order by q.start_date nulls last)
            from (select * from prj_projects q where q.kos_id = p_kos and q.status in ('penawaran', 'berjalan') and prj_access(q.id) is not null order by q.start_date nulls last limit 6) q), '[]'))
        from prj_projects p where p.kos_id = p_kos and p.status in ('penawaran', 'berjalan') and prj_access(p.id) is not null));
    end if;
    if v_i = 'tagihan' and not (v_sum ? 'tagihan') then
      if not v_rent or v_type <> 'properti' then v_locked := v_locked || v_i; continue; end if;
      v_sum := v_sum || jsonb_build_object('tagihan', (select jsonb_build_object('total', coalesce(sum(i.outstanding), 0), 'n', count(*),
          'penghuni', count(distinct i.occupant_id), 'lewat', coalesce(sum(i.outstanding) filter (where i.overdue), 0), 'n_lewat', count(*) filter (where i.overdue),
          'menunggu', (select count(*) from payments where kos_id = p_kos and status = 'menunggu'),
          'items', coalesce((select jsonb_agg(x order by (x->>'overdue')::boolean desc, x->>'due') from (
              select jsonb_build_object('type', 'occupant', 'id', o.id, 'title', o.name, 'invoice', i2.id, 'room', r.code, 'amount', i2.outstanding, 'due', i2.due_date, 'overdue', i2.overdue) x
              from invoice_summary i2 left join occupants o on o.id = i2.occupant_id left join rooms r on r.id = i2.room_id
              where i2.kos_id = p_kos and i2.status <> 'batal' and i2.outstanding > 0 order by i2.overdue desc, i2.due_date limit 6) z), '[]'))
        from invoice_summary i where i.kos_id = p_kos and i.status <> 'batal' and i.outstanding > 0));
    end if;
  end loop;

  return jsonb_build_object('q', v_q, 'from', v_from, 'to', v_to, 'cmp_from', p_cmp_from, 'cmp_to', p_cmp_to, 'type', v_type,
    'entities', v_ent, 'summaries', v_sum, 'locked', to_jsonb(v_locked));
end $$;

revoke execute on function public.biz_search(uuid, text, text[], date, date, date, date, int) from public, anon;
grant execute on function public.biz_search(uuid, text, text[], date, date, date, date, int) to authenticated;
