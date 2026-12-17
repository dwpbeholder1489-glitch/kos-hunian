\set ON_ERROR_STOP on
DO $$ BEGIN IF current_database()<>'prasara_b2_test' OR current_setting('application_name')<>'prasara_b2_disposable' OR inet_server_addr() IS NOT NULL THEN RAISE EXCEPTION 'Not isolated'; END IF; END $$;
BEGIN;
CREATE SCHEMA auth;
CREATE ROLE authenticated NOLOGIN;
CREATE ROLE anon NOLOGIN;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('test.uid',true),'')::uuid $$;
CREATE TABLE kos(id uuid PRIMARY KEY, owner_id uuid, closed_at timestamptz, setup_status text, profile jsonb);
CREATE TABLE branches(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),kos_id uuid,name text,kind text,is_main boolean,active boolean DEFAULT true);
CREATE TABLE member_locations(kos_id uuid,user_id uuid,branch_id uuid);
CREATE FUNCTION member_can(k uuid,p text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_catalog AS $$SELECT EXISTS(SELECT 1 FROM kos WHERE id=k AND owner_id=auth.uid())$$;
CREATE FUNCTION member_in(p text,k uuid) RETURNS boolean LANGUAGE sql STABLE AS $$SELECT member_can(k,p)$$;
CREATE FUNCTION approval_needed(uuid,text) RETURNS boolean LANGUAGE sql AS $$SELECT false$$;
CREATE FUNCTION actor_email() RETURNS text LANGUAGE sql AS $$SELECT 'synthetic-owner@example.invalid'::text$$;
CREATE FUNCTION loc_multi(uuid) RETURNS boolean LANGUAGE sql AS $$SELECT false$$;
CREATE FUNCTION stock_reserved_at(uuid,uuid) RETURNS numeric LANGUAGE sql AS $$SELECT 0::numeric$$;
CREATE FUNCTION stock_held_at(uuid,uuid) RETURNS numeric LANGUAGE sql AS $$SELECT 0::numeric$$;
CREATE FUNCTION contact_balance(uuid) RETURNS numeric LANGUAGE sql AS $$SELECT 0::numeric$$;
CREATE FUNCTION serial_ev(text,text) RETURNS jsonb LANGUAGE sql AS $$SELECT '[]'::jsonb$$;
CREATE TABLE products(id uuid PRIMARY KEY,kos_id uuid,name text,stock numeric NOT NULL,cost numeric NOT NULL,track_expiry boolean DEFAULT false,is_kit boolean DEFAULT false,consign_contact_id uuid);
CREATE TABLE product_units(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),kos_id uuid,product_id uuid REFERENCES products,name text,qty numeric);
CREATE TABLE stock_levels(product_id uuid REFERENCES products,branch_id uuid REFERENCES branches,kos_id uuid,qty numeric NOT NULL,PRIMARY KEY(product_id,branch_id));
CREATE TABLE stock_moves(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),kos_id uuid,product_id uuid REFERENCES products,kind text CHECK(kind IN ('awal','opname','rusak','kedaluwarsa','koreksi','jual','beli','retur_jual','retur_beli','batal','transfer','pakai','titip','titip_kembali')),delta numeric NOT NULL,stock_after numeric NOT NULL,value numeric NOT NULL DEFAULT 0,note text,ref_id uuid,created_by uuid DEFAULT auth.uid(),created_at timestamptz DEFAULT now(),branch_id uuid,purchase_line_id uuid,receipt_detail jsonb);
CREATE TABLE stock_batches(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),kos_id uuid,product_id uuid,branch_id uuid,lot text,expiry date,qty numeric,received_qty numeric,received_at timestamptz DEFAULT now(),ref_id uuid,note text);
CREATE TABLE sales(id uuid PRIMARY KEY,kos_id uuid,number text,sale_date date,sold_at timestamptz DEFAULT now(),status text,cost_total numeric,total numeric,tax_amount numeric DEFAULT 0,amt_tunai numeric DEFAULT 0,amt_transfer numeric DEFAULT 0,amt_kasbon numeric DEFAULT 0,amt_nota numeric DEFAULT 0,branch_id uuid,void_reason text,voided_at timestamptz);
CREATE TABLE sale_lines(id uuid PRIMARY KEY,kos_id uuid,sale_id uuid REFERENCES sales,product_id uuid REFERENCES products,name text,unit text,unit_qty numeric,qty numeric,price numeric,cost numeric,line_total numeric);
CREATE TABLE sale_line_parts(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),sale_id uuid,sale_line_id uuid,product_id uuid,base_qty numeric,cost numeric,value numeric);
CREATE TABLE sale_returns(id uuid PRIMARY KEY,kos_id uuid,sale_id uuid,return_date date,number text,total numeric,tax_amount numeric,refund_method text,cost_total numeric);
CREATE TABLE purchases(id uuid PRIMARY KEY,kos_id uuid,number text,purchase_date date,branch_id uuid,status text,total numeric,pay_method text,note text,void_reason text,voided_at timestamptz,contact_id uuid);
CREATE TABLE purchase_lines(id uuid PRIMARY KEY,kos_id uuid,purchase_id uuid REFERENCES purchases,product_id uuid REFERENCES products,unit text,unit_qty numeric,qty numeric,qty_received numeric,price numeric,line_total numeric);
CREATE TABLE purchase_returns(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),kos_id uuid,purchase_id uuid);
CREATE TABLE supplier_invoices(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),kos_id uuid,purchase_id uuid,status text,void_reason text,voided_at timestamptz);
CREATE TABLE product_serials(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),sale_id uuid,sale_line_id uuid,status text,contact_id uuid,sold_date date,warranty_until date,log jsonb DEFAULT '[]');
CREATE TABLE stock_opening_corrections(id uuid PRIMARY KEY,kos_id uuid,entry_date date,opening_id uuid,opname_id uuid,value numeric);
CREATE TABLE contacts(id uuid PRIMARY KEY,name text);
CREATE TABLE debt_payments(id uuid PRIMARY KEY,kos_id uuid,date date,kind text,contact_id uuid,account text,amount numeric,status text);
CREATE TABLE acct_accounts(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),kos_id uuid,code text,name text,type text,sys_key text,active boolean DEFAULT true,UNIQUE(kos_id,code),UNIQUE(kos_id,sys_key));
CREATE TABLE acct_entries(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),kos_id uuid,number text,entry_date date,description text,kind text,source_type text,source_id uuid,created_by text,created_at timestamptz DEFAULT now(),UNIQUE(kos_id,number));
CREATE TABLE acct_lines(id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,entry_id uuid REFERENCES acct_entries,kos_id uuid,account_id uuid REFERENCES acct_accounts,debit numeric,credit numeric,source_type text,source_id uuid,memo text);
CREATE TABLE acct_periods(kos_id uuid,month date,closed_at timestamptz,PRIMARY KEY(kos_id,month));
CREATE TABLE config_history(id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,kos_id uuid,actor text,action text,target text,before jsonb,after jsonb,reason text,risk text,approved_by text);
-- Synthetic stand-ins above: auth, membership, approval, reservation and serial helpers.

-- Production function definitions; acct_desired limited to relevant retail branches.
CREATE OR REPLACE FUNCTION public.acct_sync(p_kos uuid)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if not member_in('finance', p_kos) then raise exception 'Tidak punya akses keuangan'; end if;
  return acct_sync_internal(p_kos);
end $function$;

