-- Asisten Bisnis tahap 2 (operasional): produk & stok, pembelian dari nota, penjualan, kasbon/utang,
-- setoran modal, kas <-> bank, pembayaran tagihan peserta (bisnis pendidikan).
-- Prinsip tetap sama dengan tahap 1: asisten TIDAK pernah menulis transaksi. Pratinjau = draf; pemilik menekan Simpan.
-- Pratinjau jenis baru menjalankan fungsi bisnis RESMI di dalam savepoint yang langsung dibatalkan ("uji coba"),
-- sehingga validasi, total, harga, dan jurnal yang ditampilkan sama persis dengan saat pemilik menyimpan.
-- Tahap 1 tidak diubah perilakunya: fungsi lama dipindah ke prasara_private (*_v1) dan dibungkus.

-- 1. Draf: jenis baru + isi terstruktur.
alter table prasara_private.assistant_drafts drop constraint assistant_drafts_kind_check;
alter table prasara_private.assistant_drafts add constraint assistant_drafts_kind_check check (kind in (
  'biaya', 'prive', 'pendapatan_lain', 'setoran_modal', 'setor_bank', 'tarik_bank',
  'bayar_kontak', 'pembelian', 'stok', 'produk', 'penjualan', 'bayar_peserta'));
alter table prasara_private.assistant_drafts
  alter column amount drop not null,
  alter column account drop not null,
  add column payload jsonb not null default '{}'::jsonb,
  add column title text;
alter table prasara_private.assistant_drafts add constraint assistant_drafts_simple_fields check (
  kind not in ('biaya', 'prive', 'pendapatan_lain', 'setoran_modal', 'setor_bank', 'tarik_bank')
  or (amount is not null and account is not null));

create function prasara_private.assistant_simple(p_kind text)
returns boolean language sql immutable set search_path = pg_catalog
as $$ select p_kind in ('biaya', 'prive', 'pendapatan_lain', 'setoran_modal', 'setor_bank', 'tarik_bank') $$;
revoke all on function prasara_private.assistant_simple(text) from public, anon, authenticated;

create or replace function prasara_private.assistant_account_name(p_kos uuid, p_key text)
returns text language sql stable security definer set search_path = pg_catalog, public
as $$
  select coalesce((select name from public.acct_accounts where kos_id = p_kos and sys_key = p_key),
    case p_key when 'kas' then 'Kas' when 'bank' then 'Bank' when 'prive' then 'Prive (diambil pemilik)'
      when 'pendapatan_lain' then 'Pendapatan lain' when 'beban_operasional' then 'Beban operasional'
      when 'aset_tetap' then 'Aset tetap & investasi' when 'beban_lain' then 'Beban non-operasional'
      when 'modal' then 'Modal pemilik' else p_key end);
$$;

-- 2. Pemeriksaan transaksi kas sederhana: + setoran modal, setor kas ke bank, tarik bank ke kas.
create or replace function prasara_private.assistant_tx_check(
  p_kos uuid, p_kind text, p_date date, p_amount numeric, p_account text, p_category uuid, p_description text,
  p_except uuid default null
) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public
as $$
declare
  v_today date := (now() at time zone 'Asia/Jakarta')::date;
  problems jsonb := '[]';
  warnings jsonb := '[]';
  c public.expense_categories;
  v_debit text; v_credit text;
  v_dup jsonb;
  v_effect text;
  v_move boolean := p_kind in ('setor_bank', 'tarik_bank');
begin
  if not coalesce(prasara_private.assistant_simple(p_kind), false) then
    problems := problems || jsonb_build_object('field', 'jenis',
      'message', 'Jenis harus biaya, prive, pendapatan_lain, setoran_modal, setor_bank, atau tarik_bank.');
  end if;
  -- Transfer kas <-> bank dicatat seperti form Kas: akun selalu 'kas', arah dari jenisnya.
  if v_move then p_account := 'kas'; end if;
  if p_amount is null or p_amount < 1 or p_amount > 999999999999 or p_amount <> trunc(p_amount) then
    problems := problems || jsonb_build_object('field', 'jumlah', 'message', 'Jumlah harus rupiah bulat lebih dari 0.');
  end if;
  if p_date is null then
    problems := problems || jsonb_build_object('field', 'tanggal', 'message', 'Tanggal wajib diisi (YYYY-MM-DD).');
  elsif p_date > v_today then
    problems := problems || jsonb_build_object('field', 'tanggal', 'message', 'Tanggal tidak boleh setelah hari ini (WIB).');
  elsif public.acct_period_closed(p_kos, p_date) then
    problems := problems || jsonb_build_object('field', 'tanggal', 'message', 'Periode pembukuan bulan itu sudah ditutup.');
  elsif p_date < v_today - 31 then
    warnings := warnings || jsonb_build_object('code', 'tanggal_lama', 'message', 'Tanggal lebih dari 31 hari yang lalu. Pastikan memang transaksi lama.');
  end if;
  if p_account is null or p_account not in ('kas', 'bank') then
    problems := problems || jsonb_build_object('field', 'akun', 'message', 'Akun harus kas atau bank. Tanyakan pemilik bila belum jelas.');
  end if;
  if length(p_description) > 200 then
    problems := problems || jsonb_build_object('field', 'keterangan', 'message', 'Keterangan maksimal 200 huruf.');
  end if;
  if p_kind = 'biaya' then
    if p_category is null then
      problems := problems || jsonb_build_object('field', 'kategori', 'message', 'Pilih kategori biaya dari daftar bisnis ini.');
    else
      select * into c from public.expense_categories where id = p_category and kos_id = p_kos;
      if c.id is null then
        problems := problems || jsonb_build_object('field', 'kategori', 'message', 'Kategori biaya tidak ditemukan di bisnis ini.');
      end if;
    end if;
  elsif p_category is not null then
    problems := problems || jsonb_build_object('field', 'kategori', 'message', 'Kategori hanya untuk jenis biaya.');
  end if;

  -- Kemungkinan dobel (tidak memblokir; pemilik yang memutuskan).
  select coalesce(jsonb_agg(d order by d->>'tanggal' desc), '[]') into v_dup from (
    select jsonb_build_object('sumber', 'PRASARA', 'tanggal', e.date, 'jumlah', e.amount, 'akun', e.account,
             'keterangan', e.description, 'kategori', (select name from public.expense_categories where id = e.category_id)) d
      from public.expenses e
     where p_kind = 'biaya' and e.kos_id = p_kos and e.amount = p_amount and e.date between p_date - 3 and p_date + 3
    union all
    select jsonb_build_object('sumber', 'PRASARA', 'tanggal', x.date, 'jumlah', x.amount, 'akun', x.account, 'keterangan', x.description)
      from public.cash_entries x
     where p_kind <> 'biaya' and x.kos_id = p_kos and x.kind = p_kind and x.amount = p_amount
       and x.date between p_date - 3 and p_date + 3
    union all
    select jsonb_build_object('sumber', 'Draf asisten', 'tanggal', a.date, 'jumlah', a.amount, 'akun', a.account, 'keterangan', a.description)
      from prasara_private.assistant_drafts a
     where a.business_id = p_kos and a.kind = p_kind and a.amount = p_amount and a.status = 'menunggu'
       and a.expires_at > clock_timestamp() and a.date between p_date - 3 and p_date + 3
       and a.id is distinct from p_except
    limit 10
  ) s;
  if jsonb_array_length(v_dup) > 0 then
    warnings := warnings || jsonb_build_object('code', 'mungkin_dobel',
      'message', 'Ada catatan dengan jumlah sama dalam 3 hari. Periksa apakah ini transaksi yang sama.');
  end if;

  v_debit := case p_kind
    when 'biaya' then case coalesce(c.kind, 'operasional') when 'operasional' then 'beban_operasional' when 'modal' then 'aset_tetap' else 'beban_lain' end
    when 'prive' then 'prive' when 'setor_bank' then 'bank' when 'tarik_bank' then 'kas' else p_account end;
  v_credit := case p_kind when 'pendapatan_lain' then 'pendapatan_lain' when 'setoran_modal' then 'modal'
    when 'setor_bank' then 'kas' when 'tarik_bank' then 'bank' else p_account end;
  v_effect := case
    when p_kind = 'biaya' and coalesce(c.kind, 'operasional') = 'modal' then 'Menambah aset tetap dan mengurangi saldo ' || coalesce(p_account, '?') || '. Tidak mengurangi laba bulan ini.'
    when p_kind = 'biaya' then 'Mengurangi laba dan saldo ' || coalesce(p_account, '?') || '.'
    when p_kind = 'prive' then 'Mengurangi saldo ' || coalesce(p_account, '?') || ' dan ekuitas pemilik. Bukan biaya, tidak mengurangi laba.'
    when p_kind = 'setoran_modal' then 'Menambah saldo ' || coalesce(p_account, '?') || ' dan modal pemilik. Bukan pendapatan, tidak menambah laba.'
    when p_kind = 'setor_bank' then 'Memindahkan uang dari Kas ke Bank. Total uang dan laba tidak berubah.'
    when p_kind = 'tarik_bank' then 'Memindahkan uang dari Bank ke Kas. Total uang dan laba tidak berubah.'
    else 'Menambah laba (pendapatan di luar usaha utama) dan saldo ' || coalesce(p_account, '?') || '.' end;

  return jsonb_build_object(
    'ok', jsonb_array_length(problems) = 0,
    'problems', problems, 'warnings', warnings, 'duplicates', v_dup,
    'category', case when c.id is null then null else jsonb_build_object('id', c.id, 'name', c.name, 'kind', c.kind) end,
    'effect', v_effect,
    'journal', case when jsonb_array_length(problems) = 0 then jsonb_build_array(
      jsonb_build_object('akun', prasara_private.assistant_account_name(p_kos, v_debit), 'debit', p_amount, 'kredit', 0),
      jsonb_build_object('akun', prasara_private.assistant_account_name(p_kos, v_credit), 'debit', 0, 'kredit', p_amount)
    ) else '[]'::jsonb end
  );
end $$;

-- 3. Bertindak sebagai pemilik (hanya di dalam transaksi panggilan MCP, setelah token & grant diperiksa)
--    agar fungsi resmi yang memeriksa member_in()/auth.uid() berjalan persis seperti pemilik membuka aplikasi.
create function prasara_private.assistant_act_as(p_user uuid)
returns void language plpgsql set search_path = pg_catalog
as $$
begin
  perform set_config('request.jwt.claim.sub', p_user::text, true);
  perform set_config('request.jwt.claims', jsonb_build_object('sub', p_user, 'role', 'authenticated')::text, true);
end $$;
revoke all on function prasara_private.assistant_act_as(uuid) from public, anon, authenticated;

-- Kemampuan per bisnis (modular per jenis bisnis & modul aktif). Alat yang tidak relevan tidak ditampilkan.
create function prasara_private.assistant_caps(k public.kos)
returns text[] language plpgsql stable security definer set search_path = pg_catalog, public
as $$
declare v text[] := array['info_bisnis', 'laporan_keuangan', 'arus_kas', 'cari_transaksi', 'pratinjau_transaksi'];
  v_goods boolean := k.business_type in ('retail', 'jasa', 'properti')
    and (public.module_on(k.id, 'r_barang') or public.module_on(k.id, 'r_belanja'));
