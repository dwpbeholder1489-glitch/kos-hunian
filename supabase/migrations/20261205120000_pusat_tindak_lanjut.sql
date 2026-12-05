-- Pusat Tindak Lanjut (permintaan pemilik 5 Des 2026, gambar acuan).
-- Mendeteksi kondisi bisnis yang butuh TINDAKAN (bukan sekadar notifikasi): setiap temuan punya prioritas, alasan,
-- daftar data terdampak, tindakan langsung, dan status penyelesaian (baru/proses/ditunda/selesai) + riwayat.
--
-- Prinsip:
-- • Deteksi = aturan tertulis di followup_scan (SATU sumber), hanya dari data yang sudah dicatat. Tidak ada angka tiruan.
-- • Temuan dihitung per bisnis; daftar yang dilihat pengguna DISARING per area (stok/keuangan/sewa/penjualan/proses).
-- • Status: temuan baru = 'baru'; pengguna boleh 'proses'/'ditunda' (sampai tanggal)/'selesai' (sudah ditangani).
--   Selesai otomatis bila kondisi tidak terdeteksi lagi. Ditandai selesai tetapi muncul data BARU → dibuka lagi.
--   Stok menipis yang semua barangnya sudah dipesan (Belanja status dipesan) → 'proses' otomatis.
-- • Tabel tanpa policy + revoke + zz_kos_open_guard; hanya lewat RPC. Penulisan status dari RPC baca dibungkus
--   exception (bisnis tutup/draf tidak menulis apa pun, tidak pernah menggagalkan tampilan).

create table public.followup_states (
  kos_id uuid not null references public.kos(id) on delete cascade,
  code text not null,
  status text not null default 'baru' check (status in ('baru', 'proses', 'ditunda', 'selesai')),
  proses_by text check (proses_by in ('auto', 'user')),
  snooze_until date,
  note text check (note is null or char_length(note) <= 300),
  priority text check (priority in ('tinggi', 'sedang', 'rendah')),
  count int not null default 0,
  keys text[] not null default '{}',
  first_seen timestamptz not null default now(),
  last_seen timestamptz not null default now(),
  resolved_at timestamptz,
  updated_by uuid,
  updated_at timestamptz not null default now(),
  primary key (kos_id, code)
);

create table public.followup_log (
  id bigserial primary key,
  kos_id uuid not null references public.kos(id) on delete cascade,
  code text not null,
  at timestamptz not null default now(),
  event text not null check (event in ('muncul', 'muncul_lagi', 'proses', 'proses_otomatis', 'ditunda', 'tunda_habis', 'dibuka', 'selesai', 'selesai_otomatis', 'aksi')),
  status text,
  note text check (note is null or char_length(note) <= 300),
  count int,
  ref jsonb,
  actor uuid
);
create index followup_log_kos_at on public.followup_log(kos_id, at desc);

alter table public.followup_states enable row level security;
alter table public.followup_log enable row level security;
revoke all on public.followup_states, public.followup_log from anon, authenticated;
revoke all on sequence public.followup_log_id_seq from anon, authenticated;
create trigger zz_kos_open_guard before insert or update or delete on public.followup_states for each row execute function public.kos_open_guard();
create trigger zz_kos_open_guard before insert or update or delete on public.followup_log for each row execute function public.kos_open_guard();

-- Area izin tiap temuan (null = kode tidak dikenal). Sama dengan area halaman tujuan.
create function public.followup_area(p_code text)
returns text language sql immutable as $$
  select case p_code
    when 'stok_minus' then 'stock' when 'stok_menipis' then 'stock' when 'pembelian_terlambat' then 'stock'
    when 'harga_bawah_modal' then 'stock' when 'tanpa_barcode' then 'stock'
    when 'piutang_jatuh_tempo' then 'finance' when 'utang_jatuh_tempo' then 'finance'
    when 'offline_cek' then 'finance' when 'rekonsiliasi_bank' then 'finance'
    when 'pesanan_portal' then 'sell,finance'
    when 'pesanan_masuk' then 'sell' when 'pesanan_terlambat' then 'sell,ops'
    when 'bayar_menunggu' then 'rent' when 'tagihan_telat' then 'rent' when 'keluhan_terbuka' then 'rent' when 'sewa_berakhir' then 'rent'
    when 'tugas_terlambat' then 'ops,settings'
  end $$;

-- Satu temuan → '[]' bila tidak ada data
create function public.followup_item(p_code text, p_pri text, p_n bigint, p_items jsonb, p_keys text[], p_sum jsonb, p_auto text default null)
returns jsonb language sql immutable as $$
  select case when coalesce(p_n, 0) = 0 then '[]'::jsonb else jsonb_build_array(jsonb_build_object(
    'code', p_code, 'area', followup_area(p_code), 'priority', coalesce(p_pri, 'sedang'), 'count', p_n,
    'items', coalesce(p_items, '[]'::jsonb), 'keys', to_jsonb(coalesce(p_keys[1:2000], '{}'::text[])),
    'summary', coalesce(p_sum, '{}'::jsonb), 'auto', p_auto)) end $$;