CREATE OR REPLACE FUNCTION public.acct_sync_internal(p_kos uuid)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare r record; v_entry uuid; v_date date; v_today date := (now() at time zone 'Asia/Jakarta')::date; n int := 0; v_first boolean;
begin
  if exists (select 1 from kos where id = p_kos and closed_at is not null) then return 0; end if;
  perform acct_ensure(p_kos);
  perform pg_advisory_xact_lock(hashtext('acct:' || p_kos::text));
  for r in
    with d as (select source_type, source_id, max(src_date) as src_date, max(descr) as descr, sys_key, round(sum(amount), 2) as amt
               from acct_desired(p_kos) group by source_type, source_id, sys_key),
    p as (select l.source_type, l.source_id, a.sys_key, round(sum(l.debit - l.credit), 2) as amt
          from acct_lines l join acct_accounts a on a.id = l.account_id
          where l.kos_id = p_kos and l.source_type is not null group by l.source_type, l.source_id, a.sys_key),
    diff as (select coalesce(d.source_type, p.source_type) st, coalesce(d.source_id, p.source_id) sid, coalesce(d.sys_key, p.sys_key) k,
                    coalesce(d.amt, 0) - coalesce(p.amt, 0) delta, d.src_date, d.descr
             from d full join p on p.source_type = d.source_type and p.source_id = d.source_id and p.sys_key = d.sys_key)
    select st, sid, max(src_date) src_date, max(descr) descr, jsonb_agg(jsonb_build_object('k', k, 'v', delta)) lines
    from diff where delta <> 0 group by st, sid
  loop
    v_first := not exists (select 1 from acct_lines where kos_id = p_kos and source_type = r.st and source_id = r.sid);
    v_date := case when v_first and r.src_date is not null and not acct_period_closed(p_kos, r.src_date) then r.src_date else v_today end;
    insert into acct_entries(kos_id, number, entry_date, description, kind, source_type, source_id, created_by)
    values (p_kos, acct_next_number(p_kos, v_date), v_date,
            case when v_first then coalesce(r.descr, r.st)
                 when r.descr is null then 'Pembalikan: ' || coalesce((select description from acct_entries where kos_id = p_kos and source_type = r.st and source_id = r.sid and kind = 'posting' order by created_at limit 1), r.st) || ' (dibatalkan/dihapus)'
                 else 'Koreksi: ' || r.descr || ' (diubah)' end,
            case when v_first then 'posting' else 'koreksi' end, r.st, r.sid, 'sistem')
    returning id into v_entry;
    insert into acct_lines(entry_id, kos_id, account_id, debit, credit, source_type, source_id)
    select v_entry, p_kos, a.id, greatest((x->>'v')::numeric, 0), greatest(-(x->>'v')::numeric, 0), r.st, r.sid
    from jsonb_array_elements(r.lines) x join acct_accounts a on a.kos_id = p_kos and a.sys_key = x->>'k';
    if (select sum(debit) - sum(credit) from acct_lines where entry_id = v_entry) <> 0 then raise exception 'Jurnal tidak seimbang untuk % %', r.st, r.sid; end if;
    n := n + 1;
  end loop;
  return n;
end $function$;

CREATE OR REPLACE FUNCTION public.stock_moves_batch()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_track boolean; v_left numeric; b stock_batches; v_take numeric; v_out jsonb := '[]'; v_in jsonb; x jsonb; v_target uuid;
begin
  select track_expiry into v_track from products where id = new.product_id;
  if not coalesce(v_track, false) or new.delta = 0 then return null; end if;
  if new.delta < 0 then
    v_left := -new.delta;
    v_target := nullif(current_setting('prasara.batch_target', true), '')::uuid;
    for b in select * from stock_batches where product_id = new.product_id and branch_id = new.branch_id and qty > 0
             order by (id = v_target) desc, expiry nulls last, received_at for update loop
      exit when v_left <= 0;
      v_take := least(b.qty, v_left);
      update stock_batches set qty = qty - v_take where id = b.id;
      v_out := v_out || jsonb_build_array(jsonb_build_object('lot', b.lot, 'expiry', b.expiry, 'qty', v_take));
      v_left := v_left - v_take;
    end loop;
    -- mutasi: catat batch yang keluar untuk dipasangkan di lokasi tujuan
    if new.kind = 'transfer' then perform set_config('prasara.batch_out', v_out::text, true); end if;
    return null;
  end if;
  -- masuk
  v_in := nullif(current_setting('prasara.batch', true), '')::jsonb;
  if new.kind = 'transfer' and nullif(current_setting('prasara.batch_out', true), '') is not null then
    v_left := new.delta;
    for x in select * from jsonb_array_elements(current_setting('prasara.batch_out', true)::jsonb) loop
      exit when v_left <= 0;
      v_take := least((x->>'qty')::numeric, v_left);
      insert into stock_batches(kos_id, product_id, branch_id, lot, expiry, qty, received_qty, ref_id, note)
      values (new.kos_id, new.product_id, new.branch_id, x->>'lot', nullif(x->>'expiry', '')::date, v_take, v_take, new.ref_id, new.note);
      v_left := v_left - v_take;
    end loop;
    perform set_config('prasara.batch_out', '', true);
    if v_left > 0 then
      insert into stock_batches(kos_id, product_id, branch_id, qty, received_qty, ref_id, note) values (new.kos_id, new.product_id, new.branch_id, v_left, v_left, new.ref_id, new.note);
    end if;
  elsif v_in is not null and (nullif(v_in->>'expiry', '') is not null or nullif(v_in->>'lot', '') is not null or new.kind in ('beli', 'awal')) then
    insert into stock_batches(kos_id, product_id, branch_id, lot, expiry, qty, received_qty, ref_id, note)
    values (new.kos_id, new.product_id, new.branch_id, nullif(trim(coalesce(v_in->>'lot', '')), ''), nullif(v_in->>'expiry', '')::date, new.delta, new.delta, new.ref_id, new.note);
  elsif new.kind = 'beli' then
    insert into stock_batches(kos_id, product_id, branch_id, qty, received_qty, ref_id, note) values (new.kos_id, new.product_id, new.branch_id, new.delta, new.delta, new.ref_id, new.note);
  else
    -- retur/batal/koreksi/opname lebih: kembali ke batch terbaru di lokasi ini
    select * into b from stock_batches where product_id = new.product_id and branch_id = new.branch_id order by received_at desc limit 1 for update;
    if b.id is not null then update stock_batches set qty = qty + new.delta where id = b.id;
    else insert into stock_batches(kos_id, product_id, branch_id, qty, received_qty, ref_id, note) values (new.kos_id, new.product_id, new.branch_id, new.delta, new.delta, new.ref_id, new.note); end if;
  end if;
  perform set_config('prasara.batch', '', true);
  return null;
end $function$;

CREATE OR REPLACE FUNCTION public.stock_moves_loc()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if new.branch_id is null then
    new.branch_id := coalesce(
      (select branch_id from sales where id = new.ref_id),
      (select s.branch_id from sale_returns r join sales s on s.id = r.sale_id where r.id = new.ref_id),
      (select branch_id from purchases where id = new.ref_id),
      (select b.branch_id from purchase_returns r join purchases b on b.id = r.purchase_id where r.id = new.ref_id),
      stock_loc(new.kos_id), branch_main_ensure(new.kos_id));
  end if;
  insert into stock_levels(product_id, branch_id, kos_id, qty) values (new.product_id, new.branch_id, new.kos_id, new.delta)
  on conflict (product_id, branch_id) do update set qty = stock_levels.qty + excluded.qty;
  return new;
end $function$;

CREATE OR REPLACE FUNCTION public.stock_moves_policy()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_mode text; v_after numeric; v_res numeric; v_held numeric; p products; v_b uuid;
begin
  if new.kind <> 'jual' or new.delta >= 0 then return new; end if;
  if coalesce(current_setting('prasara.offline_ok', true), '') = '1' then return new; end if;
  select profile->>'stock_policy' into v_mode from kos where id = new.kos_id;
  if coalesce(v_mode, 'izinkan') <> 'tolak' then return new; end if;
  select * into p from products where id = new.product_id;
  if loc_multi(new.kos_id) and new.branch_id is not null then
    v_b := new.branch_id;
    v_after := coalesce((select qty from stock_levels where product_id = new.product_id and branch_id = new.branch_id), 0);   -- sudah termasuk gerak ini
  else
    v_b := null;
    v_after := new.stock_after;
  end if;
  if v_after < -0.0005 then
    raise exception 'STOK_KURANG: Stok % % tinggal % %, tidak cukup. Catat dulu barang masuk/mutasi, atau ubah aturan stok minus di Pengaturan.',
      p.name, case when v_b is not null then 'di lokasi ini' else '' end, trim(to_char(v_after - new.delta, 'FM999999990.###'), '.'), p.base_unit;
  end if;
  v_res := stock_reserved_at(p.id, v_b);
  v_held := stock_held_at(p.id, v_b);
  if v_after - v_res - v_held < -0.0005 then
    raise exception 'STOK_KURANG: Stok % tinggal % %, tetapi % % sedang % — yang bisa dijual hanya % %. Kirim dulu pesanan grosir/putuskan barang ditahan, atau ubah aturan stok minus di Pengaturan.',
      p.name, trim(to_char(v_after - new.delta, 'FM999999990.###'), '.'), p.base_unit,
      trim(to_char(v_res + v_held, 'FM999999990.###'), '.'), p.base_unit,
      concat_ws(' & ', case when v_res > 0 then 'dipesan pelanggan grosir' end, case when v_held > 0 then 'ditahan (rusak/karantina)' end),
      trim(to_char(greatest(v_after - new.delta - v_res - v_held, 0), 'FM999999990.###'), '.'), p.base_unit;
  end if;
  return new;
end $function$;

CREATE OR REPLACE FUNCTION public.acct_immutable()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
begin raise exception 'Jurnal yang sudah diposting tidak bisa diubah atau dihapus. Gunakan jurnal koreksi.'; end $function$;

CREATE OR REPLACE FUNCTION public.acct_next_number(p_kos uuid, p_date date)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare n int;
begin
  select count(*) + 1 into n from acct_entries where kos_id = p_kos and number like 'JRN-' || to_char(p_date, 'YYMM') || '-%';
  return 'JRN-' || to_char(p_date, 'YYMM') || '-' || lpad(n::text, 4, '0');