begin
  if v_goods then v := v || array['cari_produk', 'riwayat_stok', 'draf_produk', 'draf_stok']; end if;
  if v_goods and public.module_on(k.id, 'r_belanja') then v := v || array['saran_belanja', 'draf_pembelian']; end if;
  if public.module_on(k.id, 'r_kontak') then v := v || array['kontak', 'draf_bayar_kontak']; end if;
  if k.business_type = 'retail' and public.module_on(k.id, 'r_kasir') then v := v || array['penjualan', 'draf_penjualan']; end if;
  if k.business_type = 'jasa' and public.module_on(k.id, 'j_pesanan') then v := v || array['penjualan']; end if;
  if public.edu_ready(k.id) then v := v || array['pendidikan', 'draf_bayar_peserta']; end if;
  return v;
end $$;
revoke all on function prasara_private.assistant_caps(public.kos) from public, anon, authenticated;

create function prasara_private.assistant_clean_error(p_msg text)
returns text language sql immutable set search_path = pg_catalog
as $$ select regexp_replace(coalesce(p_msg, 'Gagal'), '^[A-Z_]{4,}:\s*', '') $$;
revoke all on function prasara_private.assistant_clean_error(text) from public, anon, authenticated;

-- 4. Eksekusi lewat fungsi bisnis RESMI (satu tempat; dipakai uji coba pratinjau DAN tombol Simpan).
create function prasara_private.assistant_exec(k uuid, d prasara_private.assistant_drafts)
returns jsonb language plpgsql security definer set search_path = pg_catalog, public
as $$
declare
  p jsonb := d.payload;
  r jsonb;
  v_lines jsonb;
  v_id uuid;
  v_delta numeric;
  pr public.products;
  v_units jsonb;
  v_contact uuid;
begin
  if d.kind = 'bayar_kontak' then
    r := public.debt_pay(d.id, k, (p->>'kontak_id')::uuid, d.amount, d.account, d.date, d.description);
    return jsonb_build_object('ref_table', 'debt_payments', 'ref_id', d.id, 'hasil', r);

  elsif d.kind = 'pembelian' then
    select jsonb_agg(jsonb_build_object('product_id', x->>'produk_id', 'unit', x->>'satuan',
             'qty', (x->>'jumlah')::numeric, 'price', (x->>'harga')::numeric) order by n)
      into v_lines from jsonb_array_elements(p->'baris') with ordinality t(x, n);
    v_contact := nullif(p->>'supplier_id', '')::uuid;
    if p->>'status' = 'pesan' then
      r := public.purchase_order_create(d.id, k, d.date, v_contact, v_lines, p->>'cara_bayar',
             nullif(p->>'jatuh_tempo', '')::date, d.description, null);
    else
      r := public.purchase_create(d.id, k, d.date, v_contact, v_lines, p->>'cara_bayar',
             nullif(p->>'jatuh_tempo', '')::date, d.description);
    end if;
    if nullif(p->>'nomor_nota', '') is not null then
      perform prasara_private.reserve_invoice(k, 'purchase', v_contact::text, p->>'nomor_nota', d.id);
    end if;
    return jsonb_build_object('ref_table', 'purchases', 'ref_id', d.id, 'hasil', r,
      'baris', (select jsonb_agg(jsonb_build_object('nama', l.name, 'satuan', l.unit, 'jumlah', l.qty, 'harga', l.price,
                  'subtotal', round(l.qty * l.price, 2)) order by l.id) from public.purchase_lines l where l.purchase_id = d.id));

  elsif d.kind = 'stok' then
    v_delta := public.stock_adjust((p->>'produk_id')::uuid, p->>'alasan', (p->>'jumlah')::numeric, d.description);
    select id into v_id from public.stock_moves
     where kos_id = k and product_id = (p->>'produk_id')::uuid and created_at = now()
     order by id desc limit 1;
    return jsonb_build_object('ref_table', 'stock_moves', 'ref_id', case when v_delta <> 0 then v_id end,
      'hasil', jsonb_build_object('perubahan', v_delta,
        'nilai', (select value from public.stock_moves where id = v_id and v_delta <> 0)));

  elsif d.kind = 'produk' then
    if nullif(p->>'produk_id', '') is null then
      v_units := jsonb_build_array(jsonb_build_object('name', p->>'satuan_utama', 'price_retail', p->'harga_ecer',
                   'price_wholesale', p->'harga_grosir', 'barcode', p->>'barcode'))
        || coalesce((select jsonb_agg(jsonb_build_object('name', x->>'nama', 'content_qty', x->'isi',
                       'content_unit', p->>'satuan_utama', 'price_retail', x->'harga_ecer', 'price_wholesale', x->'harga_grosir',
                       'barcode', x->>'barcode') order by n)
                     from jsonb_array_elements(coalesce(p->'satuan_lain', '[]')) with ordinality t(x, n)), '[]');
      v_id := public.product_save(k, null, p->>'nama', p->>'satuan_utama', (p->>'modal')::numeric,
                (p->>'stok_min')::numeric, v_units, coalesce((p->>'stok_awal')::numeric, 0), nullif(p->>'kode', ''), null);
    else
      select * into pr from public.products where id = (p->>'produk_id')::uuid and kos_id = k;
      if pr.id is null then raise exception 'Barang tidak ditemukan' using errcode = '22023'; end if;
      -- Semua satuan lama dipertahankan; hanya yang disebut di draf yang berubah. Satuan baru ditambahkan di akhir.
      select jsonb_agg(case when u.name = pr.base_unit
          then jsonb_build_object('name', u.name,
                 'price_retail', coalesce(p->'harga_ecer', to_jsonb(u.price_retail)),
                 'price_wholesale', coalesce(p->'harga_grosir', to_jsonb(u.price_wholesale)),
                 'barcode', coalesce(p->>'barcode', u.barcode))
          else jsonb_build_object('name', u.name, 'qty', u.qty, 'content_qty', u.content_qty, 'content_unit', u.content_unit,
                 'price_retail', coalesce(x->'harga_ecer', to_jsonb(u.price_retail)),
                 'price_wholesale', coalesce(x->'harga_grosir', to_jsonb(u.price_wholesale)),
                 'barcode', coalesce(x->>'barcode', u.barcode)) end order by u.name <> pr.base_unit, u.sort, u.name)
        into v_units
        from public.product_units u
        left join lateral (select y from jsonb_array_elements(coalesce(p->'satuan_lain', '[]')) y
                           where lower(y->>'nama') = lower(u.name) limit 1) s(x) on true
       where u.product_id = pr.id;
      v_units := v_units || coalesce((select jsonb_agg(jsonb_build_object('name', y->>'nama', 'content_qty', y->'isi',
                     'content_unit', pr.base_unit, 'price_retail', y->'harga_ecer', 'price_wholesale', y->'harga_grosir',
                     'barcode', y->>'barcode') order by n)
                   from jsonb_array_elements(coalesce(p->'satuan_lain', '[]')) with ordinality t(y, n)
                   where not exists (select 1 from public.product_units u where u.product_id = pr.id and lower(u.name) = lower(y->>'nama'))), '[]');
      v_id := public.product_save(k, pr.id, coalesce(nullif(p->>'nama', ''), pr.name), pr.base_unit,
                coalesce((p->>'modal')::numeric, pr.cost), coalesce((p->>'stok_min')::numeric, pr.min_stock), v_units, 0,
                case when p ? 'kode' then nullif(p->>'kode', '') else pr.sku end, pr.density);
    end if;
    return jsonb_build_object('ref_table', 'products', 'ref_id', v_id,
      'hasil', jsonb_build_object('nama', (select name from public.products where id = v_id),
        'modal', (select cost from public.products where id = v_id),
        'stok', (select stock from public.products where id = v_id),
        'satuan', (select jsonb_agg(jsonb_build_object('nama', name, 'isi', qty, 'harga_ecer', price_retail,
                     'harga_grosir', price_wholesale, 'barcode', barcode) order by sort) from public.product_units where product_id = v_id)));

  elsif d.kind = 'penjualan' then
    select jsonb_agg(jsonb_build_object('product_id', x->>'produk_id', 'unit', x->>'satuan', 'qty', (x->>'jumlah')::numeric)
             || case when x ? 'harga' and x->'harga' <> 'null'::jsonb then jsonb_build_object('price', (x->>'harga')::numeric) else '{}'::jsonb end
             order by n)
      into v_lines from jsonb_array_elements(p->'baris') with ordinality t(x, n);
    r := public.sale_create(d.id, k, case when (p->>'harga_grosir')::boolean then 'grosir' else 'ecer' end, v_lines, 0,
           p->>'cara_bayar', null, nullif(p->>'pelanggan_id', '')::uuid, nullif(p->>'jatuh_tempo', '')::date, d.description, null);
    return jsonb_build_object('ref_table', 'sales', 'ref_id', d.id, 'hasil', r,
      'baris', (select jsonb_agg(jsonb_build_object('nama', l.name, 'satuan', l.unit, 'jumlah', l.qty, 'harga', l.price,
                  'subtotal', l.line_total, 'harga_manual', l.price_manual) order by l.id) from public.sale_lines l where l.sale_id = d.id));

  elsif d.kind = 'bayar_peserta' then
    perform public.edu_bill_pay(k, (p->>'tagihan_id')::uuid, d.id, d.amount, d.date, p->>'metode', d.account, coalesce(p->>'referensi', ''));
    return jsonb_build_object('ref_table', 'cash_entries', 'ref_id', d.id, 'hasil', jsonb_build_object('id', d.id));
  end if;
  raise exception 'Jenis draf tidak dikenal' using errcode = '22023';
end $$;
revoke all on function prasara_private.assistant_exec(uuid, prasara_private.assistant_drafts) from public, anon, authenticated;

-- Baris jurnal yang terbentuk dari satu transaksi (dokumen + gerak stok yang menunjuk dokumen itu).
create function prasara_private.assistant_journal(k uuid, p_ref uuid)
returns jsonb language sql stable security definer set search_path = pg_catalog, public
as $$
  select coalesce(jsonb_agg(jsonb_build_object('akun', a.name, 'debit', s.debit, 'kredit', s.credit) order by s.debit desc, a.code), '[]')
  from (
    select l.account_id, sum(l.debit) debit, sum(l.credit) credit
    from public.acct_lines l
    where l.kos_id = k and p_ref is not null
      and (l.source_id = p_ref or l.source_id in (select m.id from public.stock_moves m where m.kos_id = k and m.ref_id = p_ref))
    group by l.account_id
  ) s join public.acct_accounts a on a.id = s.account_id
  where s.debit <> 0 or s.credit <> 0;
$$;
revoke all on function prasara_private.assistant_journal(uuid, uuid) from public, anon, authenticated;