-- DETEKSI (tanpa cek anggota; hanya dipanggil fungsi lain). Item dibatasi 100 per temuan, `count` = jumlah sebenarnya.
create function public.followup_scan(p_kos uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_t date := (now() at time zone 'Asia/Jakarta')::date;
  k kos; v_out jsonb := '[]'::jsonb;
  v_n bigint; v_items jsonb; v_keys text[]; v_pri text; v_sum jsonb; v_auto text; v_acc uuid;
begin
  select * into k from kos where id = p_kos;
  if k.id is null or k.closed_at is not null or coalesce(k.setup_status, 'active') <> 'active' then return v_out; end if;

  -- ===== Persediaan (toko; jasa bila modul bahan aktif) =====
  if k.business_type = 'retail' or (k.business_type = 'jasa' and module_on(p_kos, 'j_bahan')) then
    -- Stok menipis / habis: stok ≤ stok minimum (barang yang punya stok minimum)
    with oo as (
      select l.product_id, sum(greatest(l.qty - l.qty_received, 0) * l.unit_qty) q
      from purchase_lines l join purchases b on b.id = l.purchase_id
      where b.kos_id = p_kos and b.status in ('dipesan', 'sebagian') group by 1
    ), us as (
      select m.product_id, -sum(m.delta) filter (where m.kind in ('jual', 'pakai', 'retur_jual')) q
      from stock_moves m where m.kos_id = p_kos and m.created_at >= now() - interval '30 days' group by 1
    ), x as (
      select p.id, p.name, p.stock, p.min_stock, p.base_unit, coalesce(oo.q, 0) on_order, round(greatest(coalesce(us.q, 0), 0) / 30.0, 2) per_day,
        row_number() over (order by (p.stock <= 0) desc, p.stock / nullif(p.min_stock, 0), p.name) rn
      from products p left join oo on oo.product_id = p.id left join us on us.product_id = p.id
      where p.kos_id = p_kos and p.active and not p.is_kit and p.min_stock > 0 and p.stock <= p.min_stock
    )
    select count(*),
      jsonb_agg(jsonb_build_object('id', id, 'name', name, 'stock', stock, 'min', min_stock, 'unit', base_unit, 'on_order', on_order,
        'per_day', per_day, 'days_left', case when per_day > 0 then floor(greatest(stock, 0) / per_day) end) order by rn) filter (where rn <= 100),
      array_agg(id::text order by rn),
      case when bool_or(stock <= 0) or bool_or(per_day > 0 and stock / per_day <= 3) then 'tinggi' else 'sedang' end,
      jsonb_build_object('habis', count(*) filter (where stock <= 0), 'dipesan', count(*) filter (where stock + on_order > min_stock),
        'per_day', coalesce(round(avg(per_day) filter (where per_day > 0), 1), 0),
        'days_min', min(floor(greatest(stock, 0) / per_day)) filter (where per_day > 0), 'days_max', max(floor(greatest(stock, 0) / per_day)) filter (where per_day > 0),
        'min_lo', min(min_stock), 'min_hi', max(min_stock)),
      case when count(*) > 0 and bool_and(stock + on_order > min_stock) then 'proses' end
    into v_n, v_items, v_keys, v_pri, v_sum, v_auto from x;
    v_out := v_out || followup_item('stok_menipis', v_pri, v_n, v_items, v_keys, v_sum, v_auto);

    -- Pembelian lewat perkiraan datang
    with x as (
      select b.id, b.number, c.name supplier, b.expected_date, v_t - b.expected_date late, row_number() over (order by b.expected_date, b.number) rn
      from purchases b left join contacts c on c.id = b.contact_id
      where b.kos_id = p_kos and b.status in ('dipesan', 'sebagian') and b.expected_date is not null and b.expected_date < v_t
    )
    select count(*), jsonb_agg(jsonb_build_object('id', id, 'number', number, 'supplier', supplier, 'expected', expected_date, 'late', late) order by rn) filter (where rn <= 100),
      array_agg(id::text order by rn), case when max(late) > 7 then 'tinggi' else 'sedang' end, jsonb_build_object('late_max', max(late))
    into v_n, v_items, v_keys, v_pri, v_sum from x;
    v_out := v_out || followup_item('pembelian_terlambat', v_pri, v_n, v_items, v_keys, v_sum);
  end if;

  if k.business_type = 'retail' then
    -- Stok minus per lokasi (sama dengan retail_negative_stock)
    with x as (
      select p.id, p.name, b.id branch_id, b.name branch, l.qty, p.base_unit, row_number() over (order by l.qty, p.name) rn
      from stock_levels l join products p on p.id = l.product_id and p.kos_id = l.kos_id join branches b on b.id = l.branch_id and b.kos_id = l.kos_id
      where l.kos_id = p_kos and l.qty < 0 and not p.is_kit
    )
    select count(*), jsonb_agg(jsonb_build_object('id', id, 'name', name, 'branch', branch, 'qty', qty, 'unit', base_unit) order by rn) filter (where rn <= 100),
      array_agg(id::text || ':' || branch_id::text order by rn)
    into v_n, v_items, v_keys from x;
    v_out := v_out || followup_item('stok_minus', 'tinggi', v_n, v_items, v_keys, null);

    -- Harga jual di bawah modal (per satuan jual; modal = harga modal × isi satuan)
    with x as (
      select p.id, p.name, u.name unit, t.tier, t.price, round(p.cost * u.qty, 2) modal,
        row_number() over (order by (round(p.cost * u.qty, 2) - t.price) / nullif(p.cost * u.qty, 0) desc, p.name) rn
      from products p join product_units u on u.product_id = p.id
      cross join lateral (values ('eceran', u.price_retail), ('grosir', u.price_wholesale)) t(tier, price)
      where p.kos_id = p_kos and p.active and not p.is_kit and p.cost > 0 and t.price > 0 and t.price < round(p.cost * u.qty, 2)
    )
    select count(distinct id), jsonb_agg(jsonb_build_object('id', id, 'name', name, 'unit', unit, 'tier', tier, 'price', price, 'modal', modal) order by rn) filter (where rn <= 100),
      array_agg(id::text || ':' || unit || ':' || tier order by rn),
      case when max((modal - price) / modal) >= 0.2 then 'tinggi' else 'sedang' end,
      jsonb_build_object('baris', count(*), 'rugi_max', max(modal - price))
    into v_n, v_items, v_keys, v_pri, v_sum from x;
    v_out := v_out || followup_item('harga_bawah_modal', v_pri, v_n, v_items, v_keys, v_sum);

    -- Barang tanpa barcode (utama maupun tambahan) — satuan dasar dipakai untuk mendaftarkan
    with x as (
      select p.id, p.name, p.sku, coalesce((select u.name from product_units u where u.product_id = p.id order by (u.qty = 1) desc, u.sort, u.qty limit 1), p.base_unit) unit,
        row_number() over (order by p.name) rn
      from products p
      where p.kos_id = p_kos and p.active and not p.is_kit
        and not exists (select 1 from product_units u where u.product_id = p.id and nullif(trim(coalesce(u.barcode, '')), '') is not null)
        and not exists (select 1 from product_barcodes pb where pb.product_id = p.id)
    )
    select count(*), jsonb_agg(jsonb_build_object('id', id, 'name', name, 'sku', sku, 'unit', unit) order by rn) filter (where rn <= 100),
      array_agg(id::text order by rn)
    into v_n, v_items, v_keys from x;
    v_out := v_out || followup_item('tanpa_barcode', 'rendah', v_n, v_items, v_keys, null);

    -- Piutang (kasbon) jatuh tempo ≤ 3 hari lagi atau sudah lewat, per pelanggan (FIFO receivable_open_core)
    with r as (
      select r.contact_id, r.sale_id, r.open_amount, r.due_date from receivable_open_core(p_kos) r
      where r.open_amount > 0.5 and r.due_date is not null and r.due_date <= v_t + 3
    ), x as (
      select c.id, c.name, c.phone, sum(r.open_amount) sisa, min(r.due_date) due, count(*) docs, array_agg(r.sale_id::text) ks,
        row_number() over (order by min(r.due_date), c.name) rn
      from r join contacts c on c.id = r.contact_id group by c.id, c.name, c.phone
    )
    select count(*), jsonb_agg(jsonb_build_object('id', id, 'name', name, 'phone', phone, 'amount', sisa, 'due', due, 'late', v_t - due, 'docs', docs) order by rn) filter (where rn <= 100),
      (select array_agg(e) from x, unnest(x.ks) e),
      case when min(due) < v_t then 'tinggi' else 'sedang' end,
      jsonb_build_object('total', coalesce(sum(sisa), 0), 'lewat', coalesce(sum(sisa) filter (where due < v_t), 0))
    into v_n, v_items, v_keys, v_pri, v_sum from x;
    v_out := v_out || followup_item('piutang_jatuh_tempo', v_pri, v_n, v_items, v_keys, v_sum);

    -- Utang ke supplier jatuh tempo ≤ 3 hari lagi atau lewat (payable_open)
    with r as (
      select r.contact_id, r.doc_id, r.open_amount, r.due_date from payable_open(p_kos) r
      where r.open_amount > 0.5 and r.due_date is not null and r.due_date <= v_t + 3
    ), x as (
      select c.id, c.name, c.phone, sum(r.open_amount) sisa, min(r.due_date) due, count(*) docs, array_agg(r.doc_id::text) ks,
        row_number() over (order by min(r.due_date), c.name) rn
      from r join contacts c on c.id = r.contact_id group by c.id, c.name, c.phone
    )
    select count(*), jsonb_agg(jsonb_build_object('id', id, 'name', name, 'amount', sisa, 'due', due, 'late', v_t - due, 'docs', docs) order by rn) filter (where rn <= 100),
      (select array_agg(e) from x, unnest(x.ks) e),
      case when min(due) < v_t then 'tinggi' else 'sedang' end,
      jsonb_build_object('total', coalesce(sum(sisa), 0), 'lewat', coalesce(sum(sisa) filter (where due < v_t), 0))
    into v_n, v_items, v_keys, v_pri, v_sum from x;
    v_out := v_out || followup_item('utang_jatuh_tempo', v_pri, v_n, v_items, v_keys, v_sum);

    -- Pesanan portal (grosir/toko online) yang belum dikonfirmasi
    if module_on(p_kos, 'u_penawaran') then
      with x as (
        select o.id, o.number, c.name contact, o.total, o.created_at, o.portal_kind, o.portal_guest_hash is not null guest,
          floor(extract(epoch from now() - o.created_at) / 3600) hours, row_number() over (order by o.created_at) rn
        from so_orders o left join contacts c on c.id = o.contact_id
        where o.kos_id = p_kos and o.source = 'portal' and o.status = 'penawaran' and o.closed_at is null
      )
      select count(*), jsonb_agg(jsonb_build_object('id', id, 'number', number, 'contact', contact, 'total', total, 'at', created_at, 'kind', portal_kind, 'guest', guest, 'hours', hours) order by rn) filter (where rn <= 100),
        array_agg(id::text order by rn), case when max(hours) >= 24 then 'tinggi' else 'sedang' end, jsonb_build_object('total', coalesce(sum(total), 0))
      into v_n, v_items, v_keys, v_pri, v_sum from x;
      v_out := v_out || followup_item('pesanan_portal', v_pri, v_n, v_items, v_keys, v_sum);
    end if;

    -- Penjualan offline yang perlu dicek (sama dengan Penjualan › Offline)
    with x as (
      select o.id, o.status, o.used_at, o.total, jsonb_array_length(coalesce(o.issues, '[]'::jsonb)) n, row_number() over (order by o.received_at desc) rn
      from pos_offline o where o.kos_id = p_kos and o.status <> 'tersimpan' and o.reviewed_at is null
    )
    select count(*), jsonb_agg(jsonb_build_object('id', id, 'status', status, 'at', used_at, 'total', total, 'issues', n) order by rn) filter (where rn <= 100),
      array_agg(id::text order by rn), jsonb_build_object('gagal', count(*) filter (where status = 'gagal'))
    into v_n, v_items, v_keys, v_sum from x;
    v_out := v_out || followup_item('offline_cek', 'tinggi', v_n, v_items, v_keys, v_sum);
  end if;

  -- ===== Jasa & kuliner =====
  if k.business_type = 'jasa' then
    with x as (
      select o.id, o.number, coalesce(c.name, o.customer_name) name, o.total, o.created_at, o.table_no,
        floor(extract(epoch from now() - o.created_at) / 60) minutes, row_number() over (order by o.created_at) rn
      from svc_orders o left join contacts c on c.id = o.contact_id
      where o.kos_id = p_kos and o.status = 'permintaan' and o.voided_at is null
    )
    select count(*), jsonb_agg(jsonb_build_object('id', id, 'number', number, 'name', name, 'total', total, 'at', created_at, 'table', table_no, 'minutes', minutes) order by rn) filter (where rn <= 100),
      array_agg(id::text order by rn), case when max(minutes) >= 30 then 'tinggi' else 'sedang' end, null::jsonb
    into v_n, v_items, v_keys, v_pri, v_sum from x;
    v_out := v_out || followup_item('pesanan_masuk', v_pri, v_n, v_items, v_keys, v_sum);

    with x as (
      select o.id, o.number, coalesce(c.name, o.customer_name) name, o.status, o.due_at,
        floor(extract(epoch from now() - o.due_at) / 3600) hours, row_number() over (order by o.due_at) rn
      from svc_orders o left join contacts c on c.id = o.contact_id
      where o.kos_id = p_kos and o.status in ('diterima', 'proses') and o.voided_at is null and o.due_at < now()
    )
    select count(*), jsonb_agg(jsonb_build_object('id', id, 'number', number, 'name', name, 'status', status, 'due', due_at, 'hours', hours) order by rn) filter (where rn <= 100),
      array_agg(id::text order by rn)
    into v_n, v_items, v_keys from x;
    v_out := v_out || followup_item('pesanan_terlambat', 'tinggi', v_n, v_items, v_keys, null);
  end if;

  -- ===== Properti (kos, sewa) =====
  if k.business_type = 'properti' then
    with x as (
      select p.id, o.name, coalesce(r.name, r.code) room, p.amount, p.paid_at, p.created_at, row_number() over (order by p.created_at) rn
      from payments p join invoices i on i.id = p.invoice_id left join occupants o on o.id = i.occupant_id left join rooms r on r.id = i.room_id
      where p.kos_id = p_kos and p.status = 'menunggu'
    )
    select count(*), jsonb_agg(jsonb_build_object('id', id, 'name', name, 'room', room, 'amount', amount, 'paid_at', paid_at, 'at', created_at) order by rn) filter (where rn <= 100),
      array_agg(id::text order by rn), jsonb_build_object('total', coalesce(sum(amount), 0))
    into v_n, v_items, v_keys, v_sum from x;
    v_out := v_out || followup_item('bayar_menunggu', 'tinggi', v_n, v_items, v_keys, v_sum);

    with x as (
      select s.id, o.name, coalesce(r.name, r.code) room, s.outstanding, s.due_date, v_t - s.due_date late, s.occupant_id, row_number() over (order by s.due_date, o.name) rn
      from invoice_summary s left join occupants o on o.id = s.occupant_id left join rooms r on r.id = s.room_id
      where s.kos_id = p_kos and s.overdue
    )
    select count(*), jsonb_agg(jsonb_build_object('id', id, 'name', name, 'room', room, 'amount', outstanding, 'due', due_date, 'late', late, 'occupant', occupant_id) order by rn) filter (where rn <= 100),
      array_agg(id::text order by rn), case when max(late) > 7 then 'tinggi' else 'sedang' end,
      jsonb_build_object('total', coalesce(sum(outstanding), 0))
    into v_n, v_items, v_keys, v_pri, v_sum from x;
    v_out := v_out || followup_item('tagihan_telat', v_pri, v_n, v_items, v_keys, v_sum);

    if module_on(p_kos, 'p_perbaikan') then
      with x as (
        select t.id, t.number, t.title, coalesce(r.name, r.code) room, t.priority, t.status, t.created_at, row_number() over (order by (t.priority = 'tinggi') desc, t.created_at) rn
        from maint_tickets t left join rooms r on r.id = t.room_id
        where t.kos_id = p_kos and t.status in ('baru', 'dikerjakan', 'menunggu')
      )
      select count(*), jsonb_agg(jsonb_build_object('id', id, 'number', number, 'title', title, 'room', room, 'priority', priority, 'status', status, 'at', created_at) order by rn) filter (where rn <= 100),
        array_agg(id::text order by rn),
        case when bool_or(priority = 'tinggi') then 'tinggi' when bool_or(status = 'baru') then 'sedang' else 'rendah' end,
        jsonb_build_object('baru', count(*) filter (where status = 'baru'))
      into v_n, v_items, v_keys, v_pri, v_sum from x;
      v_out := v_out || followup_item('keluhan_terbuka', v_pri, v_n, v_items, v_keys, v_sum);
    end if;

    with x as (
      select l.id, o.name, coalesce(r.name, r.code) room, l.end_date, l.end_date - v_t days, l.occupant_id, row_number() over (order by l.end_date) rn
      from leases l left join occupants o on o.id = l.occupant_id left join rooms r on r.id = l.room_id
      where l.kos_id = p_kos and l.status = 'aktif' and l.end_date between v_t and v_t + 14
    )
    select count(*), jsonb_agg(jsonb_build_object('id', id, 'name', name, 'room', room, 'end', end_date, 'days', days, 'occupant', occupant_id) order by rn) filter (where rn <= 100),
      array_agg(id::text order by rn)
    into v_n, v_items, v_keys from x;
    v_out := v_out || followup_item('sewa_berakhir', 'rendah', v_n, v_items, v_keys, null);
  end if;

  -- ===== Semua jenis bisnis =====
  -- Mutasi bank 3 bulan penuh terakhir yang belum dicocokkan (hanya bila fitur rekonsiliasi & pembukuan aktif). Membaca jurnal yang ada.
  if plan_has(p_kos, 'rekonsiliasi') and module_on(p_kos, 'u_akuntansi') then
    v_acc := bank_account_id(p_kos);
    if v_acc is not null then
      with x as (
        select date_trunc('month', e.entry_date)::date m, count(*) n, sum(l.debit) masuk, sum(l.credit) keluar
        from acct_lines l join acct_entries e on e.id = l.entry_id left join bank_recon_marks bm on bm.line_id = l.id
        where l.account_id = v_acc and bm.line_id is null
          and e.entry_date >= (date_trunc('month', v_t) - interval '3 months')::date and e.entry_date < date_trunc('month', v_t)::date
          and not exists (select 1 from bank_recons br where br.kos_id = p_kos and br.month = date_trunc('month', e.entry_date)::date and br.status = 'selesai')
        group by 1
      )
      select sum(n), jsonb_agg(jsonb_build_object('month', m, 'lines', n, 'in', masuk, 'out', keluar) order by m desc),
        array_agg(m::text order by m), case when min(m) < (date_trunc('month', v_t) - interval '1 month')::date then 'sedang' else 'rendah' end,
        jsonb_build_object('bulan', count(*))
      into v_n, v_items, v_keys, v_pri, v_sum from x;
      v_out := v_out || followup_item('rekonsiliasi_bank', v_pri, v_n, v_items, v_keys, v_sum);
    end if;
  end if;

  -- Tugas proyek/event lewat tenggat
  if module_on(p_kos, 'u_proyek') then
    with x as (
      select t.id, t.title, t.due_date, v_t - t.due_date late, t.project_id, pr.name project, row_number() over (order by t.due_date, t.title) rn
      from prj_tasks t join prj_projects pr on pr.id = t.project_id
      where t.kos_id = p_kos and t.status in ('todo', 'proses') and t.due_date < v_t and pr.status not in ('selesai', 'batal')
    )
    select count(*), jsonb_agg(jsonb_build_object('id', id, 'title', title, 'due', due_date, 'late', late, 'project_id', project_id, 'project', project) order by rn) filter (where rn <= 100),
      array_agg(id::text order by rn), case when max(late) > 7 then 'tinggi' else 'sedang' end
    into v_n, v_items, v_keys, v_pri from x;
    v_out := v_out || followup_item('tugas_terlambat', v_pri, v_n, v_items, v_keys, null);
  end if;

  return v_out;
end $$;
revoke execute on function public.followup_scan(uuid) from public, anon, authenticated;
revoke execute on function public.followup_item(text, text, bigint, jsonb, text[], jsonb, text) from public, anon, authenticated;

-- Menyelaraskan status dengan hasil deteksi (dipanggil RPC baca; galat ditangkap pemanggil)
create function public.followup_sync(p_kos uuid, p_scan jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_t date := (now() at time zone 'Asia/Jakarta')::date;
  f jsonb; s followup_states; v_code text; v_keys text[]; v_new text; v_by text; v_ins int; v_ev text; v_note text;
begin
  for f in select * from jsonb_array_elements(p_scan) loop
    v_code := f->>'code';
    v_keys := array(select jsonb_array_elements_text(f->'keys'));
    insert into followup_states(kos_id, code, status, proses_by, priority, count, keys)
    values (p_kos, v_code, case when f->>'auto' = 'proses' then 'proses' else 'baru' end, case when f->>'auto' = 'proses' then 'auto' end,
            f->>'priority', (f->>'count')::int, v_keys)
    on conflict (kos_id, code) do nothing;
    get diagnostics v_ins = row_count;
    if v_ins = 1 then
      insert into followup_log(kos_id, code, event, status, count, note)
      values (p_kos, v_code, 'muncul', case when f->>'auto' = 'proses' then 'proses' else 'baru' end, (f->>'count')::int,
              case when f->>'auto' = 'proses' then 'Barang sudah dipesan ke supplier' end);
      continue;
    end if;
    select * into s from followup_states where kos_id = p_kos and code = v_code for update;
    v_new := s.status; v_by := s.proses_by; v_ev := null; v_note := null;
    if s.status = 'selesai' then
      if exists (select 1 from unnest(v_keys) x where not (x = any (s.keys))) then v_new := 'baru'; v_by := null; v_ev := 'muncul_lagi'; v_note := 'Ada data baru yang perlu ditindaklanjuti'; end if;
    elsif s.status = 'ditunda' and s.snooze_until is not null and s.snooze_until <= v_t then
      v_new := 'baru'; v_ev := 'tunda_habis'; v_note := 'Masa tunda berakhir';
    elsif s.status = 'proses' and s.proses_by = 'auto' and f->>'auto' is distinct from 'proses' then
      v_new := 'baru'; v_by := null; v_ev := 'muncul_lagi'; v_note := 'Ada data yang belum ditangani';
    end if;
    if v_new = 'baru' and f->>'auto' = 'proses' then
      v_new := 'proses'; v_by := 'auto'; v_ev := 'proses_otomatis'; v_note := 'Barang sudah dipesan ke supplier';
    end if;
    if v_new is distinct from s.status or s.count is distinct from (f->>'count')::int or s.priority is distinct from f->>'priority'
       or (v_new <> 'selesai' and s.keys is distinct from v_keys) or s.last_seen < now() - interval '1 hour' then
      update followup_states set status = v_new, proses_by = case when v_new = 'proses' then v_by end,
        snooze_until = case when v_new = 'ditunda' then snooze_until end,
        resolved_at = case when v_new = 'selesai' then resolved_at end,
        priority = f->>'priority', count = (f->>'count')::int, last_seen = now(),
        keys = case when v_new = 'selesai' then keys else v_keys end,
        updated_at = case when v_new is distinct from s.status then now() else updated_at end,
        updated_by = case when v_new is distinct from s.status then null else updated_by end
      where kos_id = p_kos and code = v_code;
    end if;
    if v_ev is not null then
      insert into followup_log(kos_id, code, event, status, count, note) values (p_kos, v_code, v_ev, v_new, (f->>'count')::int, v_note);
    end if;
  end loop;

  -- Tidak terdeteksi lagi → selesai otomatis
  for s in select * from followup_states fs where fs.kos_id = p_kos and fs.status <> 'selesai'
             and fs.code not in (select e->>'code' from jsonb_array_elements(p_scan) e) for update loop
    update followup_states set status = 'selesai', proses_by = null, snooze_until = null, resolved_at = now(), count = 0, keys = '{}',
      updated_at = now(), updated_by = null where kos_id = p_kos and code = s.code;
    insert into followup_log(kos_id, code, event, status, count, note) values (p_kos, s.code, 'selesai_otomatis', 'selesai', 0, 'Kondisi tidak terdeteksi lagi');
  end loop;
  -- Temuan yang ditandai selesai lalu datanya habis: kunci dikosongkan agar kemunculan berikutnya dianggap baru
  update followup_states set keys = '{}', count = 0 where kos_id = p_kos and status = 'selesai' and keys <> '{}'
    and code not in (select e->>'code' from jsonb_array_elements(p_scan) e);
end $$;
revoke execute on function public.followup_sync(uuid, jsonb) from public, anon, authenticated;

-- Inti: deteksi + selaraskan + gabungkan status, disaring hak akses pengguna
create function public.followup_core(p_kos uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_scan jsonb; v_err text; v_res jsonb;
begin
  v_scan := followup_scan(p_kos);
  begin
    if exists (select 1 from kos where id = p_kos and closed_at is null and coalesce(setup_status, 'active') = 'active') then
      perform followup_sync(p_kos, v_scan);
    end if;
  exception when others then v_err := sqlerrm;
  end;
  select coalesce(jsonb_agg(f || jsonb_build_object('status', coalesce(s.status, 'baru'), 'proses_by', s.proses_by, 'snooze_until', s.snooze_until,
      'note', s.note, 'first_seen', s.first_seen, 'updated_at', s.updated_at)
      order by case f->>'priority' when 'tinggi' then 0 when 'sedang' then 1 else 2 end, (f->>'count')::int desc), '[]'::jsonb)
  into v_res
  from jsonb_array_elements(v_scan) f left join followup_states s on s.kos_id = p_kos and s.code = f->>'code'
  where member_in(f->>'area', p_kos);
  return jsonb_build_object('items', v_res, 'sync_error', v_err, 'at', now());
end $$;
revoke execute on function public.followup_core(uuid) from public, anon, authenticated;

-- RPC: daftar temuan aktif (tanpa daftar item panjang) + ringkasan
create function public.followup_list(p_kos uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare c jsonb; v_items jsonb;
begin
  if not is_member(p_kos) then raise exception 'Tidak punya akses ke bisnis ini'; end if;
  c := followup_core(p_kos);
  select coalesce(jsonb_agg((f - 'keys') || jsonb_build_object('items', coalesce((select jsonb_agg(i) from (select i from jsonb_array_elements(f->'items') i limit 5) q), '[]'::jsonb))), '[]'::jsonb)
  into v_items from jsonb_array_elements(c->'items') f where f->>'status' <> 'selesai';
  return jsonb_build_object('items', v_items, 'sync_error', c->'sync_error', 'at', c->'at',
    'open', (select count(*) from jsonb_array_elements(v_items) f where f->>'status' in ('baru', 'proses')),
    'selesai_7', (select count(*) from followup_log l where l.kos_id = p_kos and l.event in ('selesai', 'selesai_otomatis') and l.at > now() - interval '7 days'
                    and member_in(followup_area(l.code), p_kos)));
end $$;
revoke execute on function public.followup_list(uuid) from public, anon;
grant execute on function public.followup_list(uuid) to authenticated;

-- RPC: satu temuan lengkap (item ≤100) + riwayat temuan itu
create function public.followup_get(p_kos uuid, p_code text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare c jsonb; f jsonb; s followup_states;
begin
  if followup_area(p_code) is null then raise exception 'Tindak lanjut tidak dikenal'; end if;
  if not member_in(followup_area(p_code), p_kos) then raise exception 'Tidak punya akses ke tindak lanjut ini'; end if;
  c := followup_core(p_kos);
  select x into f from jsonb_array_elements(c->'items') x where x->>'code' = p_code;
  select * into s from followup_states where kos_id = p_kos and code = p_code;
  return jsonb_build_object('item', case when f is null then null else f - 'keys' end,
    'state', case when s.code is null then null else jsonb_build_object('status', s.status, 'snooze_until', s.snooze_until, 'note', s.note,
      'resolved_at', s.resolved_at, 'first_seen', s.first_seen, 'updated_at', s.updated_at) end,
    'log', (select coalesce(jsonb_agg(jsonb_build_object('id', l.id, 'at', l.at, 'event', l.event, 'status', l.status, 'note', l.note, 'count', l.count, 'ref', l.ref,
               'actor', case when l.actor is null then null else coalesce(nullif(u.raw_user_meta_data->>'name', ''), 'Anggota tim') end) order by l.at desc, l.id desc), '[]'::jsonb)
            from (select * from followup_log where kos_id = p_kos and code = p_code order by at desc, id desc limit 30) l left join auth.users u on u.id = l.actor));
end $$;
revoke execute on function public.followup_get(uuid, text) from public, anon;
grant execute on function public.followup_get(uuid, text) to authenticated;

-- RPC: ubah status (proses/ditunda/selesai/baru) atau catat tindakan (p_status null) dengan catatan & rujukan dokumen
create function public.followup_set(p_kos uuid, p_code text, p_status text, p_until date default null, p_note text default null, p_ref jsonb default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_t date := (now() at time zone 'Asia/Jakarta')::date; s followup_states; v_note text := nullif(trim(coalesce(p_note, '')), '');
  v_ref jsonb; v_cur jsonb; v_scan jsonb; v_keys text[] := '{}'; v_count int := 0;
begin
  if followup_area(p_code) is null then raise exception 'Tindak lanjut tidak dikenal'; end if;
  if not member_in(followup_area(p_code), p_kos) then raise exception 'Tidak punya akses ke tindak lanjut ini'; end if;
  if p_status is not null and p_status not in ('baru', 'proses', 'ditunda', 'selesai') then raise exception 'Status tidak dikenal'; end if;
  if char_length(coalesce(v_note, '')) > 300 then raise exception 'Catatan maksimal 300 huruf'; end if;
  if p_status = 'ditunda' then
    if p_until is null or p_until <= v_t then raise exception 'Pilih tanggal tunda setelah hari ini'; end if;
    if p_until > v_t + 90 then raise exception 'Tunda paling lama 90 hari'; end if;
  end if;
  if p_status is null and v_note is null then raise exception 'Isi catatan tindakan'; end if;
  -- rujukan hanya dokumen sederhana {type, id, number}
  if p_ref is not null then
    if jsonb_typeof(p_ref) <> 'object' or p_ref->>'type' not in ('purchase', 'barcode', 'product') then raise exception 'Rujukan tidak dikenal'; end if;
    v_ref := jsonb_build_object('type', p_ref->>'type', 'id', left(p_ref->>'id', 64), 'number', left(p_ref->>'number', 60), 'name', left(p_ref->>'name', 120));
  end if;
  -- sinkron dulu (sama dengan followup_core) agar kejadian "muncul" tercatat walau daftar belum pernah dibuka
  v_scan := followup_scan(p_kos);
  if exists (select 1 from kos where id = p_kos and closed_at is null and coalesce(setup_status, 'active') = 'active') then
    perform followup_sync(p_kos, v_scan);
  end if;
  select x into v_cur from jsonb_array_elements(v_scan) x where x->>'code' = p_code;
  if v_cur is not null then v_keys := array(select jsonb_array_elements_text(v_cur->'keys')); v_count := (v_cur->>'count')::int; end if;

  insert into followup_states(kos_id, code, status, priority, count, keys) values (p_kos, p_code, 'baru', v_cur->>'priority', v_count, v_keys)
  on conflict (kos_id, code) do nothing;
  select * into s from followup_states where kos_id = p_kos and code = p_code for update;
  if p_status is not null then
    if p_status = 'selesai' and v_cur is null and s.status = 'selesai' then return jsonb_build_object('status', 'selesai'); end if;
    update followup_states set status = p_status, proses_by = case when p_status = 'proses' then 'user' end,
      snooze_until = case when p_status = 'ditunda' then p_until end, note = coalesce(v_note, note),
      resolved_at = case when p_status = 'selesai' then now() end,
      keys = v_keys, count = v_count, updated_at = now(), updated_by = auth.uid()
    where kos_id = p_kos and code = p_code;
  end if;
  insert into followup_log(kos_id, code, event, status, note, count, ref, actor)
  values (p_kos, p_code, case when p_status is null then 'aksi' when p_status = 'baru' then 'dibuka' else p_status end,
          coalesce(p_status, s.status), coalesce(v_note, case when p_status = 'ditunda' then 'Ditunda sampai ' || to_char(p_until, 'DD-MM-YYYY') end),
          v_count, v_ref, auth.uid());
  return jsonb_build_object('status', coalesce(p_status, s.status));
end $$;
revoke execute on function public.followup_set(uuid, text, text, date, text, jsonb) from public, anon;
grant execute on function public.followup_set(uuid, text, text, date, text, jsonb) to authenticated;

-- RPC: riwayat (≤ 100 kejadian terbaru yang boleh dilihat) + dampak 7/30 hari
create function public.followup_history(p_kos uuid, p_status text default null)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not is_member(p_kos) then raise exception 'Tidak punya akses ke bisnis ini'; end if;
  if p_status is not null and p_status not in ('baru', 'proses', 'ditunda', 'selesai') then raise exception 'Status tidak dikenal'; end if;
  return jsonb_build_object(
    'log', (select coalesce(jsonb_agg(jsonb_build_object('id', l.id, 'code', l.code, 'at', l.at, 'event', l.event, 'status', l.status, 'note', l.note,
               'count', l.count, 'ref', l.ref, 'actor', case when l.actor is null then null else coalesce(nullif(u.raw_user_meta_data->>'name', ''), 'Anggota tim') end)
               order by l.at desc, l.id desc), '[]'::jsonb)
            from (select * from followup_log x where x.kos_id = p_kos and member_in(followup_area(x.code), p_kos)
                    and (p_status is null or x.status = p_status) order by x.at desc, x.id desc limit 100) l
            left join auth.users u on u.id = l.actor),
    'selesai_7', (select count(*) from followup_log l where l.kos_id = p_kos and l.event in ('selesai', 'selesai_otomatis') and l.at > now() - interval '7 days' and member_in(followup_area(l.code), p_kos)),
    'selesai_30', (select count(*) from followup_log l where l.kos_id = p_kos and l.event in ('selesai', 'selesai_otomatis') and l.at > now() - interval '30 days' and member_in(followup_area(l.code), p_kos)),
    'muncul_30', (select count(*) from followup_log l where l.kos_id = p_kos and l.event in ('muncul', 'muncul_lagi') and l.at > now() - interval '30 days' and member_in(followup_area(l.code), p_kos)));
end $$;
revoke execute on function public.followup_history(uuid, text) from public, anon;
grant execute on function public.followup_history(uuid, text) to authenticated;