end $function$;

CREATE OR REPLACE FUNCTION public.acct_period_closed(p_kos uuid, p_date date)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select exists (select 1 from acct_periods where kos_id = p_kos and month = date_trunc('month', p_date)::date and closed_at is not null);
$function$;

CREATE OR REPLACE FUNCTION public.config_log(p_kos uuid, p_action text, p_target text, p_before jsonb, p_after jsonb, p_reason text, p_risk text, p_approved_by text)
 RETURNS void
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  insert into config_history(kos_id, actor, action, target, before, after, reason, risk, approved_by)
  values (p_kos, actor_email(), p_action, p_target, p_before, p_after, nullif(trim(coalesce(p_reason, '')), ''), p_risk, p_approved_by);
$function$;

CREATE OR REPLACE FUNCTION public.kos_open_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_kos uuid := coalesce(case when tg_op = 'DELETE' then null else new.kos_id end, old.kos_id); v_closed timestamptz; v_setup text;
begin
  if auth.uid() is not null then
    select closed_at, setup_status into v_closed, v_setup from kos where id = v_kos;
    if v_closed is not null then
      raise exception 'Bisnis ini sudah ditutup (arsip hanya-baca). Pemilik bisa membukanya kembali di Pengaturan.';
    end if;
    if v_setup is not null and v_setup <> 'active' and coalesce(current_setting('prasara.setup_ok', true), '') <> '1'
       and tg_table_name not in ('setup_items', 'bb_workspace', 'bb_objects', 'bb_fields', 'bb_statuses', 'bb_transitions', 'bb_reports', 'public_pages', 'branches', 'cf_fields', 'expense_categories', 'workflow_rules', 'workflow_versions', 'workflow_reco_decisions') then
      raise exception 'Bisnis ini masih draf. Selesaikan dan aktifkan di Pusat Konfirmasi terlebih dahulu.';
    end if;
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $function$;

CREATE OR REPLACE FUNCTION public.acct_ensure(p_kos uuid)
 RETURNS void
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  insert into acct_accounts(kos_id, code, name, type, sys_key)
  select p_kos, a.code, a.name, a.type, a.k from (values
    ('1-1100', 'Kas', 'aset', 'kas'),
    ('1-1200', 'Bank', 'aset', 'bank'),
    ('1-1300', 'Piutang usaha (kasbon)', 'aset', 'piutang'),
    ('1-1400', 'Persediaan barang', 'aset', 'persediaan'),
    ('1-2000', 'Aset tetap & investasi', 'aset', 'aset_tetap'),
    ('2-1100', 'Utang usaha (supplier)', 'kewajiban', 'utang'),
    ('2-1200', 'Pinjaman', 'kewajiban', 'pinjaman'),
    ('3-1000', 'Modal pemilik', 'ekuitas', 'modal'),
    ('3-2000', 'Prive (diambil pemilik)', 'ekuitas', 'prive'),
    ('3-3000', 'Ekuitas saldo awal', 'ekuitas', 'saldo_awal'),
    ('4-1000', 'Penjualan', 'pendapatan', 'penjualan'),
    ('4-1100', 'Retur penjualan', 'pendapatan', 'retur_penjualan'),
    ('4-2000', 'Pendapatan sewa & tagihan', 'pendapatan', 'pendapatan_sewa'),
    ('4-9000', 'Pendapatan lain', 'pendapatan', 'pendapatan_lain'),
    ('5-1000', 'Harga pokok penjualan (HPP)', 'beban', 'hpp'),
    ('5-2000', 'Selisih & kerusakan persediaan', 'beban', 'selisih_persediaan'),
    ('6-1000', 'Beban operasional', 'beban', 'beban_operasional'),
    ('6-9000', 'Beban non-operasional', 'beban', 'beban_lain'),
    ('1-1310', 'Piutang pelanggan jasa', 'aset', 'piutang_jasa'),
    ('2-1300', 'Uang muka pelanggan', 'kewajiban', 'uang_muka'),
    ('4-3000', 'Pendapatan jasa', 'pendapatan', 'pendapatan_jasa'),
    ('5-3000', 'Pemakaian bahan', 'beban', 'beban_bahan'),
    ('2-1400', 'Deposit penghuni', 'kewajiban', 'deposit_penghuni'),
    ('2-1500', 'PPN keluaran', 'kewajiban', 'ppn_keluaran'),
    ('1-2900', 'Akumulasi penyusutan aset', 'aset', 'akum_penyusutan'),
    ('6-2000', 'Beban penyusutan', 'beban', 'beban_penyusutan'),
    ('6-3000', 'Beban bunga pinjaman', 'beban', 'beban_bunga'),
    ('2-1800', 'Utang pajak penghasilan (PPh)', 'kewajiban', 'utang_pph'),
    ('7-1000', 'Beban pajak penghasilan (PPh final)', 'beban', 'beban_pph'),
    ('1-1500', 'PPN masukan', 'aset', 'ppn_masukan'),
    ('5-2100', 'Selisih harga pembelian', 'beban', 'selisih_beli'),
    ('2-1600', 'Titipan konsinyasi (belum terjual)', 'kewajiban', 'titipan'),
    ('2-1700', 'Nota kredit pelanggan', 'kewajiban', 'nota_kredit')
  ) a(code, name, type, k)
  on conflict do nothing;
$function$;