-- Uji coba: jalankan fungsi resmi + sinkron jurnal di savepoint, ambil hasilnya, lalu BATALKAN semuanya.
create function prasara_private.assistant_dry_run(k uuid, d prasara_private.assistant_drafts)
returns jsonb language plpgsql security definer set search_path = pg_catalog, public
as $$
declare r jsonb; v_detail text; v_msg text;
begin
  begin
    r := prasara_private.assistant_exec(k, d);
    perform public.acct_sync_internal(k);
    r := r || jsonb_build_object('jurnal', prasara_private.assistant_journal(k, (r->>'ref_id')::uuid));
    raise exception 'assistant_dry_run' using errcode = 'P0099', detail = r::text;
  exception
    when sqlstate 'P0099' then
      get stacked diagnostics v_detail = pg_exception_detail;
      return jsonb_build_object('ok', true) || v_detail::jsonb;
    when others then
      get stacked diagnostics v_msg = message_text;
      return jsonb_build_object('ok', false, 'message', prasara_private.assistant_clean_error(v_msg));
  end;
end $$;
revoke all on function prasara_private.assistant_dry_run(uuid, prasara_private.assistant_drafts) from public, anon, authenticated;

-- 5. Pemeriksaan draf jenis baru: data wajib (tidak ditebak), milik bisnis ini, periode, dobel, perubahan harga,
--    lalu uji coba fungsi resmi. Hasil standar: ok, problems, warnings, duplicates, title, rows, items, effect, journal, amount.
create function prasara_private.assistant_draft_check(k public.kos, d prasara_private.assistant_drafts, p_dry boolean default true)
returns jsonb language plpgsql security definer set search_path = pg_catalog, public
as $$
declare
  v_today date := (now() at time zone 'Asia/Jakarta')::date;
  p jsonb := coalesce(d.payload, '{}');
  problems jsonb := '[]'; warnings jsonb := '[]'; v_dup jsonb := '[]'; v_rows jsonb := '[]'; items jsonb := '[]';
  v_title text; v_effect text; v_amount numeric := d.amount;
  c public.contacts; pr public.products; u public.product_units;
  x jsonb; v_qty numeric; v_price numeric; v_bal numeric; v_stock numeric; v_n int := 0;
  v_dry jsonb; b record;
  v_ret numeric; v_cost_unit numeric;
begin
  if d.kind = 'stok' or d.kind = 'penjualan' or d.kind = 'produk' then
    if d.date is distinct from v_today then
      warnings := warnings || jsonb_build_object('code', 'tanggal_hari_ini',
        'message', 'Draf dibuat ' || coalesce(to_char(d.date, 'DD-MM-YYYY'), '-') || '. Transaksi akan tercatat dengan tanggal saat Anda menekan Simpan.');
    end if;
  elsif d.date is null then
    problems := problems || jsonb_build_object('field', 'tanggal', 'message', 'Tanggal wajib diisi (YYYY-MM-DD).');
  elsif d.date > v_today then
    problems := problems || jsonb_build_object('field', 'tanggal', 'message', 'Tanggal tidak boleh setelah hari ini (WIB).');
  elsif public.acct_period_closed(k.id, d.date) then
    problems := problems || jsonb_build_object('field', 'tanggal', 'message', 'Periode pembukuan bulan itu sudah ditutup.');
  elsif d.date < v_today - 31 then
    warnings := warnings || jsonb_build_object('code', 'tanggal_lama', 'message', 'Tanggal lebih dari 31 hari yang lalu. Pastikan memang transaksi lama.');
  end if;
  if length(d.description) > 200 then
    problems := problems || jsonb_build_object('field', 'keterangan', 'message', 'Keterangan maksimal 200 huruf.');
  end if;

  -- Terima kasbon pelanggan / bayar utang supplier
  if d.kind = 'bayar_kontak' then
    select * into c from public.contacts where id = nullif(p->>'kontak_id', '')::uuid and kos_id = k.id;
    if c.id is null then
      problems := problems || jsonb_build_object('field', 'kontak_id', 'message', 'Pilih pelanggan/supplier dari prasara_kontak.');
    else
      v_bal := public.contact_balance(c.id);
      v_title := case when c.kind = 'pelanggan' then 'Terima bayar kasbon · ' else 'Bayar utang · ' end || c.name;
      v_rows := jsonb_build_array(
        jsonb_build_object('label', case when c.kind = 'pelanggan' then 'Pelanggan' else 'Supplier' end, 'value', c.name),
        jsonb_build_object('label', 'Sisa sebelum', 'value', v_bal, 'rp', true),
        jsonb_build_object('label', 'Sisa sesudah', 'value', v_bal - coalesce(d.amount, 0), 'rp', true));
      if v_bal <= 0 then
        problems := problems || jsonb_build_object('field', 'kontak_id', 'message', c.name || ' tidak punya sisa ' ||
          case when c.kind = 'pelanggan' then 'kasbon.' else 'utang.' end);
      elsif d.amount > v_bal + 0.5 then
        problems := problems || jsonb_build_object('field', 'jumlah', 'message', 'Jumlah melebihi sisa ' || to_char(v_bal, 'FM999G999G999G999') || '.');
      end if;
      v_effect := case when c.kind = 'pelanggan'
        then 'Kasbon ' || c.name || ' berkurang dan saldo ' || coalesce(d.account, '?') || ' bertambah. Laba tidak berubah (penjualannya sudah dihitung).'
        else 'Utang ke ' || c.name || ' berkurang dan saldo ' || coalesce(d.account, '?') || ' berkurang. Laba tidak berubah.' end;
      select coalesce(jsonb_agg(jsonb_build_object('sumber', 'PRASARA', 'tanggal', x2.date, 'jumlah', x2.amount, 'akun', x2.account, 'keterangan', x2.note)), '[]')
        into v_dup from (select * from public.debt_payments where kos_id = k.id and contact_id = c.id and amount = d.amount
                           and coalesce(status, '') <> 'batal' and date between d.date - 3 and d.date + 3 limit 5) x2;
    end if;
    if d.amount is null or d.amount < 1 or d.amount <> trunc(d.amount) then
      problems := problems || jsonb_build_object('field', 'jumlah', 'message', 'Jumlah harus rupiah bulat lebih dari 0.');
    end if;
    if d.account is null or d.account not in ('kas', 'bank') then
      problems := problems || jsonb_build_object('field', 'akun', 'message', 'Akun harus kas atau bank. Tanyakan pemilik.');
    end if;

  -- Pembelian dari nota supplier
  elsif d.kind = 'pembelian' then
    if p->>'cara_bayar' is null or p->>'cara_bayar' not in ('tunai', 'transfer', 'utang') then
      problems := problems || jsonb_build_object('field', 'cara_bayar', 'message', 'Cara bayar wajib: tunai, transfer, atau utang. Tanyakan pemilik.');
    end if;
    if p->>'status' is null or p->>'status' not in ('terima', 'pesan') then
      problems := problems || jsonb_build_object('field', 'status', 'message', 'Status wajib: terima (barang sudah datang) atau pesan (belum datang). Tanyakan pemilik.');
    end if;
    if nullif(p->>'supplier_id', '') is not null then
      select * into c from public.contacts where id = (p->>'supplier_id')::uuid and kos_id = k.id and kind = 'supplier';
      if c.id is null then problems := problems || jsonb_build_object('field', 'supplier_id', 'message', 'Supplier tidak ditemukan di bisnis ini. Cari lewat prasara_kontak.'); end if;
    elsif p->>'cara_bayar' = 'utang' or nullif(p->>'nomor_nota', '') is not null then
      problems := problems || jsonb_build_object('field', 'supplier_id', 'message', 'Pembelian utang atau bernomor nota wajib memilih supplier (prasara_kontak jenis supplier).');
    end if;
    if nullif(p->>'jatuh_tempo', '') is not null and (p->>'jatuh_tempo')::date < d.date then
      problems := problems || jsonb_build_object('field', 'jatuh_tempo', 'message', 'Jatuh tempo tidak boleh sebelum tanggal pembelian.');
    end if;
    if c.id is not null and nullif(p->>'nomor_nota', '') is not null and exists (
      select 1 from prasara_private.invoice_intake_receipts r where r.business_id = k.id and r.kind = 'purchase'
        and r.issuer_key = lower(c.id::text)
        and r.reference_key = lower(btrim(regexp_replace(normalize(p->>'nomor_nota', NFKC), '[[:space:]]+', ' ', 'g')))) then
      problems := problems || jsonb_build_object('field', 'nomor_nota', 'message', 'Nomor nota ' || (p->>'nomor_nota') || ' dari supplier ini sudah pernah dicatat.');
    end if;
    if jsonb_typeof(p->'baris') is distinct from 'array' or jsonb_array_length(p->'baris') = 0 then
      problems := problems || jsonb_build_object('field', 'baris', 'message', 'Isi minimal satu barang.');
    else
      v_amount := 0;
      for x in select * from jsonb_array_elements(p->'baris') loop
        v_n := v_n + 1;
        select * into pr from public.products where id = nullif(x->>'produk_id', '')::uuid and kos_id = k.id;
        if pr.id is null then
          problems := problems || jsonb_build_object('field', 'baris', 'message', 'Baris ' || v_n || ': barang belum dicocokkan. Cari dengan prasara_cari_produk; bila belum ada, buat draf produk dulu.');
          continue;
        end if;
        select * into u from public.product_units where product_id = pr.id and name = x->>'satuan';
        v_qty := (x->>'jumlah')::numeric; v_price := (x->>'harga')::numeric;
        if u.id is null then
          problems := problems || jsonb_build_object('field', 'baris', 'message', 'Baris ' || v_n || ' (' || pr.name || '): satuan "' || coalesce(x->>'satuan', '') ||
            '" tidak ada. Pilih: ' || coalesce((select string_agg(name, ', ' order by sort) from public.product_units where product_id = pr.id), '-') || '.');
          continue;
        end if;
        if v_qty is null or v_qty <= 0 then
          problems := problems || jsonb_build_object('field', 'baris', 'message', 'Baris ' || v_n || ' (' || pr.name || '): jumlah harus lebih dari 0.');
        end if;
        if v_price is null or v_price < 0 then
          problems := problems || jsonb_build_object('field', 'baris', 'message', 'Baris ' || v_n || ' (' || pr.name || '): harga beli dari nota wajib diisi.');
          continue;
        end if;
        v_amount := v_amount + round(coalesce(v_qty, 0) * v_price, 2);
        v_cost_unit := round(pr.cost * u.qty, 2);
        items := items || jsonb_build_object('nama', pr.name, 'satuan', u.name, 'jumlah', v_qty, 'harga', v_price,
          'subtotal', round(coalesce(v_qty, 0) * v_price, 2), 'modal_lama', v_cost_unit,
          'perubahan_modal_pct', case when v_cost_unit > 0 then round((v_price - v_cost_unit) / v_cost_unit * 100, 1) end,
          'harga_jual', u.price_retail,
          'margin_pct', case when u.price_retail > 0 then round((u.price_retail - v_price) / u.price_retail * 100, 1) end);
        if v_cost_unit > 0 and abs(v_price - v_cost_unit) >= v_cost_unit * 0.05 then
          warnings := warnings || jsonb_build_object('code', 'harga_modal_berubah', 'message',
            pr.name || ' (' || u.name || '): harga beli ' || case when v_price > v_cost_unit then 'naik' else 'turun' end || ' ' ||
            abs(round((v_price - v_cost_unit) / v_cost_unit * 100, 1)) || '% dari modal sekarang. Periksa harga jual.');
        end if;
        if u.price_retail >= v_price and u.price_retail > 0 and (u.price_retail - v_price) < u.price_retail * 0.1 then
          warnings := warnings || jsonb_build_object('code', 'margin_tipis', 'message',
            pr.name || ' (' || u.name || '): selisih harga jual dan harga beli baru hanya ' ||
            round((u.price_retail - v_price) / u.price_retail * 100, 1) || '%. Pertimbangkan menaikkan harga jual.');
        end if;
        if u.price_retail > 0 and u.price_retail < v_price then
          warnings := warnings || jsonb_build_object('code', 'jual_di_bawah_modal', 'message',
            pr.name || ' (' || u.name || '): harga jual sekarang di bawah harga beli baru.');
        end if;
      end loop;
    end if;
    v_title := 'Pembelian' || coalesce(' · ' || c.name, '') || ' · ' || v_n || ' barang';
    v_rows := jsonb_build_array(
      jsonb_build_object('label', 'Supplier', 'value', coalesce(c.name, 'Tanpa supplier')),
      jsonb_build_object('label', 'Nomor nota', 'value', coalesce(nullif(p->>'nomor_nota', ''), '-')),
      jsonb_build_object('label', 'Status', 'value', case p->>'status' when 'pesan' then 'Dipesan (barang belum datang)' else 'Barang diterima' end),
      jsonb_build_object('label', 'Cara bayar', 'value', case p->>'cara_bayar' when 'utang' then 'Utang' || coalesce(' · jatuh tempo ' || to_char(nullif(p->>'jatuh_tempo', '')::date, 'DD-MM-YYYY'), '')
        when 'transfer' then 'Transfer (Bank)' else 'Tunai (Kas)' end),
      jsonb_build_object('label', 'Total', 'value', v_amount, 'rp', true));
    v_effect := case when p->>'status' = 'pesan' then 'Pesanan pembelian dicatat. Stok, uang, dan jurnal belum berubah sampai barang diterima di Belanja.'
      else 'Stok bertambah dan modal rata-rata diperbarui (rata-rata bergerak). ' ||
        case p->>'cara_bayar' when 'utang' then 'Utang ke supplier bertambah.' when 'transfer' then 'Saldo Bank berkurang.' else 'Saldo Kas berkurang.' end end;
    if c.id is not null then
      select coalesce(jsonb_agg(jsonb_build_object('sumber', 'PRASARA', 'tanggal', b2.purchase_date, 'jumlah', b2.order_total, 'keterangan', b2.number)), '[]')
        into v_dup from (select * from public.purchases where kos_id = k.id and contact_id = c.id and voided_at is null
                           and order_total = v_amount and purchase_date between d.date - 3 and d.date + 3 limit 5) b2;
    end if;

  -- Penyesuaian stok satu barang
  elsif d.kind = 'stok' then
    select * into pr from public.products where id = nullif(p->>'produk_id', '')::uuid and kos_id = k.id;
    v_qty := (p->>'jumlah')::numeric;
    if pr.id is null then
      problems := problems || jsonb_build_object('field', 'produk_id', 'message', 'Barang tidak ditemukan. Cari dengan prasara_cari_produk.');
    elsif pr.is_kit then
      problems := problems || jsonb_build_object('field', 'produk_id', 'message', pr.name || ' adalah paket (tanpa stok sendiri). Sesuaikan stok komponennya.');
    end if;
    if p->>'alasan' is null or p->>'alasan' not in ('opname', 'rusak', 'kedaluwarsa', 'pakai', 'koreksi') then
      problems := problems || jsonb_build_object('field', 'alasan', 'message', 'Alasan wajib: opname (hitung fisik), rusak, kedaluwarsa, pakai, atau koreksi.');
    end if;
    if v_qty is null or v_qty <> round(v_qty, 3) or (p->>'alasan' = 'opname' and v_qty < 0)
       or (p->>'alasan' in ('rusak', 'kedaluwarsa', 'pakai') and v_qty <= 0) or (p->>'alasan' = 'koreksi' and v_qty = 0) then
      problems := problems || jsonb_build_object('field', 'jumlah', 'message',
        'Jumlah dalam satuan utama: opname = jumlah fisik (≥0), rusak/kedaluwarsa/pakai = jumlah dibuang (>0), koreksi = tambah/kurang (≠0).');
    end if;
    if pr.id is not null then
      v_stock := coalesce((select qty from public.stock_levels where product_id = pr.id
                             and branch_id = coalesce(public.stock_loc(k.id), (select id from public.branches where kos_id = k.id and kind = 'utama' limit 1))), pr.stock);
      v_title := 'Penyesuaian stok · ' || pr.name;
      v_rows := jsonb_build_array(
        jsonb_build_object('label', 'Barang', 'value', pr.name),
        jsonb_build_object('label', 'Alasan', 'value', p->>'alasan'),
        jsonb_build_object('label', 'Stok tercatat', 'value', v_stock::text || ' ' || pr.base_unit),
        jsonb_build_object('label', 'Jumlah di draf', 'value', coalesce(v_qty::text, '-') || ' ' || pr.base_unit));
      v_effect := case when p->>'alasan' in ('rusak', 'kedaluwarsa', 'pakai') then 'Stok berkurang dan nilai barangnya dicatat sebagai beban (mengurangi laba).'
        else 'Stok disesuaikan; selisih nilai persediaan dicatat di Pembukuan.' end;
    end if;

  -- Produk baru / ubah produk
  elsif d.kind = 'produk' then
    if nullif(p->>'produk_id', '') is null then
      if nullif(btrim(p->>'nama'), '') is null then problems := problems || jsonb_build_object('field', 'nama', 'message', 'Nama barang wajib.'); end if;
      if nullif(btrim(p->>'satuan_utama'), '') is null then problems := problems || jsonb_build_object('field', 'satuan_utama', 'message', 'Satuan utama wajib (mis. pcs, kg). Tanyakan pemilik.'); end if;
      if p->'harga_ecer' is null or jsonb_typeof(p->'harga_ecer') <> 'number' then
        problems := problems || jsonb_build_object('field', 'harga_ecer', 'message', 'Harga jual eceran satuan utama wajib dari pemilik. Jangan ditebak.');
      end if;
      if coalesce((p->>'stok_awal')::numeric, 0) > 0 and p->'modal' is null then
        problems := problems || jsonb_build_object('field', 'modal', 'message', 'Stok awal butuh harga modal agar nilai persediaan benar.');
      elsif p->'modal' is null then
        warnings := warnings || jsonb_build_object('code', 'modal_kosong', 'message', 'Harga modal belum diisi. Laba barang ini belum akurat sampai ada pembelian.');
      end if;
      for x in select * from jsonb_array_elements(coalesce(p->'satuan_lain', '[]')) loop
        if x->>'nama' is null or x->'isi' is null or x->'harga_ecer' is null then
          problems := problems || jsonb_build_object('field', 'satuan_lain', 'message',
            'Setiap satuan lain wajib punya nama, isi (dalam satuan utama), dan harga jual dari pemilik.');
          exit;
        end if;
      end loop;
      select coalesce(jsonb_agg(jsonb_build_object('sumber', 'PRASARA', 'keterangan', name, 'produk_id', id)), '[]') into v_dup
        from (select id, name from public.products where kos_id = k.id and active and nullif(btrim(p->>'nama'), '') is not null
                and (lower(name) = lower(btrim(p->>'nama')) or name ilike '%' || btrim(coalesce(p->>'nama', '')) || '%') limit 5) s;
      if jsonb_array_length(v_dup) > 0 then
        warnings := warnings || jsonb_build_object('code', 'mungkin_dobel', 'message', 'Sudah ada barang dengan nama mirip. Pastikan bukan barang yang sama.');
      end if;
      v_title := 'Barang baru · ' || coalesce(btrim(p->>'nama'), '?');
      v_rows := jsonb_build_array(
        jsonb_build_object('label', 'Nama', 'value', btrim(p->>'nama')),
        jsonb_build_object('label', 'Satuan utama', 'value', p->>'satuan_utama'),
        jsonb_build_object('label', 'Harga jual', 'value', (p->>'harga_ecer')::numeric, 'rp', true),
        jsonb_build_object('label', 'Modal', 'value', coalesce((p->>'modal')::numeric, 0), 'rp', true),
        jsonb_build_object('label', 'Stok awal', 'value', coalesce(p->>'stok_awal', '0')));
      v_effect := case when coalesce((p->>'stok_awal')::numeric, 0) > 0 then 'Barang ditambahkan ke katalog dengan stok awal (nilai persediaan bertambah).'
        else 'Barang ditambahkan ke katalog. Stok dan uang belum berubah.' end;
    else
      select * into pr from public.products where id = (p->>'produk_id')::uuid and kos_id = k.id;
      if pr.id is null then
        problems := problems || jsonb_build_object('field', 'produk_id', 'message', 'Barang tidak ditemukan.');
      else
        if p ? 'satuan_utama' and lower(btrim(p->>'satuan_utama')) <> lower(pr.base_unit) then
          problems := problems || jsonb_build_object('field', 'satuan_utama', 'message', 'Satuan utama tidak diubah lewat asisten. Ubah dari menu Barang.');
        end if;
        if p ? 'stok_awal' then
          problems := problems || jsonb_build_object('field', 'stok_awal', 'message', 'Stok barang lama diubah lewat draf penyesuaian stok, bukan stok awal.');
        end if;
        for x in select * from jsonb_array_elements(coalesce(p->'satuan_lain', '[]')) loop
          if x->>'nama' is null or (not exists (select 1 from public.product_units where product_id = pr.id and lower(name) = lower(x->>'nama'))
                                    and (x->'isi' is null or x->'harga_ecer' is null)) then
            problems := problems || jsonb_build_object('field', 'satuan_lain', 'message',
              'Satuan baru wajib punya nama, isi (dalam ' || pr.base_unit || '), dan harga jual dari pemilik.');
            exit;
          end if;
        end loop;
        v_title := 'Ubah barang · ' || pr.name;
        items := coalesce((select jsonb_agg(jsonb_build_object('satuan', name, 'harga_ecer', price_retail, 'harga_grosir', price_wholesale) order by sort)
                             from public.product_units where product_id = pr.id), '[]');
        v_rows := jsonb_build_array(jsonb_build_object('label', 'Barang', 'value', pr.name),
          jsonb_build_object('label', 'Modal sekarang', 'value', pr.cost, 'rp', true));
        if p ? 'modal' and (p->>'modal')::numeric <> pr.cost then
          warnings := warnings || jsonb_build_object('code', 'ubah_modal', 'message',
            'Mengubah modal manual memengaruhi laba penjualan berikutnya. Biasanya modal diperbarui otomatis dari pembelian.');
        end if;
        v_effect := 'Data barang diperbarui (harga baru berlaku untuk penjualan berikutnya). Stok dan uang tidak berubah.';
      end if;
    end if;

  -- Penjualan (Kasir toko)
  elsif d.kind = 'penjualan' then
    if p->>'cara_bayar' is null or p->>'cara_bayar' not in ('tunai', 'transfer', 'kasbon') then
      problems := problems || jsonb_build_object('field', 'cara_bayar', 'message', 'Cara bayar wajib: tunai, transfer, atau kasbon. Tanyakan pemilik.');
    end if;
    if nullif(p->>'pelanggan_id', '') is not null then
      select * into c from public.contacts where id = (p->>'pelanggan_id')::uuid and kos_id = k.id and kind = 'pelanggan';
      if c.id is null then problems := problems || jsonb_build_object('field', 'pelanggan_id', 'message', 'Pelanggan tidak ditemukan. Cari lewat prasara_kontak.'); end if;
    elsif p->>'cara_bayar' = 'kasbon' then
      problems := problems || jsonb_build_object('field', 'pelanggan_id', 'message', 'Kasbon wajib memilih pelanggan.');
    end if;
    if jsonb_typeof(p->'baris') is distinct from 'array' or jsonb_array_length(p->'baris') = 0 then
      problems := problems || jsonb_build_object('field', 'baris', 'message', 'Isi minimal satu barang.');
    else
      for x in select * from jsonb_array_elements(p->'baris') loop
        v_n := v_n + 1;
        select * into pr from public.products where id = nullif(x->>'produk_id', '')::uuid and kos_id = k.id;
        if pr.id is null then
          problems := problems || jsonb_build_object('field', 'baris', 'message', 'Baris ' || v_n || ': barang tidak ditemukan. Cari dengan prasara_cari_produk.');
          continue;
        end if;
        if not exists (select 1 from public.product_units where product_id = pr.id and name = x->>'satuan') then
          problems := problems || jsonb_build_object('field', 'baris', 'message', 'Baris ' || v_n || ' (' || pr.name || '): satuan "' || coalesce(x->>'satuan', '') ||
            '" tidak ada. Pilih: ' || coalesce((select string_agg(name, ', ' order by sort) from public.product_units where product_id = pr.id), '-') || '.');
        end if;
        if (x->>'jumlah')::numeric is null or (x->>'jumlah')::numeric <= 0 then
          problems := problems || jsonb_build_object('field', 'baris', 'message', 'Baris ' || v_n || ' (' || pr.name || '): jumlah harus lebih dari 0.');
        end if;
        if x ? 'harga' and x->'harga' <> 'null'::jsonb then
          warnings := warnings || jsonb_build_object('code', 'harga_manual', 'message', pr.name || ': harga diisi manual, bukan harga katalog.');
        end if;
      end loop;
    end if;
    v_title := 'Penjualan' || coalesce(' · ' || c.name, '') || ' · ' || v_n || ' barang';
    v_effect := 'Stok berkurang, penjualan & laba bertambah, ' ||
      case p->>'cara_bayar' when 'kasbon' then 'kasbon pelanggan bertambah.' when 'transfer' then 'saldo Bank bertambah.' else 'saldo Kas bertambah.' end ||
      ' Harga mengikuti aturan harga PRASARA (daftar pelanggan, grosir/eceran, harga beli banyak, promo) kecuali diisi manual.';

  -- Pembayaran tagihan peserta (bisnis pendidikan)
  elsif d.kind = 'bayar_peserta' then
    if not public.edu_ready(k.id) then
      problems := problems || jsonb_build_object('field', 'jenis', 'message', 'Hanya untuk bisnis pendidikan yang aktif.');
    else
      select * into b from public.edu_bill_rows(k.id, nullif(p->>'tagihan_id', '')::uuid);
      if not found then
        problems := problems || jsonb_build_object('field', 'tagihan_id', 'message', 'Tagihan tidak ditemukan. Lihat tagihan terbuka lewat prasara_pendidikan.');
      else
        v_title := 'Bayar tagihan · ' || coalesce(b.participant, '-') || ' · ' || b.number;
        v_rows := jsonb_build_array(
          jsonb_build_object('label', 'Peserta', 'value', b.participant),
          jsonb_build_object('label', 'Tagihan', 'value', b.number || coalesce(' · ' || b.title, '')),
          jsonb_build_object('label', 'Sisa sebelum', 'value', b.balance, 'rp', true),
          jsonb_build_object('label', 'Sisa sesudah', 'value', b.balance - coalesce(d.amount, 0), 'rp', true),
          jsonb_build_object('label', 'Metode', 'value', p->>'metode'));
        if b.status not in ('Belum bayar', 'Sebagian') then
          problems := problems || jsonb_build_object('field', 'tagihan_id', 'message', 'Tagihan ini sudah ' || lower(b.status) || '.');
        elsif d.amount > b.balance then
          problems := problems || jsonb_build_object('field', 'jumlah', 'message', 'Jumlah melebihi sisa tagihan.');
        end if;
      end if;
    end if;
    if p->>'metode' is null or p->>'metode' not in ('Tunai', 'Transfer Bank', 'QRIS', 'E-wallet', 'Lainnya') then
      problems := problems || jsonb_build_object('field', 'metode', 'message', 'Metode wajib: Tunai, Transfer Bank, QRIS, E-wallet, atau Lainnya.');
    end if;
    if d.account is null or d.account not in ('kas', 'bank') then
      problems := problems || jsonb_build_object('field', 'akun', 'message', 'Akun wajib kas atau bank. Tanyakan pemilik.');
    end if;
    if d.amount is null or d.amount < 1 or d.amount <> trunc(d.amount) then
      problems := problems || jsonb_build_object('field', 'jumlah', 'message', 'Jumlah harus rupiah bulat lebih dari 0.');
    end if;
    v_effect := 'Sisa tagihan peserta berkurang dan saldo ' || coalesce(d.account, '?') || ' bertambah (tercatat di Kas & laporan pendidikan).';
  else
    problems := problems || jsonb_build_object('field', 'jenis', 'message', 'Jenis draf tidak dikenal.');
  end if;

  -- Kemungkinan dobel dengan draf asisten lain yang masih menunggu (isi sama).
  v_dup := v_dup || coalesce((select jsonb_agg(jsonb_build_object('sumber', 'Draf asisten', 'tanggal', a.date, 'jumlah', a.amount, 'keterangan', a.title))
    from prasara_private.assistant_drafts a
    where a.business_id = k.id and a.kind = d.kind and a.status = 'menunggu' and a.expires_at > clock_timestamp()
      and a.id is distinct from d.id and a.payload = d.payload and a.amount is not distinct from d.amount), '[]');
  if jsonb_array_length(v_dup) > 0 and not exists (select 1 from jsonb_array_elements(warnings) w where w->>'code' = 'mungkin_dobel') then
    warnings := warnings || jsonb_build_object('code', 'mungkin_dobel', 'message', 'Ada catatan/draf serupa. Periksa apakah ini transaksi yang sama.');
  end if;

  -- Uji coba fungsi resmi (hanya bila data dasar sudah lengkap).
  if p_dry and jsonb_array_length(problems) = 0 then
    v_dry := prasara_private.assistant_dry_run(k.id, d);
    if not (v_dry->>'ok')::boolean then
      problems := problems || jsonb_build_object('field', 'prasara', 'message', v_dry->>'message');
    else
      if d.kind = 'penjualan' then
        v_amount := (v_dry->'hasil'->>'total')::numeric;
        items := coalesce(v_dry->'baris', '[]');
        v_rows := jsonb_build_array(
          jsonb_build_object('label', 'Pelanggan', 'value', coalesce(c.name, 'Umum')),
          jsonb_build_object('label', 'Cara bayar', 'value', case p->>'cara_bayar' when 'kasbon' then 'Kasbon' when 'transfer' then 'Transfer (Bank)' else 'Tunai (Kas)' end),
          jsonb_build_object('label', 'Total', 'value', v_amount, 'rp', true));
        if (v_dry->'hasil'->>'promo_discount')::numeric > 0 then
          v_rows := v_rows || jsonb_build_object('label', 'Potongan promo', 'value', (v_dry->'hasil'->>'promo_discount')::numeric, 'rp', true);
        end if;
      elsif d.kind = 'pembelian' then
        v_amount := coalesce((v_dry->'hasil'->>'order_total')::numeric, (v_dry->'hasil'->>'total')::numeric, v_amount);
      elsif d.kind = 'stok' then
        v_rows := v_rows || jsonb_build_object('label', 'Perubahan stok', 'value', coalesce(v_dry->'hasil'->>'perubahan', '0'))
                     || jsonb_build_object('label', 'Nilai', 'value', coalesce((v_dry->'hasil'->>'nilai')::numeric, 0), 'rp', true);
        if coalesce((v_dry->'hasil'->>'perubahan')::numeric, 0) = 0 then
          warnings := warnings || jsonb_build_object('code', 'tanpa_perubahan', 'message', 'Jumlah sama dengan stok tercatat: tidak ada perubahan.');
        end if;
      elsif d.kind = 'produk' then
        items := coalesce(v_dry->'hasil'->'satuan', items);
      end if;
    end if;
  end if;

  return jsonb_build_object('ok', jsonb_array_length(problems) = 0, 'problems', problems, 'warnings', warnings,
    'duplicates', v_dup, 'title', v_title, 'rows', v_rows, 'items', items, 'effect', v_effect,
    'journal', coalesce(v_dry->'jurnal', '[]'), 'amount', v_amount, 'uji_coba', v_dry is not null and (v_dry->>'ok')::boolean);