CREATE OR REPLACE FUNCTION public.branch_main_ensure(p_kos uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v uuid;
begin
  select id into v from branches where kos_id = p_kos and is_main;
  if v is null then
    insert into branches(kos_id, name, kind, is_main) values (p_kos, 'Lokasi utama', 'cabang', true)
    on conflict do nothing returning id into v;
    if v is null then select id into v from branches where kos_id = p_kos and is_main; end if;
  end if;
  return v;
end $function$;

CREATE OR REPLACE FUNCTION public.consign_moves_guard()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
declare v uuid;
begin
  select consign_contact_id into v from products where id = new.product_id;
  if v is not null and new.kind in ('awal', 'beli', 'retur_beli', 'pakai') then
    raise exception 'Barang titipan tidak dicatat lewat Belanja atau stok awal. Pakai Konsinyasi › Terima titipan / Kembalikan.';
  end if;
  if v is null and new.kind in ('titip', 'titip_kembali') then raise exception 'Barang ini bukan barang titipan'; end if;
  return new;
end $function$;

CREATE OR REPLACE FUNCTION public.kit_moves_guard()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
begin
  if exists (select 1 from products where id = new.product_id and is_kit) then
    raise exception 'Barang paket tidak punya stok sendiri — stoknya diambil dari barang komponennya. Ubah stok komponennya.';
  end if;
  return new;
end $function$;

CREATE OR REPLACE FUNCTION public.stock_loc(p_kos uuid)
 RETURNS uuid
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select coalesce(
    (select b.id from branches b where b.kos_id = p_kos and b.active and b.id::text = nullif(current_setting('prasara.branch', true), '')),
    (select m.branch_id from member_locations m join branches b on b.id = m.branch_id and b.active where m.kos_id = p_kos and m.user_id = auth.uid()),
    (select id from branches where kos_id = p_kos and is_main));
$function$;

CREATE OR REPLACE FUNCTION public.purchase_void(p_purchase uuid, p_reason text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare b purchases; l purchase_lines; p products; v_base numeric; v_rest numeric; v_cost numeric;
begin
  select * into b from purchases where id = p_purchase for update;
  if b.id is null or not member_in('stock', b.kos_id) then raise exception 'Belanja tidak ditemukan'; end if;
  if approval_needed(b.kos_id, 'batal_belanja') then raise exception 'PERLU_PERSETUJUAN: Tindakan ini perlu persetujuan pemilik. Kirim permintaan dari aplikasi.'; end if;
  if b.status = 'batal' then raise exception 'Belanja sudah dibatalkan'; end if;
  if exists (select 1 from purchase_returns where purchase_id = b.id) then raise exception 'Belanja ini sudah punya retur ke supplier, jadi tidak bisa dibatalkan. Retur sisa barangnya bila perlu.'; end if;
  if coalesce(trim(p_reason), '') = '' then raise exception 'Isi alasan pembatalan'; end if;
  if exists (select 1 from supplier_invoices where purchase_id = b.id and status = 'diposting') then
    raise exception 'Belanja ini sudah punya faktur supplier yang diposting. Batalkan fakturnya dulu (Belanja › Faktur supplier).';
  end if;
  update supplier_invoices set status = 'batal', void_reason = 'Belanja dibatalkan', voided_at = now() where purchase_id = b.id and status = 'draf';
  for l in select * from purchase_lines where purchase_id = b.id and qty_received > 0 loop
    select * into p from products where id = l.product_id for update;
    v_base := round(l.qty_received * l.unit_qty, 3);
    v_rest := p.stock - v_base;
    v_cost := case when v_rest > 0 then (p.stock * p.cost - l.line_total) / v_rest else p.cost end;
    if v_cost is null or v_cost < 0 then v_cost := p.cost; end if;
    update products set stock = v_rest, cost = round(v_cost, 2) where id = p.id;
    insert into stock_moves(kos_id, product_id, kind, delta, stock_after, value, ref_id, note)
    values (b.kos_id, p.id, 'batal', -v_base, v_rest, -l.line_total, b.id, 'Batal ' || b.number);
  end loop;
  update purchases set status = 'batal', void_reason = trim(p_reason), voided_at = now() where id = b.id;
end $function$;

CREATE OR REPLACE FUNCTION public.sale_void(p_sale uuid, p_reason text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare s sales; l sale_lines; v_stock numeric; pt sale_line_parts;
begin
  select * into s from sales where id = p_sale for update;
  if s.id is null or not member_in('finance', s.kos_id) then raise exception 'Transaksi tidak ditemukan'; end if;
  if approval_needed(s.kos_id, 'batal_penjualan') then raise exception 'PERLU_PERSETUJUAN: Tindakan ini perlu persetujuan pemilik. Kirim permintaan dari aplikasi.'; end if;
  if s.status = 'batal' then raise exception 'Transaksi sudah dibatalkan'; end if;
  if exists (select 1 from sale_returns where sale_id = s.id) then raise exception 'Penjualan ini sudah ada retur; pakai Retur untuk sisa barangnya'; end if;
  if coalesce(trim(p_reason), '') = '' then raise exception 'Isi alasan pembatalan'; end if;
  for l in select * from sale_lines where sale_id = s.id loop
    if exists (select 1 from sale_line_parts where sale_line_id = l.id) then
      for pt in select * from sale_line_parts where sale_line_id = l.id loop
        update products set stock = stock + pt.base_qty where id = pt.product_id returning stock into v_stock;
        insert into stock_moves(kos_id, product_id, kind, delta, stock_after, value, ref_id, note)
        values (s.kos_id, pt.product_id, 'batal', pt.base_qty, v_stock, pt.value, s.id, 'Batal ' || s.number || ' · paket ' || l.name);
      end loop;
    else
      update products set stock = stock + round(l.qty * l.unit_qty, 3) where id = l.product_id returning stock into v_stock;
      insert into stock_moves(kos_id, product_id, kind, delta, stock_after, value, ref_id, note)
      values (s.kos_id, l.product_id, 'batal', round(l.qty * l.unit_qty, 3), v_stock, round(l.qty * l.unit_qty * l.cost, 2), s.id, 'Batal ' || s.number);
    end if;
  end loop;
  update product_serials set status = 'tersedia', sale_id = null, sale_line_id = null, contact_id = null, sold_date = null, warranty_until = null,
    log = log || serial_ev('batal', s.number) where sale_id = s.id and status = 'terjual';
  update sales set status = 'batal', void_reason = trim(p_reason), voided_at = now() where id = s.id;
end $function$;
CREATE OR REPLACE FUNCTION public.acct_desired(p_kos uuid)
 RETURNS TABLE(source_type text, source_id uuid, src_date date, descr text, sys_key text, amount numeric)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  with acc(m, k) as (values ('tunai', 'kas'), ('transfer', 'bank'), ('kasbon', 'piutang'), ('utang', 'utang'), ('kas', 'kas'), ('bank', 'bank'), ('ewallet', 'bank'), ('lainnya', 'bank'), ('deposit', 'deposit_penghuni'), ('nota', 'nota_kredit'))
  -- penjualan
  select 'sale', s.id, s.sale_date, 'Penjualan ' || s.number, x.k, x.v from sales s
    cross join lateral (values ('kas', s.amt_tunai), ('bank', s.amt_transfer), ('piutang', s.amt_kasbon), ('nota_kredit', s.amt_nota), ('penjualan', -(s.total - s.tax_amount)), ('ppn_keluaran', -s.tax_amount), ('hpp', s.cost_total), ('persediaan', -s.cost_total)) x(k, v)
    where s.kos_id = p_kos and s.status = 'selesai'
  union all
  select 'return', r.id, r.return_date, 'Retur ' || r.number, x.k, x.v from sale_returns r
    cross join lateral (values ('retur_penjualan', r.total - r.tax_amount), ('ppn_keluaran', r.tax_amount), ((select k from acc where m = r.refund_method), -r.total), ('persediaan', r.cost_total), ('hpp', -r.cost_total)) x(k, v)
    where r.kos_id = p_kos
  union all
  select 'purchase', b.id, b.purchase_date, 'Belanja ' || b.number, x.k, x.v from purchases b
    cross join lateral (values ('persediaan', b.total), ((select k from acc where m = b.pay_method), -b.total)) x(k, v)
    where b.kos_id = p_kos and b.status in ('selesai', 'sebagian')
  union all
  select 'debt_payment', d.id, d.date, case when d.kind = 'piutang' then 'Terima kasbon' else 'Bayar utang' end || coalesce(' · ' || (select name from contacts where id = d.contact_id), ''), x.k, x.v from debt_payments d
    cross join lateral (values (case when d.kind = 'piutang' then d.account else 'utang' end, d.amount), (case when d.kind = 'piutang' then 'piutang' else d.account end, -d.amount)) x(k, v)
    where d.kos_id = p_kos and d.status = 'selesai'
  union all
  select 'stock_opening_correction', c.id, c.entry_date, 'Koreksi salah input stok awal · ' || p.name, x.k, x.v
    from stock_opening_corrections c join stock_moves m on m.id = c.opening_id join products p on p.id = m.product_id
    cross join lateral (values ('saldo_awal', -c.value), ('selisih_persediaan', c.value)) x(k, v)
    where c.kos_id = p_kos and c.value <> 0
  union all
  select 'stock_move', m.id, (m.created_at at time zone 'Asia/Jakarta')::date,
         case m.kind when 'awal' then 'Stok awal' when 'opname' then 'Hitung ulang stok' when 'rusak' then 'Barang rusak' when 'kedaluwarsa' then 'Barang kedaluwarsa' else 'Koreksi stok' end
           || ' · ' || coalesce((select name from products where id = m.product_id), ''), x.k, x.v from stock_moves m
    cross join lateral (values ('persediaan', m.value), (case when m.kind = 'awal' then 'saldo_awal' when m.kind = 'pakai' then 'beban_bahan' else 'selisih_persediaan' end, -m.value)) x(k, v)
    where m.kos_id = p_kos and m.kind in ('awal', 'opname', 'rusak', 'kedaluwarsa', 'koreksi', 'pakai') and m.value <> 0

$function$
;


CREATE TRIGGER stock_moves_loc BEFORE INSERT ON stock_moves FOR EACH ROW EXECUTE FUNCTION stock_moves_loc();
CREATE TRIGGER stock_moves_policy BEFORE INSERT ON stock_moves FOR EACH ROW EXECUTE FUNCTION stock_moves_policy();
CREATE TRIGGER stock_moves_batch AFTER INSERT ON stock_moves FOR EACH ROW EXECUTE FUNCTION stock_moves_batch();
CREATE TRIGGER kit_moves_guard BEFORE INSERT ON stock_moves FOR EACH ROW EXECUTE FUNCTION kit_moves_guard();
CREATE TRIGGER consign_moves_guard BEFORE INSERT ON stock_moves FOR EACH ROW EXECUTE FUNCTION consign_moves_guard();
CREATE TRIGGER acct_entries_immutable BEFORE UPDATE OR DELETE ON acct_entries FOR EACH ROW WHEN (pg_trigger_depth()=0) EXECUTE FUNCTION acct_immutable();
CREATE TRIGGER acct_lines_immutable BEFORE UPDATE OR DELETE ON acct_lines FOR EACH ROW WHEN (pg_trigger_depth()=0) EXECUTE FUNCTION acct_immutable();
DO $$DECLARE t text; BEGIN FOREACH t IN ARRAY ARRAY['products','stock_levels','stock_moves','sales','sale_lines','purchases','purchase_lines','acct_entries','acct_lines','acct_accounts','acct_periods','stock_batches'] LOOP EXECUTE format('CREATE TRIGGER zz_kos_open_guard BEFORE INSERT OR DELETE OR UPDATE ON %I FOR EACH ROW EXECUTE FUNCTION kos_open_guard()',t); END LOOP; END$$;
-- Actual SELECT policy predicates; member_can is owner-only synthetic stand-in.
DO $$DECLARE t text; p text; BEGIN FOREACH t IN ARRAY ARRAY['products','sales','sale_lines','stock_moves','stock_levels','acct_entries','acct_lines'] LOOP p:=CASE WHEN t IN('products','stock_moves','stock_levels') THEN 'stock,finance' ELSE 'finance' END; EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY',t); EXECUTE format('CREATE POLICY %I ON %I FOR SELECT USING (member_can(kos_id,%L))',t||'_select',t,p); EXECUTE format('GRANT SELECT ON %I TO authenticated',t); END LOOP; END$$;
GRANT USAGE ON SCHEMA auth TO authenticated;
CREATE FUNCTION sid(i integer) RETURNS uuid LANGUAGE sql IMMUTABLE AS $$SELECT md5('synthetic-b2:'||i::text)::uuid$$;
SELECT set_config('test.uid',sid(2)::text,true);
INSERT INTO kos VALUES(sid(1),sid(2),NULL,'active','{"stock_policy":"peringatkan"}'),(sid(999),sid(998),NULL,'active','{}');
INSERT INTO branches VALUES(sid(3),sid(1),'Synthetic branch','cabang',true,true);
INSERT INTO products SELECT sid(i),sid(1),'Synthetic opening '||i,100,100,false,false,NULL FROM generate_series(101,115)i;
INSERT INTO products SELECT sid(i),sid(1),'Synthetic sale '||i,99,200,false,false,NULL FROM generate_series(201,258)i;
INSERT INTO products SELECT sid(i),sid(1),'Synthetic note '||i,5,100,false,false,NULL FROM generate_series(301,307)i;
INSERT INTO products VALUES(sid(400),sid(1),'Synthetic prior correction',0,300,false,false,NULL),(sid(9999),sid(999),'Other tenant',5,10,false,false,NULL);
INSERT INTO stock_moves(kos_id,product_id,kind,delta,stock_after,value,branch_id)
SELECT sid(1),sid(i),'awal',90,90,9000,sid(3) FROM generate_series(101,105)i;
INSERT INTO stock_moves(kos_id,product_id,kind,delta,stock_after,value,branch_id)
SELECT sid(1),sid(i),'awal',100,100,20000,sid(3) FROM generate_series(201,258)i;
INSERT INTO sales(id,kos_id,number,sale_date,status,cost_total,total,amt_tunai,branch_id)
SELECT sid(500+i),sid(1),'SYN-'||i,current_date,'selesai',0,10000,10000,sid(3) FROM generate_series(1,19)i;
INSERT INTO sale_lines SELECT sid(600+i),sid(1),sid(501+(i-1)%19),sid(200+i),'Synthetic sale '||(200+i),'pcs',1,1,1000,CASE WHEN i<=5 OR i>9 THEN 0 ELSE 200 END,1000 FROM generate_series(1,58)i;
INSERT INTO product_units(kos_id,product_id,name,qty) SELECT sid(1),sid(200+i),'rtg',(ARRAY[12,11,10,10,16,10,16,6,6])[i] FROM generate_series(1,9)i;
UPDATE sales s SET cost_total=(SELECT sum(l.qty*l.unit_qty*l.cost) FROM sale_lines l WHERE l.sale_id=s.id);
INSERT INTO stock_moves(kos_id,product_id,kind,delta,stock_after,value,ref_id)
SELECT kos_id,product_id,'jual',-1,99,-cost,sale_id FROM sale_lines;
INSERT INTO purchases(id,kos_id,number,purchase_date,branch_id,status,total,pay_method) VALUES(sid(700),sid(1),'SYN-OPEN',current_date,sid(3),'selesai',0,'utang');
INSERT INTO purchase_lines SELECT sid(710+i),sid(1),sid(700),sid(300+i),'pak',5,1,1,0,0 FROM generate_series(1,7)i;
INSERT INTO stock_moves(kos_id,product_id,kind,delta,stock_after,value,ref_id) SELECT kos_id,product_id,'beli',5,5,0,purchase_id FROM purchase_lines;
SELECT acct_sync(sid(1));
INSERT INTO stock_moves(kos_id,product_id,kind,delta,stock_after,value,branch_id) VALUES(sid(1),sid(400),'koreksi',1,1,300,sid(3)),(sid(1),sid(400),'koreksi',-1,0,-300,sid(3));
CREATE TEMP TABLE targets AS SELECT l.*, CASE WHEN i<=9 THEN (ARRAY[12,11,10,10,16,10,16,6,6])[i] ELSE 1 END new_conv,200::numeric new_cost FROM generate_series(1,58)i JOIN sale_lines l ON l.id=sid(600+i);
CREATE FUNCTION pg_temp.apply_b2(p_fail boolean DEFAULT false) RETURNS void LANGUAGE plpgsql AS $$
DECLARE r record; dq numeric; dv numeric; q numeric; j integer;
BEGIN
 IF auth.uid() IS DISTINCT FROM sid(2) THEN RAISE EXCEPTION 'owner only'; END IF;
 IF acct_period_closed(sid(1),current_date) THEN RAISE EXCEPTION 'closed period'; END IF;
 IF EXISTS(SELECT 1 FROM config_history WHERE kos_id=sid(1) AND action='synthetic_b2') THEN RAISE EXCEPTION 'duplicate apply'; END IF;
 IF EXISTS(SELECT 1 FROM targets t LEFT JOIN sale_lines l ON l.id=t.id LEFT JOIN products p ON p.id=t.product_id LEFT JOIN sales s ON s.id=t.sale_id WHERE l.id IS NULL OR l.cost IS DISTINCT FROM t.cost OR l.unit_qty IS DISTINCT FROM t.unit_qty OR l.qty IS DISTINCT FROM t.qty OR l.line_total IS DISTINCT FROM t.line_total OR p.cost IS DISTINCT FROM t.new_cost OR s.status<>'selesai' OR EXISTS(SELECT 1 FROM sale_returns rr WHERE rr.sale_id=t.sale_id)) THEN RAISE EXCEPTION 'manifest changed'; END IF;
 IF EXISTS(SELECT 1 FROM targets t WHERE t.new_conv<>t.unit_qty AND NOT EXISTS(SELECT 1 FROM product_units u WHERE u.product_id=t.product_id AND u.name='rtg' AND u.qty=t.new_conv)) THEN RAISE EXCEPTION 'catalog changed'; END IF;
 IF EXISTS(WITH d AS(SELECT source_type,source_id,sys_key,round(sum(amount),2) amt FROM acct_desired(sid(1)) GROUP BY 1,2,3), a AS(SELECT l.source_type,l.source_id,a.sys_key,round(sum(l.debit-l.credit),2) amt FROM acct_lines l JOIN acct_accounts a ON a.id=l.account_id WHERE l.kos_id=sid(1) AND l.source_type IS NOT NULL GROUP BY 1,2,3) SELECT 1 FROM d FULL JOIN a USING(source_type,source_id,sys_key) WHERE coalesce(d.amt,0)<>coalesce(a.amt,0) AND NOT(coalesce(d.source_type,a.source_type)='stock_move' AND coalesce(d.source_id,a.source_id) IN(SELECT id FROM stock_moves WHERE product_id=sid(400) AND kind='koreksi'))) THEN RAISE EXCEPTION 'unapproved journal drift'; END IF;
 FOR r IN SELECT p.*,sl.qty branch_old FROM products p LEFT JOIN stock_levels sl ON sl.product_id=p.id AND sl.branch_id=sid(3) WHERE p.id IN(SELECT sid(i) FROM generate_series(101,115)i) ORDER BY p.id LOOP
  dq:=r.stock-coalesce(r.branch_old,0); dv:=dq*r.cost;
  INSERT INTO stock_moves(kos_id,product_id,kind,delta,stock_after,value,branch_id) VALUES(r.kos_id,r.id,'awal',dq,r.stock,dv,sid(3));
 END LOOP;
 FOR r IN SELECT * FROM targets ORDER BY id LOOP
  dq:=-r.qty*(r.new_conv-r.unit_qty); dv:=round(r.qty*r.new_conv*r.new_cost,2)-round(r.qty*r.unit_qty*r.cost,2);
  UPDATE products SET stock=stock+dq WHERE id=r.product_id RETURNING stock INTO q;
  INSERT INTO stock_moves(kos_id,product_id,kind,delta,stock_after,value,ref_id) VALUES(r.kos_id,r.product_id,'jual',dq,q,-dv,r.sale_id);
  UPDATE sale_lines SET unit=CASE WHEN r.new_conv<>r.unit_qty THEN 'rtg' ELSE r.unit END,unit_qty=r.new_conv,cost=r.new_cost WHERE id=r.id;
 END LOOP;
 UPDATE sales s SET cost_total=(SELECT sum(round(l.qty*l.unit_qty*l.cost,2)) FROM sale_lines l WHERE l.sale_id=s.id) WHERE s.id IN (SELECT sale_id FROM targets);
 FOR r IN SELECT l.*,p.stock,p.cost FROM purchase_lines l JOIN products p ON p.id=l.product_id WHERE l.purchase_id=sid(700) LOOP
  INSERT INTO stock_moves(kos_id,product_id,kind,delta,stock_after,value,ref_id) VALUES(r.kos_id,r.product_id,'awal',0,r.stock,r.qty_received*r.unit_qty*r.cost,r.purchase_id);
 END LOOP;
 UPDATE purchases SET note='Synthetic opening valuation protected' WHERE id=sid(700);
 j:=acct_sync(sid(1)); IF j<>43 THEN RAISE EXCEPTION 'expected 43 new journals, got %',j; END IF;
 PERFORM config_log(sid(1),'synthetic_b2','test',NULL,jsonb_build_object('journal_count',j),'synthetic correction','tinggi','synthetic');
 IF p_fail THEN RAISE EXCEPTION 'injected failure'; END IF;
END$$;
CREATE TEMP TABLE baseline AS SELECT (SELECT count(*) FROM stock_moves) moves,(SELECT count(*) FROM acct_entries) entries,(SELECT sum(stock) FROM products) qty,(SELECT sum(cost_total) FROM sales) hpp;
DO $$BEGIN
 PERFORM set_config('test.uid',sid(998)::text,true);
 BEGIN PERFORM pg_temp.apply_b2(); RAISE EXCEPTION 'expected owner rejection'; EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'owner only' THEN RAISE; END IF; END;
 PERFORM set_config('test.uid',sid(2)::text,true);
 INSERT INTO acct_periods VALUES(sid(1),date_trunc('month',current_date)::date,now());
 BEGIN PERFORM pg_temp.apply_b2(); RAISE EXCEPTION 'expected period rejection'; EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'closed period' THEN RAISE; END IF; END;
 DELETE FROM acct_periods WHERE kos_id=sid(1);
 UPDATE sale_lines SET cost=1 WHERE id=sid(601);
 BEGIN PERFORM pg_temp.apply_b2(); RAISE EXCEPTION 'expected manifest rejection'; EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'manifest changed' THEN RAISE; END IF; END;
 UPDATE sale_lines SET cost=0 WHERE id=sid(601);
 UPDATE product_units SET qty=99 WHERE product_id=sid(201);
 BEGIN PERFORM pg_temp.apply_b2(); RAISE EXCEPTION 'expected catalog rejection'; EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'catalog changed' THEN RAISE; END IF; END;
 UPDATE product_units SET qty=12 WHERE product_id=sid(201);
 UPDATE sales SET total=10001,amt_tunai=10001 WHERE id=sid(501);
 BEGIN PERFORM pg_temp.apply_b2(); RAISE EXCEPTION 'expected drift rejection'; EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'unapproved journal drift' THEN RAISE; END IF; END;
 UPDATE sales SET total=10000,amt_tunai=10000 WHERE id=sid(501);
 IF EXISTS(SELECT 1 FROM config_history) OR (SELECT count(*) FROM stock_moves)<>(SELECT moves FROM baseline) OR (SELECT count(*) FROM acct_entries)<>(SELECT entries FROM baseline) THEN RAISE EXCEPTION 'negative test side effects'; END IF;
END$$;
SELECT 'PASS owner, closed period, changed manifest, catalog and unapproved journal drift' AS test;
DO $$BEGIN
 BEGIN PERFORM pg_temp.apply_b2(true); RAISE EXCEPTION 'expected failure'; EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'injected failure' THEN RAISE; END IF; END;
 IF EXISTS(SELECT 1 FROM config_history) OR (SELECT count(*) FROM stock_moves)<>(SELECT moves FROM baseline) OR (SELECT count(*) FROM acct_entries)<>(SELECT entries FROM baseline) OR (SELECT sum(stock) FROM products)<>(SELECT qty FROM baseline) THEN RAISE EXCEPTION 'rollback failed'; END IF;
END$$;
SELECT 'PASS injected rollback' AS test;
SELECT pg_temp.apply_b2(false);
DO $$ BEGIN
 IF (SELECT count(*) FROM acct_entries)-(SELECT entries FROM baseline)<>43 THEN RAISE EXCEPTION 'journal count'; END IF;
 IF (SELECT sum(stock) FROM products)<>(SELECT qty-88 FROM baseline) THEN RAISE EXCEPTION 'stock delta'; END IF;
 IF EXISTS(SELECT 1 FROM products p LEFT JOIN stock_levels sl ON sl.product_id=p.id WHERE p.kos_id=sid(1) AND sl.qty IS DISTINCT FROM p.stock) THEN RAISE EXCEPTION 'stock branch mismatch'; END IF;
 IF EXISTS(SELECT 1 FROM products p WHERE p.kos_id=sid(1) AND p.stock IS DISTINCT FROM (SELECT sum(delta) FROM stock_moves m WHERE m.product_id=p.id)) THEN RAISE EXCEPTION 'movement qty mismatch'; END IF;
 IF EXISTS(SELECT 1 FROM acct_lines GROUP BY entry_id HAVING sum(debit-credit)<>0) THEN RAISE EXCEPTION 'unbalanced journal'; END IF;
 IF EXISTS(SELECT 1 FROM sales WHERE total<>10000 OR amt_tunai<>10000) OR (SELECT sum(total) FROM purchases)<>0 THEN RAISE EXCEPTION 'cash changed'; END IF;
 IF (SELECT sum(cost_total) FROM sales)<>(SELECT sum(qty*unit_qty*cost) FROM sale_lines) THEN RAISE EXCEPTION 'HPP mismatch'; END IF;
 IF (SELECT sum(value) FROM stock_moves WHERE ref_id=sid(700))<>3500 OR (SELECT sum(delta) FROM stock_moves WHERE ref_id=sid(700))<>35 THEN RAISE EXCEPTION 'opening note mismatch'; END IF;
 IF acct_sync(sid(1))<>0 THEN RAISE EXCEPTION 'sync not idempotent'; END IF;
 BEGIN PERFORM pg_temp.apply_b2(); RAISE EXCEPTION 'expected duplicate'; EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'duplicate apply' THEN RAISE; END IF; END;
 BEGIN UPDATE acct_entries SET description='tamper' WHERE id=(SELECT id FROM acct_entries LIMIT 1); RAISE EXCEPTION 'expected immutability'; EXCEPTION WHEN raise_exception THEN IF SQLERRM NOT LIKE 'Jurnal yang sudah diposting%' THEN RAISE; END IF; END;
END$$;
SELECT 'PASS A-E: actual stock triggers and accounting sync (retail subset)' AS test;
CREATE FUNCTION pg_temp.guard_note() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE x jsonb; key_name text:=CASE WHEN TG_TABLE_NAME='purchases' THEN 'id' ELSE 'purchase_id' END;
BEGIN
 IF TG_OP<>'INSERT' THEN x:=to_jsonb(OLD); IF x->>'kos_id'=sid(1)::text AND x->>key_name=sid(700)::text THEN RAISE EXCEPTION 'opening note protected'; END IF; END IF;
 IF TG_OP<>'DELETE' THEN x:=to_jsonb(NEW); IF x->>'kos_id'=sid(1)::text AND x->>key_name=sid(700)::text THEN RAISE EXCEPTION 'opening note protected'; END IF; END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF; RETURN NEW;
END$$;
CREATE TRIGGER protect_note BEFORE UPDATE OR DELETE ON purchases FOR EACH ROW EXECUTE FUNCTION pg_temp.guard_note();
CREATE TRIGGER protect_lines BEFORE INSERT OR UPDATE OR DELETE ON purchase_lines FOR EACH ROW EXECUTE FUNCTION pg_temp.guard_note();
CREATE TRIGGER protect_returns BEFORE INSERT OR UPDATE ON purchase_returns FOR EACH ROW EXECUTE FUNCTION pg_temp.guard_note();
CREATE TRIGGER protect_invoice BEFORE INSERT OR UPDATE ON supplier_invoices FOR EACH ROW EXECUTE FUNCTION pg_temp.guard_note();
DO $$ DECLARE q numeric; n bigint; BEGIN
 SELECT sum(stock) INTO q FROM products; SELECT count(*) INTO n FROM stock_moves;
 BEGIN PERFORM purchase_void(sid(700),'synthetic reversal'); RAISE EXCEPTION 'expected guard'; EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'opening note protected' THEN RAISE; END IF; END;
 BEGIN INSERT INTO purchase_returns(kos_id,purchase_id) VALUES(sid(1),sid(700)); RAISE EXCEPTION 'expected guard'; EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'opening note protected' THEN RAISE; END IF; END;
 BEGIN INSERT INTO supplier_invoices(kos_id,purchase_id,status) VALUES(sid(1),sid(700),'draf'); RAISE EXCEPTION 'expected guard'; EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'opening note protected' THEN RAISE; END IF; END;
 BEGIN UPDATE purchase_lines SET price=5 WHERE purchase_id=sid(700); RAISE EXCEPTION 'expected guard'; EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'opening note protected' THEN RAISE; END IF; END;
 IF (SELECT sum(stock) FROM products)<>q OR (SELECT count(*) FROM stock_moves)<>n THEN RAISE EXCEPTION 'void guard rollback failed'; END IF;
END$$;
SELECT 'PASS opening note guard: official void rollback, line/return/invoice guards' AS test;
SAVEPOINT void_test;
DO $$ DECLARE q numeric; v numeric; BEGIN
 SELECT sum(qty*unit_qty) INTO q FROM sale_lines WHERE sale_id=sid(501); SELECT sum(stock) INTO v FROM products;
 PERFORM sale_void(sid(501),'synthetic corrected sale void');
 IF (SELECT sum(stock) FROM products)<>v+q THEN RAISE EXCEPTION 'sale void incorrect quantity'; END IF;
 IF EXISTS(SELECT 1 FROM products p JOIN stock_levels sl ON sl.product_id=p.id WHERE p.stock<>sl.qty) THEN RAISE EXCEPTION 'void branch mismatch'; END IF;
 IF acct_sync(sid(1))<>1 THEN RAISE EXCEPTION 'sale reversal journal count'; END IF;
END$$;
ROLLBACK TO void_test;
SELECT 'PASS official sale_void after corrected sale' AS test;
SET LOCAL ROLE authenticated;
DO $$BEGIN IF EXISTS(SELECT 1 FROM products WHERE kos_id=sid(999)) OR NOT EXISTS(SELECT 1 FROM products WHERE kos_id=sid(1)) THEN RAISE EXCEPTION 'owner select RLS'; END IF; END$$;
SELECT set_config('test.uid',sid(998)::text,true);
DO $$BEGIN IF EXISTS(SELECT 1 FROM products WHERE kos_id=sid(1)) OR EXISTS(SELECT 1 FROM sales WHERE kos_id=sid(1)) OR EXISTS(SELECT 1 FROM acct_lines WHERE kos_id=sid(1)) THEN RAISE EXCEPTION 'cross tenant RLS'; END IF; END$$;
RESET ROLE;
SELECT 'PASS scoped RLS select predicates with mock membership' AS test;

-- Extended integration: actual valuation and sale return procedures.
SELECT set_config('test.uid',sid(2)::text,true);
ALTER TABLE products ADD COLUMN base_unit text DEFAULT 'pcs', ADD COLUMN category_id uuid;
CREATE TABLE product_categories(id uuid PRIMARY KEY,name text);
ALTER TABLE sales ADD COLUMN subtotal numeric DEFAULT 10000, ADD COLUMN contact_id uuid;
ALTER TABLE sale_returns ADD COLUMN contact_id uuid, ADD COLUMN reason text, ALTER COLUMN tax_amount SET DEFAULT 0, ALTER COLUMN cost_total SET DEFAULT 0;
CREATE TABLE sale_return_lines(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),return_id uuid,kos_id uuid,sale_line_id uuid,product_id uuid,name text,unit text,unit_qty numeric,qty numeric,amount numeric,cost numeric);
CREATE TABLE sale_return_parts(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),kos_id uuid,return_id uuid,part_id uuid,base_qty numeric,value numeric);
CREATE TABLE stock_holds(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),kos_id uuid,product_id uuid,branch_id uuid,qty numeric,reason text,note text,ref_id uuid);
CREATE TABLE credit_notes(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),return_id uuid,number text,amount numeric,valid_until date);
-- Serial and credit note issuance are outside this normal cash-return scenario.
CREATE FUNCTION serial_return(uuid,uuid,jsonb,boolean,text,numeric) RETURNS void LANGUAGE plpgsql AS $$BEGIN RAISE EXCEPTION 'serial not supported in this fixture'; END$$;
CREATE FUNCTION credit_note_issue(uuid,uuid,uuid,numeric,date) RETURNS void LANGUAGE plpgsql AS $$BEGIN RAISE EXCEPTION 'credit note not supported in this fixture'; END$$;
CREATE OR REPLACE FUNCTION public.branch_main_id(p_kos uuid)
 RETURNS uuid
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select id from branches where kos_id = p_kos and is_main limit 1;
$function$;
CREATE OR REPLACE FUNCTION public.inventory_valuation(p_kos uuid, p_asof date DEFAULT NULL::date)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_today date := (now() at time zone 'Asia/Jakarta')::date; v_asof date; v_buku numeric; v_multi boolean; v_out jsonb;
begin
  if not member_in('finance', p_kos) then raise exception 'Tidak punya akses keuangan'; end if;
  v_asof := least(coalesce(p_asof, v_today), v_today);
  perform acct_sync_internal(p_kos);
  select round(coalesce(sum(l.debit - l.credit), 0), 2) into v_buku
  from acct_lines l join acct_accounts a on a.id = l.account_id join acct_entries e on e.id = l.entry_id
  where a.kos_id = p_kos and a.sys_key = 'persediaan' and e.entry_date <= v_asof;
  v_multi := (select count(*) from branches where kos_id = p_kos and active) > 1;

  with mv as (
    select m.product_id, m.branch_id, m.kind, m.delta, m.value
    from stock_moves m where m.kos_id = p_kos and (m.created_at at time zone 'Asia/Jakarta')::date <= v_asof
  ), pr as (
    select p.id, p.name, p.base_unit, (p.consign_contact_id is not null) consign, coalesce(pc.name, 'Tanpa kategori') cat,
      round(coalesce(sum(mv.delta) filter (where mv.kind <> 'transfer'), 0), 3) qty,
      round(coalesce(sum(mv.value), 0), 2) val
    from products p
    left join product_categories pc on pc.id = p.category_id
    left join mv on mv.product_id = p.id
    where p.kos_id = p_kos
    group by p.id, p.name, p.base_unit, p.consign_contact_id, pc.name
  ), loc as (
    select coalesce(mv.branch_id, branch_main_id(p_kos)) branch_id, mv.product_id, sum(mv.delta) qty from mv group by 1, 2
  )
  select jsonb_build_object(
    'asof', v_asof,
    'rows', (select coalesce(jsonb_agg(jsonb_build_object('product_id', id, 'name', name, 'unit', base_unit, 'category', cat, 'consign', consign,
               'qty', qty, 'value', val, 'avg_cost', case when qty > 0 then round(val / qty, 2) end) order by val desc, name), '[]'::jsonb)
             from pr where qty <> 0 or val <> 0),
    'total', (select jsonb_build_object(
               'own', round(coalesce(sum(val) filter (where not consign), 0), 2),
               'consign', round(coalesce(sum(val) filter (where consign), 0), 2),
               'all', round(coalesce(sum(val), 0), 2),
               'items', count(*) filter (where qty > 0),
               'minus', count(*) filter (where qty < 0)) from pr),
    'per_kategori', (select coalesce(jsonb_agg(jsonb_build_object('category', cat, 'value', v, 'items', n) order by v desc), '[]'::jsonb)
             from (select cat, round(sum(val), 2) v, count(*) filter (where qty > 0) n from pr where not consign group by cat) k where v <> 0 or n > 0),
    'per_lokasi', case when v_multi then (select coalesce(jsonb_agg(jsonb_build_object('branch_id', z.branch_id, 'name', z.name, 'qty', z.q, 'value', z.val) order by z.name), '[]'::jsonb) from (
               select l.branch_id, coalesce(br.name, 'Lokasi utama') name, round(sum(l.qty), 3) q,
                      round(sum(l.qty * case when pr.qty > 0 then pr.val / pr.qty else 0 end), 2) val
               from loc l join pr on pr.id = l.product_id left join branches br on br.id = l.branch_id
               group by l.branch_id, br.name) z) end,
    'transit', (select round(coalesce(sum((pr.qty - coalesce(lq.q, 0)) * case when pr.qty > 0 then pr.val / pr.qty else 0 end), 0), 2)
             from pr left join (select product_id, sum(qty) q from loc group by product_id) lq on lq.product_id = pr.id),
    -- Pembanding buku besar HANYA untuk posisi hari ini: jurnal memakai tanggal dokumen, kartu stok memakai waktu dicatat,
    -- sehingga untuk tanggal lampau dokumen bertanggal mundur akan tampak sebagai selisih semu.
    'basis', 'waktu_dicatat',
    'buku', case when v_asof = v_today then v_buku end,
    'selisih', case when v_asof = v_today then round(v_buku - (select coalesce(sum(val), 0) from pr), 2) end
  ) into v_out;
  return v_out;