end $$;
revoke all on function prasara_private.assistant_draft_check(public.kos, prasara_private.assistant_drafts, boolean) from public, anon, authenticated;

-- 6. Isi draf dari argumen MCP (tanpa menebak; nilai kosong tetap kosong agar pemeriksaan memintanya).
create function prasara_private.assistant_draft_from_args(k public.kos, p_kind text, a jsonb)
returns prasara_private.assistant_drafts language plpgsql stable security definer set search_path = pg_catalog, public
as $$
declare
  d prasara_private.assistant_drafts;
  v_today date := (now() at time zone 'Asia/Jakarta')::date;
  v_x jsonb;
begin
  d.kind := p_kind;
  d.description := nullif(btrim(a->>'keterangan'), '');
  d.payload := '{}';
  if p_kind = 'bayar_kontak' then
    d.date := (a->>'tanggal')::date; d.amount := (a->>'jumlah')::numeric; d.account := a->>'akun';
    d.payload := jsonb_build_object('kontak_id', a->>'kontak_id');
  elsif p_kind = 'pembelian' then
    d.date := (a->>'tanggal')::date;
    d.account := case a->>'cara_bayar' when 'tunai' then 'kas' when 'transfer' then 'bank' end;
    if a->'baris' is not null and jsonb_typeof(a->'baris') = 'array' then
      if jsonb_array_length(a->'baris') > 100 then raise exception 'Maksimal 100 baris' using errcode = '22023'; end if;
      for v_x in select * from jsonb_array_elements(a->'baris') loop
        perform (v_x->>'produk_id')::uuid, (v_x->>'jumlah')::numeric, (v_x->>'harga')::numeric;
      end loop;
    end if;
    d.payload := jsonb_strip_nulls(jsonb_build_object('supplier_id', a->>'supplier_id', 'nomor_nota', nullif(btrim(a->>'nomor_nota'), ''),
      'cara_bayar', a->>'cara_bayar', 'status', a->>'status', 'jatuh_tempo', (a->>'jatuh_tempo')::date,
      'baris', (select jsonb_agg(jsonb_strip_nulls(jsonb_build_object('produk_id', x->>'produk_id', 'satuan', x->>'satuan',
                 'jumlah', (x->>'jumlah')::numeric, 'harga', (x->>'harga')::numeric)) order by n)
                from jsonb_array_elements(case when jsonb_typeof(a->'baris') = 'array' then a->'baris' else '[]' end) with ordinality t(x, n))));
    if length(d.payload->>'nomor_nota') > 80 then raise exception 'Nomor nota terlalu panjang' using errcode = '22023'; end if;
  elsif p_kind = 'stok' then
    d.date := v_today;
    perform (a->>'produk_id')::uuid;
    d.payload := jsonb_strip_nulls(jsonb_build_object('produk_id', a->>'produk_id', 'alasan', a->>'alasan', 'jumlah', (a->>'jumlah')::numeric));
  elsif p_kind = 'produk' then
    d.date := v_today;
    perform (a->>'produk_id')::uuid, (a->>'modal')::numeric, (a->>'harga_ecer')::numeric, (a->>'harga_grosir')::numeric,
            (a->>'stok_min')::numeric, (a->>'stok_awal')::numeric;
    if jsonb_typeof(coalesce(a->'satuan_lain', '[]')) <> 'array' or jsonb_array_length(coalesce(a->'satuan_lain', '[]')) > 7 then
      raise exception 'Satuan lain maksimal 7' using errcode = '22023';
    end if;
    d.payload := jsonb_strip_nulls(jsonb_build_object('produk_id', a->>'produk_id', 'nama', nullif(btrim(a->>'nama'), ''),
      'satuan_utama', nullif(btrim(a->>'satuan_utama'), ''), 'modal', (a->>'modal')::numeric,
      'harga_ecer', (a->>'harga_ecer')::numeric, 'harga_grosir', (a->>'harga_grosir')::numeric,
      'stok_min', (a->>'stok_min')::numeric, 'stok_awal', (a->>'stok_awal')::numeric,
      'kode', nullif(btrim(a->>'kode'), ''), 'barcode', nullif(btrim(a->>'barcode'), ''),
      'satuan_lain', (select jsonb_agg(jsonb_strip_nulls(jsonb_build_object('nama', nullif(btrim(x->>'nama'), ''), 'isi', (x->>'isi')::numeric,
                        'harga_ecer', (x->>'harga_ecer')::numeric, 'harga_grosir', (x->>'harga_grosir')::numeric,
                        'barcode', nullif(btrim(x->>'barcode'), ''))) order by n)
                      from jsonb_array_elements(coalesce(a->'satuan_lain', '[]')) with ordinality t(x, n))));
  elsif p_kind = 'penjualan' then
    d.date := v_today;
    d.account := case a->>'cara_bayar' when 'tunai' then 'kas' when 'transfer' then 'bank' end;
    if jsonb_typeof(a->'baris') = 'array' and jsonb_array_length(a->'baris') > 100 then raise exception 'Maksimal 100 baris' using errcode = '22023'; end if;
    d.payload := jsonb_strip_nulls(jsonb_build_object('pelanggan_id', a->>'pelanggan_id', 'cara_bayar', a->>'cara_bayar',
      'harga_grosir', case when (a->>'harga_grosir')::boolean then true end, 'jatuh_tempo', (a->>'jatuh_tempo')::date,
      'baris', (select jsonb_agg(jsonb_strip_nulls(jsonb_build_object('produk_id', x->>'produk_id', 'satuan', x->>'satuan',
                 'jumlah', (x->>'jumlah')::numeric, 'harga', (x->>'harga')::numeric)) order by n)
                from jsonb_array_elements(case when jsonb_typeof(a->'baris') = 'array' then a->'baris' else '[]' end) with ordinality t(x, n))));
    perform (d.payload->>'pelanggan_id')::uuid;
  elsif p_kind = 'bayar_peserta' then
    d.date := (a->>'tanggal')::date; d.amount := (a->>'jumlah')::numeric; d.account := a->>'akun';
    d.payload := jsonb_strip_nulls(jsonb_build_object('tagihan_id', a->>'tagihan_id', 'metode', a->>'metode',
      'referensi', nullif(left(btrim(a->>'referensi'), 80), '')));
    perform (d.payload->>'tagihan_id')::uuid;
  else
    raise exception 'Jenis draf tidak dikenal' using errcode = '22023';
  end if;
  return d;
end $$;
revoke all on function prasara_private.assistant_draft_from_args(public.kos, text, jsonb) from public, anon, authenticated;

-- 7. JSON draf: + judul & isi.
create or replace function prasara_private.assistant_draft_json(d prasara_private.assistant_drafts)
returns jsonb language sql stable security definer set search_path = pg_catalog, public
as $$
  select jsonb_build_object(
    'id', d.id, 'business_id', d.business_id, 'client', d.client, 'jenis', d.kind, 'tanggal', d.date,
    'jumlah', d.amount, 'akun', d.account, 'kategori_id', d.category_id,
    'kategori', (select name from public.expense_categories where id = d.category_id),
    'keterangan', d.description, 'status', d.status, 'judul', d.title, 'isi', d.payload,
    'kedaluwarsa', d.status = 'menunggu' and d.expires_at <= clock_timestamp(),
    'ref_table', d.ref_table, 'ref_id', d.ref_id,
    'ref_label', case d.ref_table
      when 'purchases' then (select number from public.purchases where id = d.ref_id)
      when 'sales' then (select number from public.sales where id = d.ref_id)
      when 'products' then (select name from public.products where id = d.ref_id)
      when 'stock_moves' then (select p.name from public.stock_moves m join public.products p on p.id = m.product_id where m.id = d.ref_id) end,
    'created_at', d.created_at, 'expires_at', d.expires_at, 'decided_at', d.decided_at,
    'path', '/integrasi?tab=asisten&draf=' || d.id);
$$;

-- 8. Pindahkan fungsi tahap 1 ke prasara_private (perilakunya tetap) lalu bungkus.
alter function public.assistant_mcp_call(text, text, jsonb) set schema prasara_private;
alter function prasara_private.assistant_mcp_call(text, text, jsonb) rename to assistant_mcp_call_v1;
alter function public.assistant_draft_get(uuid) set schema prasara_private;
alter function prasara_private.assistant_draft_get(uuid) rename to assistant_draft_get_v1;
alter function public.assistant_draft_decide(uuid, text, uuid) set schema prasara_private;
alter function prasara_private.assistant_draft_decide(uuid, text, uuid) rename to assistant_draft_decide_v1;
revoke all on function prasara_private.assistant_mcp_call_v1(text, text, jsonb), prasara_private.assistant_draft_get_v1(uuid),
  prasara_private.assistant_draft_decide_v1(uuid, text, uuid) from public, anon, authenticated;

create function public.assistant_mcp_call(p_token text, p_tool text, p_args jsonb)
returns jsonb language plpgsql security definer set search_path = pg_catalog, public
as $$
declare
  g prasara_private.assistant_chatgpt_grants;
  k public.kos;
  acc public.assistant_read_access;
  v_hash bytea;
  v_caps text[];
  v_today date := (now() at time zone 'Asia/Jakarta')::date;
  v_from date; v_to date;
  r jsonb; v_out jsonb; v_check jsonb; v_key text; v_kind text; v_q text; v_lim int;
  d prasara_private.assistant_drafts;
  e prasara_private.assistant_drafts;