end $function$;
CREATE OR REPLACE FUNCTION public.sale_return_create(p_id uuid, p_sale uuid, p_lines jsonb, p_refund text, p_reason text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare s sales; l sale_lines; x jsonb; v_qty numeric; v_done numeric; v_base numeric; v_amt numeric; v_stock numeric;
        v_total numeric := 0; v_cost numeric := 0; v_no text; v_seq int; v_day date := (now() at time zone 'Asia/Jakarta')::date;
        v_factor numeric; v_existing sale_returns; v_hb uuid; pt sale_line_parts; v_pb numeric; v_pv numeric; v_lc numeric; v_rl uuid;
begin
  select * into v_existing from sale_returns where id = p_id;
  if v_existing.id is not null then return jsonb_build_object('id', v_existing.id, 'number', v_existing.number, 'total', v_existing.total, 'duplicate', true); end if;
  select * into s from sales where id = p_sale for update;
  if s.id is null or not member_in('finance', s.kos_id) then raise exception 'Penjualan tidak ditemukan'; end if;
  if approval_needed(s.kos_id, 'retur_penjualan') then raise exception 'PERLU_PERSETUJUAN: Tindakan ini perlu persetujuan pemilik. Kirim permintaan dari aplikasi.'; end if;
  if s.status <> 'selesai' then raise exception 'Penjualan yang dibatalkan tidak bisa diretur'; end if;
  if coalesce(trim(p_reason), '') = '' then raise exception 'Isi alasan retur'; end if;
  if p_refund not in ('tunai', 'transfer', 'kasbon', 'nota') then raise exception 'Pilih cara pengembalian uang'; end if;
  if p_refund = 'kasbon' and (s.contact_id is null or s.amt_kasbon <= 0) then raise exception 'Potong kasbon hanya untuk penjualan kasbon'; end if;
  if jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) = 0 then raise exception 'Pilih barang yang diretur'; end if;
  v_factor := case when s.subtotal > 0 then s.total / s.subtotal else 1 end;

  perform pg_advisory_xact_lock(hashtext('retur:' || s.kos_id::text));
  select count(*) + 1 into v_seq from sale_returns where kos_id = s.kos_id and return_date = v_day;
  v_no := 'RTR-' || to_char(v_day, 'YYMMDD') || '-' || lpad(v_seq::text, 3, '0');
  insert into sale_returns(id, kos_id, sale_id, contact_id, number, return_date, total, refund_method, reason)
  values (p_id, s.kos_id, s.id, s.contact_id, v_no, v_day, 0, p_refund, trim(p_reason));

  for x in select * from jsonb_array_elements(p_lines) loop
    v_qty := (x->>'qty')::numeric;
    if v_qty is null or v_qty <= 0 then continue; end if;
    select * into l from sale_lines where id = (x->>'line_id')::uuid and sale_id = s.id;
    if l.id is null then raise exception 'Baris penjualan tidak ditemukan'; end if;
    select coalesce(sum(qty), 0) into v_done from sale_return_lines where sale_line_id = l.id;
    if v_qty > l.qty - v_done then raise exception 'Retur % melebihi jumlah yang dibeli (sisa %)', l.name, trim_scale(l.qty - v_done); end if;
    v_base := round(v_qty * l.unit_qty, 3);
    v_amt := round(v_qty * l.price * v_factor, 2);
    if exists (select 1 from sale_line_parts where sale_line_id = l.id) then
      -- paket: komponen kembali sebanding jumlah yang diretur; sisa terakhir mengembalikan seluruh sisa komponen
      v_lc := 0;
      for pt in select * from sale_line_parts where sale_line_id = l.id loop
        v_pb := pt.base_qty - coalesce((select sum(rp.base_qty) from sale_return_parts rp where rp.part_id = pt.id), 0);
        if v_qty < l.qty - v_done then v_pb := least(v_pb, round(pt.base_qty * v_qty / l.qty, 3)); end if;
        continue when v_pb <= 0;
        v_pv := round(v_pb * pt.cost, 2);
        update products set stock = stock + v_pb where id = pt.product_id returning stock into v_stock;
        insert into stock_moves(kos_id, product_id, kind, delta, stock_after, value, ref_id, note)
        values (s.kos_id, pt.product_id, 'retur_jual', v_pb, v_stock, v_pv, p_id, v_no || ' dari ' || s.number || ' · paket ' || l.name) returning branch_id into v_hb;
        if coalesce((x->>'rusak')::boolean, false) then
          insert into stock_holds(kos_id, product_id, branch_id, qty, reason, note, ref_id) values (s.kos_id, pt.product_id, v_hb, v_pb, 'retur_rusak', 'Retur ' || v_no || ' (paket ' || l.name || ') · ' || trim(p_reason), p_id);
        end if;
        insert into sale_return_parts(kos_id, return_id, part_id, base_qty, value) values (s.kos_id, p_id, pt.id, v_pb, v_pv);
        v_lc := v_lc + v_pv;
      end loop;
      insert into sale_return_lines(return_id, kos_id, sale_line_id, product_id, name, unit, unit_qty, qty, amount, cost)
      values (p_id, s.kos_id, l.id, l.product_id, l.name, l.unit, l.unit_qty, v_qty, v_amt, round(v_lc / nullif(v_base, 0), 2)) returning id into v_rl;
      v_cost := v_cost + v_lc;
    else
      insert into sale_return_lines(return_id, kos_id, sale_line_id, product_id, name, unit, unit_qty, qty, amount, cost)
      values (p_id, s.kos_id, l.id, l.product_id, l.name, l.unit, l.unit_qty, v_qty, v_amt, l.cost) returning id into v_rl;
      update products set stock = stock + v_base where id = l.product_id returning stock into v_stock;
      insert into stock_moves(kos_id, product_id, kind, delta, stock_after, value, ref_id, note)
      values (s.kos_id, l.product_id, 'retur_jual', v_base, v_stock, round(v_base * l.cost, 2), p_id, v_no || ' dari ' || s.number) returning branch_id into v_hb;
      if coalesce((x->>'rusak')::boolean, false) then
        insert into stock_holds(kos_id, product_id, branch_id, qty, reason, note, ref_id) values (s.kos_id, l.product_id, v_hb, v_base, 'retur_rusak', 'Retur ' || v_no || ' · ' || trim(p_reason), p_id);
      end if;
      v_cost := v_cost + round(v_base * l.cost, 2);
    end if;
    if jsonb_typeof(x->'serials') = 'array' and jsonb_array_length(x->'serials') > 0 then
      perform serial_return(s.kos_id, l.id, x->'serials', coalesce((x->>'rusak')::boolean, false), v_no, v_base);
    end if;
    v_total := v_total + v_amt;
  end loop;
  if v_total = 0 and v_cost = 0 and not exists (select 1 from sale_return_lines where return_id = p_id) then raise exception 'Isi jumlah barang yang diretur'; end if;
  update sale_returns set total = v_total, cost_total = v_cost where id = p_id;
  if p_refund = 'nota' and v_total > 0 then perform credit_note_issue(s.kos_id, p_id, s.contact_id, v_total, v_day); end if;
  return jsonb_build_object('id', p_id, 'number', v_no, 'total', v_total, 'duplicate', false,
    'credit_note', (select jsonb_build_object('id', n.id, 'number', n.number, 'amount', n.amount, 'valid_until', n.valid_until) from credit_notes n where n.return_id = p_id));