begin
  if p_token is null or p_token !~ '^[a-f0-9]{64}$' then return null; end if;
  v_hash := extensions.digest(p_token, 'sha256');
  select * into g from prasara_private.assistant_chatgpt_grants where token_hash = v_hash;
  if g.business_id is null then return null; end if;
  perform pg_advisory_xact_lock(hashtextextended('assistant_read:' || g.business_id, 0));
  select * into g from prasara_private.assistant_chatgpt_grants where token_hash = v_hash and expires_at > clock_timestamp();
  k := prasara_private.assistant_grant_owner(g);
  if k.id is null then return null; end if;
  select * into acc from public.assistant_read_access where kos_id = k.id and revoked_at is null;
  v_caps := prasara_private.assistant_caps(k);

  if p_tool is null then
    return jsonb_build_object('business_name', k.name, 'drafts_allowed', acc.allow_drafts, 'tools', to_jsonb(v_caps));
  end if;

  -- Alat tahap 1: perilaku sama (pratinjau kas kini juga setoran modal & kas <-> bank).
  if p_tool in ('laporan_keuangan', 'arus_kas', 'cari_transaksi') then
    return prasara_private.assistant_mcp_call_v1(p_token, p_tool, p_args);
  end if;
  if p_tool = 'pratinjau_transaksi' then
    if p_args->>'jenis' in ('setor_bank', 'tarik_bank') then p_args := coalesce(p_args, '{}') || '{"akun":"kas"}'; end if;
    return prasara_private.assistant_mcp_call_v1(p_token, p_tool, p_args);
  end if;
  if p_tool = 'info_bisnis' then
    r := prasara_private.assistant_mcp_call_v1(p_token, p_tool, p_args);
    if not coalesce((r->>'ok')::boolean, false) then return r; end if;
    return r || jsonb_build_object(
      'jenis_transaksi', jsonb_build_array(
        jsonb_build_object('kode', 'biaya', 'arti', 'Pengeluaran usaha, contoh listrik, gaji, sewa. Wajib kategori.'),
        jsonb_build_object('kode', 'prive', 'arti', 'Uang usaha diambil pemilik untuk keperluan pribadi.'),
        jsonb_build_object('kode', 'pendapatan_lain', 'arti', 'Uang masuk di luar penjualan/usaha utama.'),
        jsonb_build_object('kode', 'setoran_modal', 'arti', 'Pemilik menambah modal (uang pribadi masuk ke usaha).'),
        jsonb_build_object('kode', 'setor_bank', 'arti', 'Memindahkan uang dari Kas ke Bank.'),
        jsonb_build_object('kode', 'tarik_bank', 'arti', 'Memindahkan uang dari Bank ke Kas.')),
      'kemampuan', to_jsonb(v_caps),
      'catatan_kemampuan', 'Alat yang tidak ada di daftar kemampuan tidak berlaku untuk jenis bisnis/modul ini.');
  end if;

  if not (p_tool = any(v_caps)) then
    return jsonb_build_object('ok', false, 'code', 'tidak_tersedia',
      'message', 'Fitur ini tidak tersedia untuk jenis bisnis atau modul yang aktif di ' || k.name || '.');
  end if;
  -- Batas 60 panggilan/menit untuk alat tahap 2 (satu nota bisa butuh beberapa pencarian barang).
  if (select count(*) from public.assistant_read_activity
      where kos_id = k.id and user_id = g.user_id and occurred_at > clock_timestamp() - interval '1 minute') >= 60 then
    return jsonb_build_object('ok', false, 'code', 'rate_limited', 'message', 'Terlalu banyak permintaan. Tunggu satu menit.');
  end if;

  -- Mulai sini fungsi resmi dipanggil sebagai pemilik (transaksi ini saja).
  perform prasara_private.assistant_act_as(g.user_id);

  -- Alat baca tahap 2 ---------------------------------------------------------------------------
  if p_tool = 'cari_produk' then
    v_q := nullif(btrim(p_args->>'cari'), '');
    v_lim := least(greatest(coalesce((p_args->>'batas')::int, 30), 1), 50);
    select coalesce(jsonb_agg(x order by x->>'nama'), '[]') into v_out from (
      select jsonb_build_object('id', p.id, 'nama', p.name, 'kode', p.sku, 'satuan_utama', p.base_unit,
        'stok', p.stock, 'stok_min', p.min_stock, 'modal_per_satuan_utama', p.cost,
        'kategori', (select name from public.product_categories where id = p.category_id),
        'paket', p.is_kit, 'titipan', p.consign_contact_id is not null,
        'satuan', (select jsonb_agg(jsonb_build_object('nama', u.name, 'isi', u.qty, 'harga_ecer', u.price_retail,
                     'harga_grosir', u.price_wholesale, 'barcode', u.barcode) order by u.sort) from public.product_units u where u.product_id = p.id),
        'barcode_tambahan', (select jsonb_agg(b.code) from public.product_barcodes b where b.product_id = p.id)) x
      from public.products p
      where p.kos_id = k.id and p.active
        and (v_q is null or p.name ilike '%' || v_q || '%' or p.sku ilike v_q || '%'
             or exists (select 1 from public.product_units u where u.product_id = p.id and u.barcode = v_q)
             or exists (select 1 from public.product_barcodes b where b.product_id = p.id and lower(b.code) = lower(v_q)))
        and (coalesce(p_args->>'kondisi', 'semua') = 'semua'
             or (p_args->>'kondisi' = 'habis' and p.stock <= 0 and not p.is_kit)
             or (p_args->>'kondisi' = 'menipis' and not p.is_kit and p.stock > 0 and p.min_stock > 0 and p.stock <= p.min_stock))
      order by p.name limit v_lim
    ) s;
    insert into public.assistant_read_activity(kos_id, user_id, source, action, outcome) values (k.id, g.user_id, g.client, 'cari_produk', 'ok');
    return jsonb_build_object('ok', true, 'mode', 'read', 'business_name', k.name, 'produk', v_out,
      'catatan', 'Stok & modal dalam satuan utama. Harga per satuan jual. Pakai id & nama satuan persis saat membuat draf.');
  end if;

  if p_tool = 'riwayat_stok' then
    v_from := coalesce((p_args->>'from')::date, v_today - 30); v_to := coalesce((p_args->>'to')::date, v_today);
    if v_from > v_to or v_to - v_from > 92 then
      return jsonb_build_object('ok', false, 'code', 'invalid_period', 'message', 'Periode maksimal 92 hari.');
    end if;
    if not exists (select 1 from public.products where id = (p_args->>'produk_id')::uuid and kos_id = k.id) then
      return jsonb_build_object('ok', false, 'code', 'tidak_ditemukan', 'message', 'Barang tidak ditemukan di bisnis ini.');
    end if;
    select coalesce(jsonb_agg(jsonb_build_object('waktu', m.created_at, 'jenis', m.kind, 'perubahan', m.delta, 'stok_sesudah', m.stock_after,
             'nilai', m.value, 'catatan', m.note) order by m.created_at desc), '[]') into v_out
      from (select * from public.stock_moves where kos_id = k.id and product_id = (p_args->>'produk_id')::uuid
              and (created_at at time zone 'Asia/Jakarta')::date between v_from and v_to order by created_at desc limit 80) m;
    insert into public.assistant_read_activity(kos_id, user_id, source, action, period_from, period_to, outcome)
    values (k.id, g.user_id, g.client, 'riwayat_stok', v_from, v_to, 'ok');
    return jsonb_build_object('ok', true, 'mode', 'read', 'from', v_from, 'to', v_to, 'riwayat', v_out,
      'catatan', 'Jenis: beli, jual, retur_jual, retur_beli, opname, rusak, kedaluwarsa, pakai, koreksi, awal, transfer. Maksimal 80 terbaru.');
  end if;

  if p_tool = 'kontak' then
    v_q := nullif(btrim(p_args->>'cari'), '');
    select coalesce(jsonb_agg(x order by (x->>'saldo')::numeric desc, x->>'nama'), '[]') into v_out from (
      select jsonb_build_object('id', c.id, 'nama', c.name, 'jenis', c.kind, 'hp', c.phone,
        'saldo', public.contact_balance(c.id), 'batas_kredit', c.credit_limit, 'tempo_hari', c.terms_days) x
      from public.contacts c
      where c.kos_id = k.id and c.archived_at is null
        and (p_args->>'jenis' is null or c.kind = p_args->>'jenis')
        and (v_q is null or c.name ilike '%' || v_q || '%' or c.phone ilike '%' || v_q || '%')
      order by c.name limit 40
    ) s;
    insert into public.assistant_read_activity(kos_id, user_id, source, action, outcome) values (k.id, g.user_id, g.client, 'kontak', 'ok');
    return jsonb_build_object('ok', true, 'mode', 'read', 'kontak', v_out,
      'catatan', 'saldo pelanggan = kasbon yang belum dibayar; saldo supplier = utang kita yang belum dibayar.');
  end if;

  if p_tool = 'penjualan' then
    v_from := (p_args->>'from')::date; v_to := (p_args->>'to')::date;
    if v_from is null or v_to is null or v_from > v_to or v_to > v_today or v_to - v_from > 400 then
      return jsonb_build_object('ok', false, 'code', 'invalid_period', 'message', 'Periode maksimal 400 hari, tanggal akhir paling lambat hari ini.');
    end if;
    r := case when k.business_type = 'retail' then public.retail_report(k.id, v_from, v_to) else public.svc_report(k.id, v_from, v_to) end;
    insert into public.assistant_read_activity(kos_id, user_id, source, action, period_from, period_to, outcome)
    values (k.id, g.user_id, g.client, 'penjualan', v_from, v_to, 'ok');
    return jsonb_build_object('ok', true, 'mode', 'read', 'business_name', k.name, 'from', v_from, 'to', v_to,
      'sumber', case when k.business_type = 'retail' then 'Laporan toko' else 'Laporan pesanan jasa' end,
      'catatan', 'Angka sama dengan laporan di aplikasi. Pendapatan tanpa PPN.', 'data', r);
  end if;

  if p_tool = 'saran_belanja' then
    r := public.reorder_suggest(k.id);
    insert into public.assistant_read_activity(kos_id, user_id, source, action, outcome) values (k.id, g.user_id, g.client, 'saran_belanja', 'ok');
    return jsonb_build_object('ok', true, 'mode', 'read', 'data', r,
      'catatan', 'Saran = rata-rata keluar 30 hari × (waktu tunggu + cakupan 14 hari) + stok minimum − stok − yang sudah dipesan. Periksa kas sebelum membeli.');
  end if;

  if p_tool = 'pendidikan' then
    select coalesce(jsonb_agg(jsonb_build_object('tagihan_id', b.id, 'nomor', b.number, 'judul', b.title, 'peserta', b.participant,
             'program', b.program, 'terbit', b.issue_on, 'jatuh_tempo', b.due, 'jumlah', b.amount, 'dibayar', b.paid,
             'sisa', b.balance, 'status', b.status) order by b.due nulls last, b.number), '[]') into v_out
      from (select * from public.edu_bill_rows(k.id) x where x.balance > 0 order by x.due nulls last limit 60) b;
    insert into public.assistant_read_activity(kos_id, user_id, source, action, outcome) values (k.id, g.user_id, g.client, 'pendidikan', 'ok');
    return jsonb_build_object('ok', true, 'mode', 'read', 'business_name', k.name,
      'ringkasan', public.edu_dashboard(k.id), 'tagihan_terbuka', v_out,
      'catatan', 'Tagihan terbuka maksimal 60, urut jatuh tempo. Nomor HP peserta tidak dikirim.');
  end if;

  -- Draf tahap 2 ----------------------------------------------------------------------------------
  if p_tool like 'draf\_%' then
    v_kind := substr(p_tool, 6);
    if not acc.allow_drafts then
      insert into public.assistant_read_activity(kos_id, user_id, source, action, outcome)
      values (k.id, g.user_id, g.client, 'pratinjau', 'not_allowed');
      return jsonb_build_object('ok', false, 'code', 'mode_baca_saja',
        'message', 'Pemilik belum menyalakan mode Pratinjau di PRASARA › Integrasi › Asisten Bisnis.');
    end if;
    begin
      d := prasara_private.assistant_draft_from_args(k, v_kind, coalesce(p_args, '{}'));
    exception when others then
      insert into public.assistant_read_activity(kos_id, user_id, source, action, outcome, detail)
      values (k.id, g.user_id, g.client, 'pratinjau', 'invalid_input', jsonb_build_object('jenis', v_kind));
      return jsonb_build_object('ok', false, 'code', 'invalid_input',
        'message', 'Format argumen tidak valid (tanggal YYYY-MM-DD, angka, atau id dari alat cari PRASARA).');
    end;
    d.business_id := k.id; d.user_id := g.user_id; d.client := g.client;
    v_key := coalesce(nullif(btrim(p_args->>'kunci'), ''),
                      md5(concat_ws('|', v_kind, d.date, d.amount, d.account, d.description, d.payload::text)));
    if length(v_key) > 80 then v_key := md5(v_key); end if;

    select * into e from prasara_private.assistant_drafts where business_id = k.id and client = g.client and idem_key = v_key;
    if e.id is not null then
      if (e.kind, e.date, e.account, e.description, e.payload) is distinct from (d.kind, d.date, d.account, d.description, d.payload)
         or (prasara_private.assistant_simple(e.kind) or e.kind in ('bayar_kontak', 'bayar_peserta')) and e.amount is distinct from d.amount then
        return jsonb_build_object('ok', false, 'code', 'kunci_dipakai', 'message', 'Kunci ini sudah dipakai untuk draf dengan isi berbeda. Gunakan kunci baru.');
      end if;
      v_check := prasara_private.assistant_draft_check(k, e, e.status = 'menunggu');
      insert into public.assistant_read_activity(kos_id, user_id, source, action, outcome, ref_id)
      values (k.id, g.user_id, g.client, 'pratinjau', 'draft_existing', e.id);
      v_out := prasara_private.assistant_draft_json(e) || jsonb_build_object('sudah_ada', true);
    else
      d.id := gen_random_uuid();
      v_check := prasara_private.assistant_draft_check(k, d, true);
      if not (v_check->>'ok')::boolean then
        insert into public.assistant_read_activity(kos_id, user_id, source, action, outcome, detail)
        values (k.id, g.user_id, g.client, 'pratinjau', 'invalid_input', jsonb_build_object('jenis', v_kind, 'problems', v_check->'problems'));
        return jsonb_build_object('ok', false, 'code', 'perlu_dilengkapi', 'problems', v_check->'problems', 'peringatan', v_check->'warnings',
          'message', 'Data belum lengkap atau tidak valid. Tanyakan ke pemilik, jangan menebak.');
      end if;
      if not prasara_private.assistant_simple(v_kind) and v_kind not in ('bayar_kontak', 'bayar_peserta') then
        d.amount := nullif((v_check->>'amount')::numeric, 0);
      end if;
      insert into prasara_private.assistant_drafts(id, business_id, user_id, client, kind, date, amount, account, category_id,
        description, idem_key, payload, title)
      values (d.id, k.id, g.user_id, g.client, d.kind, d.date, d.amount, d.account, null, d.description, v_key, d.payload, v_check->>'title')
      returning * into e;
      insert into public.assistant_read_activity(kos_id, user_id, source, action, outcome, ref_id, detail)
      values (k.id, g.user_id, g.client, 'pratinjau', 'draft_created', e.id,
              jsonb_build_object('jenis', v_kind, 'jumlah', e.amount, 'tanggal', e.date, 'judul', e.title));
      v_out := prasara_private.assistant_draft_json(e) || jsonb_build_object('sudah_ada', false);
    end if;
    return jsonb_build_object('ok', true, 'mode', 'preview', 'business_name', k.name, 'tersimpan_di_pembukuan', false,
      'draf', v_out, 'judul', v_check->'title', 'rincian', v_check->'rows', 'baris', v_check->'items',
      'dampak', v_check->'effect', 'jurnal', v_check->'journal', 'total', v_check->'amount',
      'peringatan', v_check->'warnings', 'kemungkinan_dobel', v_check->'duplicates',
      'masalah_saat_ini', case when e.status = 'menunggu' and not (v_check->>'ok')::boolean then v_check->'problems' end,
      'langkah_berikutnya', 'Belum tercatat. Minta pemilik membuka tautan draf lalu menekan Simpan di PRASARA.');
  end if;

  raise exception 'Alat tidak dikenal' using errcode = '22023';