end $function$;
DO $$ DECLARE v jsonb; BEGIN
 v:=inventory_valuation(sid(1),NULL);
 IF (v->>'selisih')::numeric<>0 OR (v->'total'->>'own')::numeric IS DISTINCT FROM (SELECT sum(value) FROM stock_moves WHERE kos_id=sid(1)) THEN RAISE EXCEPTION 'valuation versus journal mismatch: %',v->>'selisih'; END IF;
 IF EXISTS(SELECT 1 FROM jsonb_array_elements(v->'rows') j JOIN products p ON p.id=(j->>'product_id')::uuid WHERE (j->>'qty')::numeric<>p.stock) THEN RAISE EXCEPTION 'valuation quantity mismatch'; END IF;
 v:=inventory_valuation(sid(1),current_date-1);
 IF (v->>'basis') IS DISTINCT FROM 'waktu_dicatat' OR v->>'selisih' IS NOT NULL THEN RAISE EXCEPTION 'historical valuation basis'; END IF;
END$$;
SELECT 'PASS actual inventory_valuation: inventory ledger and general ledger agree; historical basis' AS test;
SAVEPOINT return_test;
DO $$ DECLARE p_before numeric; v jsonb; BEGIN
 SELECT stock INTO p_before FROM products WHERE id=sid(201);
 PERFORM sale_return_create(sid(800),sid(501),jsonb_build_array(jsonb_build_object('line_id',sid(601),'qty',1)),'tunai','synthetic normal return');
 IF (SELECT stock FROM products WHERE id=sid(201))<>p_before+12 OR (SELECT cost_total FROM sale_returns WHERE id=sid(800))<>2400 OR (SELECT total FROM sale_returns WHERE id=sid(800))<>1000 THEN RAISE EXCEPTION 'return qty or HPP mismatch'; END IF;
 IF acct_sync(sid(1))<>1 THEN RAISE EXCEPTION 'return journal count'; END IF;
 v:=inventory_valuation(sid(1),NULL); IF (v->>'selisih')::numeric<>0 THEN RAISE EXCEPTION 'return valuation mismatch'; END IF;
END$$;
ROLLBACK TO return_test;
SELECT 'PASS actual sale_return_create: corrected pack quantity, cost and return journal' AS test;
ROLLBACK;