end $$;

-- 9. Pemilik membuka draf (sesi pemilik).
create function public.assistant_draft_get(p_id uuid)
returns jsonb language plpgsql security definer set search_path = pg_catalog, public
as $$
declare d prasara_private.assistant_drafts; k public.kos;
begin
  select * into d from prasara_private.assistant_drafts where id = p_id and user_id = auth.uid();
  if d.id is null then raise exception 'Draf tidak ditemukan' using errcode = '42501'; end if;
  if prasara_private.assistant_simple(d.kind) then
    return prasara_private.assistant_draft_get_v1(p_id) || jsonb_build_object('judul', d.title, 'isi', d.payload);
  end if;
  k := prasara_private.assistant_owner(d.business_id);
  return prasara_private.assistant_draft_json(d) || jsonb_build_object(
    'business_name', k.name,
    'check', case when d.status = 'menunggu' and d.expires_at > clock_timestamp() and k.closed_at is null
                  then prasara_private.assistant_draft_check(k, d, true) end);
end $$;

-- 10. Pemilik menyimpan / menolak draf (sesi pemilik) lewat fungsi resmi; jenis lama = jalur tahap 1.
create function public.assistant_draft_decide(p_id uuid, p_action text, p_category uuid default null)
returns jsonb language plpgsql security definer set search_path = pg_catalog, public
as $$
declare
  d prasara_private.assistant_drafts;
  k public.kos;
  v_check jsonb; r jsonb; v_ref uuid; v_journal jsonb; v_lines int; v_balanced boolean; v_amount numeric;
begin
  if p_action is null or p_action not in ('simpan', 'tolak') then
    raise exception 'Tindakan harus simpan atau tolak' using errcode = '22023';
  end if;
  select * into d from prasara_private.assistant_drafts where id = p_id and user_id = auth.uid();
  if d.id is null then raise exception 'Draf tidak ditemukan' using errcode = '42501'; end if;
  if prasara_private.assistant_simple(d.kind) then
    return prasara_private.assistant_draft_decide_v1(p_id, p_action, p_category);
  end if;
  k := prasara_private.assistant_owner(d.business_id);
  perform pg_advisory_xact_lock(hashtextextended('assistant_read:' || k.id, 0));
  select * into d from prasara_private.assistant_drafts where id = p_id for update;

  if d.status = 'disimpan' and p_action = 'simpan' then
    return jsonb_build_object('ok', true, 'sudah_disimpan', true, 'ref_table', d.ref_table, 'ref_id', d.ref_id);
  end if;
  if d.status <> 'menunggu' then raise exception 'Draf ini sudah diputuskan (%).', d.status using errcode = '22023'; end if;
  if p_action = 'tolak' then
    update prasara_private.assistant_drafts set status = 'ditolak', decided_at = clock_timestamp() where id = d.id;
    insert into public.assistant_read_activity(kos_id, user_id, source, action, outcome, ref_id)
    values (k.id, auth.uid(), 'prasara', 'tolak_draf', 'rejected', d.id);
    return jsonb_build_object('ok', true, 'status', 'ditolak');
  end if;
  if d.expires_at <= clock_timestamp() then
    raise exception 'Draf sudah kedaluwarsa. Minta asisten membuat pratinjau baru.' using errcode = '22023';
  end if;
  if not prasara_private.assistant_available(k) or not exists (
    select 1 from public.assistant_read_access where kos_id = k.id and user_id = auth.uid() and revoked_at is null and allow_drafts
  ) or not (prasara_private.assistant_caps(k) @> array['draf_' || d.kind]) then
    raise exception 'Mode Pratinjau Asisten Bisnis atau modul terkait sedang nonaktif.' using errcode = '42501';
  end if;
  -- Pemeriksaan ulang tanpa uji coba; eksekusi sungguhan di bawah memberi galat yang sama bila gagal.
  v_check := prasara_private.assistant_draft_check(k, d, false);
  if not (v_check->>'ok')::boolean then
    raise exception '%', (select string_agg(p->>'message', ' ') from jsonb_array_elements(v_check->'problems') p) using errcode = '22023';
  end if;

  r := prasara_private.assistant_exec(k.id, d);
  v_ref := (r->>'ref_id')::uuid;
  perform public.acct_sync_internal(k.id);
  v_journal := prasara_private.assistant_journal(k.id, v_ref);
  select count(*), coalesce(sum(debit) = sum(credit), true) into v_lines, v_balanced
    from public.acct_lines l
   where l.kos_id = k.id and v_ref is not null
     and (l.source_id = v_ref or l.source_id in (select m.id from public.stock_moves m where m.kos_id = k.id and m.ref_id = v_ref));
  v_amount := coalesce(case d.kind when 'penjualan' then (r->'hasil'->>'total')::numeric
                                    when 'pembelian' then coalesce((r->'hasil'->>'order_total')::numeric, (r->'hasil'->>'total')::numeric) end, d.amount);

  update prasara_private.assistant_drafts
     set status = 'disimpan', decided_at = clock_timestamp(), ref_table = r->>'ref_table', ref_id = v_ref, amount = nullif(v_amount, 0)
   where id = d.id;
  insert into public.assistant_read_activity(kos_id, user_id, source, action, outcome, ref_id, detail)
  values (k.id, auth.uid(), 'prasara', 'simpan_draf', 'saved', d.id,
          jsonb_build_object('jenis', d.kind, 'jumlah', v_amount, 'tanggal', d.date, 'akun', d.account, 'judul', d.title,
                             'ref_table', r->>'ref_table', 'ref_id', v_ref, 'klien', d.client, 'hasil', r->'hasil',
                             'jurnal_baris', v_lines, 'jurnal_seimbang', v_balanced));
  return jsonb_build_object('ok', true, 'status', 'disimpan', 'ref_table', r->>'ref_table', 'ref_id', v_ref,
                            'hasil', r->'hasil', 'jurnal', v_journal, 'jurnal_baris', v_lines, 'jurnal_seimbang', v_balanced);
end $$;

-- 11. Status halaman Integrasi: + daftar kemampuan bisnis ini.
create or replace function public.assistant_read_status(p_kos uuid)
returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public
as $$
declare k public.kos := prasara_private.assistant_owner(p_kos);
begin
  return jsonb_build_object(
    'available', prasara_private.assistant_available(k),
    'enabled', exists (select 1 from public.assistant_read_access
      where kos_id = k.id and user_id = auth.uid() and revoked_at is null),
    'allow_drafts', coalesce((select allow_drafts from public.assistant_read_access
      where kos_id = k.id and user_id = auth.uid() and revoked_at is null), false),
    'mode', 'read',
    'tools', to_jsonb(prasara_private.assistant_caps(k)),
    'connections', coalesce((
      select jsonb_object_agg(g.client, jsonb_build_object('connected_at', g.connected_at,
               'active', g.expires_at > clock_timestamp() or g.refresh_expires_at > clock_timestamp()))
      from prasara_private.assistant_chatgpt_grants g join public.assistant_read_access a on a.kos_id = g.business_id
      where g.business_id = k.id and g.user_id = auth.uid() and g.token_hash is not null
        and a.user_id = g.user_id and a.enabled_at = g.enabled_at and a.revoked_at is null
    ), '{}'::jsonb),
    'drafts', coalesce((
      select jsonb_agg(prasara_private.assistant_draft_json(d) order by d.created_at desc) from (
        select * from prasara_private.assistant_drafts
        where business_id = k.id and user_id = auth.uid() order by created_at desc limit 30
      ) d
    ), '[]'::jsonb),
    'activity', coalesce((
      select jsonb_agg(to_jsonb(a) order by a.occurred_at desc) from (
        select id, occurred_at, source, action, period_from, period_to, outcome, detail, ref_id
        from public.assistant_read_activity
        where kos_id = k.id and user_id = auth.uid()
        order by occurred_at desc, id desc limit 30
      ) a
    ), '[]'::jsonb)
  );
end $$;

revoke all on function public.assistant_mcp_call(text, text, jsonb), public.assistant_draft_get(uuid),
  public.assistant_draft_decide(uuid, text, uuid) from public, anon, authenticated;
grant execute on function public.assistant_draft_get(uuid), public.assistant_draft_decide(uuid, text, uuid) to authenticated;
grant execute on function public.assistant_mcp_call(text, text, jsonb) to anon;
