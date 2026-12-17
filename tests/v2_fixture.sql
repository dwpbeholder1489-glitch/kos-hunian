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
\if :historical
-- Synthetic dates only: prove the behavior when original sale predates correction.
UPDATE sales SET sale_date=current_date-2,sold_at=now()-interval '2 days' WHERE kos_id=sid(1);
UPDATE stock_moves SET created_at=now()-interval '2 days' WHERE kos_id=sid(1);
\endif
SELECT acct_sync(sid(1));
INSERT INTO stock_moves(kos_id,product_id,kind,delta,stock_after,value,branch_id) VALUES(sid(1),sid(400),'koreksi',1,1,300,sid(3)),(sid(1),sid(400),'koreksi',-1,0,-300,sid(3));

-- Supplement selected schema and use real JWT claim parsing/membership/approval functions.
ALTER TABLE kos ADD COLUMN suspended_at timestamptz;
CREATE TABLE kos_members(kos_id uuid,user_id uuid,role text,areas text[],active boolean,perms jsonb,PRIMARY KEY(kos_id,user_id));
CREATE TABLE approval_rules(kos_id uuid,action_code text,required boolean);
CREATE TABLE approval_actions(code text,default_required boolean);
CREATE FUNCTION plan_has(uuid,text) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT false $$;
ALTER TABLE products ADD COLUMN base_unit text DEFAULT 'pcs', ADD COLUMN category_id uuid, ADD COLUMN active boolean DEFAULT true, ADD COLUMN min_stock numeric DEFAULT 0, ADD COLUMN max_stock numeric, ADD COLUMN created_at timestamptz DEFAULT now()-interval '100 days', ADD COLUMN variant_group_id uuid, ADD COLUMN variant_label text;
CREATE TABLE product_categories(id uuid PRIMARY KEY,name text);
CREATE TABLE product_variant_groups(id uuid PRIMARY KEY,name text);
ALTER TABLE sales ADD COLUMN subtotal numeric DEFAULT 10000, ADD COLUMN contact_id uuid, ADD COLUMN discount numeric DEFAULT 0, ADD COLUMN promo_discount numeric DEFAULT 0, ADD COLUMN created_by uuid DEFAULT auth.uid();
ALTER TABLE sale_lines ADD COLUMN tax_amount numeric DEFAULT 0;
ALTER TABLE sale_returns ADD COLUMN contact_id uuid, ADD COLUMN reason text, ADD COLUMN created_by uuid DEFAULT auth.uid(), ALTER COLUMN tax_amount SET DEFAULT 0, ALTER COLUMN cost_total SET DEFAULT 0;
ALTER TABLE purchase_lines ADD COLUMN name text;
ALTER TABLE purchase_returns ADD COLUMN return_date date, ADD COLUMN refund_method text, ADD COLUMN total numeric;
ALTER TABLE debt_payments ADD COLUMN branch_id uuid;
CREATE TABLE sale_return_lines(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),return_id uuid,kos_id uuid,sale_line_id uuid,product_id uuid,name text,unit text,unit_qty numeric,qty numeric,amount numeric,cost numeric);
CREATE TABLE sale_return_parts(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),kos_id uuid,return_id uuid,part_id uuid,base_qty numeric,value numeric);
CREATE TABLE stock_holds(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),kos_id uuid,product_id uuid,branch_id uuid,qty numeric,reason text,note text,ref_id uuid);
CREATE TABLE credit_notes(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),return_id uuid,number text,amount numeric,valid_until date);
CREATE TABLE cash_shifts(kos_id uuid,branch_id uuid,user_id uuid,opened_at timestamptz,closed_at timestamptz,expected_cash numeric,counted_cash numeric);
CREATE TABLE svc_payments(kos_id uuid,branch_id uuid,paid_at timestamptz,kind text,amount numeric,status text,account text);
CREATE TABLE expenses(kos_id uuid,branch_id uuid,date date,amount numeric,account text);
CREATE TABLE cash_entries(kos_id uuid,branch_id uuid,to_branch uuid,date date,kind text,amount numeric,account text);
CREATE FUNCTION serial_return(uuid,uuid,jsonb,boolean,text,numeric) RETURNS void LANGUAGE plpgsql AS $$BEGIN RAISE EXCEPTION 'serial not supported in fixture'; END$$;
CREATE FUNCTION credit_note_issue(uuid,uuid,uuid,numeric,date) RETURNS void LANGUAGE plpgsql AS $$BEGIN RAISE EXCEPTION 'credit note not supported in fixture'; END$$;

INSERT INTO kos_members VALUES(sid(1),sid(2),'pemilik',NULL,true,NULL),(sid(999),sid(998),'pemilik',NULL,true,NULL),(sid(1),sid(4),'kasir',NULL,true,NULL),(sid(1),sid(5),'gudang',NULL,true,NULL),(sid(1),sid(6),'pengelola',NULL,false,NULL);
-- Retain function OIDs and rename mock args via recreation only for functions without schema-bound policies.
-- member_can/member_in were created with alternate argument names; replace bodies with same signatures and official logic.
CREATE OR REPLACE FUNCTION public.approval_needed(uuid, text)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_perm text;
begin
  if member_can($1, 'team') then return false; end if;
  if coalesce(current_setting('prasara.approval_exec', true), '') <> '' then return false; end if;
  v_perm := approval_perm($1, $2);
  if v_perm = 'larang' then raise exception 'Tindakan ini tidak diizinkan untuk akun Anda. Hubungi pemilik bisnis.'; end if;
  if v_perm = 'izinkan' then return false; end if;
  if v_perm = 'persetujuan' then return true; end if;
  return approval_required($1, $2);
end $function$;

CREATE OR REPLACE FUNCTION public.approval_perm(p_kos uuid, p_action text)
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select case when plan_has(p_kos, 'akses_granular') then
    (select m.perms ->> p_action from kos_members m where m.kos_id = p_kos and m.user_id = auth.uid() and m.active and m.role <> 'pemilik') end;
$function$;

CREATE OR REPLACE FUNCTION public.approval_required(p_kos uuid, p_action text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select coalesce((select required from approval_rules where kos_id = p_kos and action_code = p_action),
                  (select default_required from approval_actions where code = p_action), false);
$function$;

CREATE OR REPLACE FUNCTION public.cash_book_until(p_kos uuid, p_day date, p_branch uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  with main as (select id from branches where kos_id = p_kos and is_main limit 1),
  m as (
    select branch_id b, sale_date d, amt_tunai amt from sales where kos_id = p_kos and status = 'selesai' and amt_tunai <> 0
    union all select s.branch_id, r.return_date, -r.total from sale_returns r join sales s on s.id = r.sale_id where r.kos_id = p_kos and r.refund_method = 'tunai'
    union all select branch_id, purchase_date, -total from purchases where kos_id = p_kos and status in ('selesai', 'sebagian') and pay_method = 'tunai'
    union all select b.branch_id, r.return_date, r.total from purchase_returns r join purchases b on b.id = r.purchase_id where r.kos_id = p_kos and r.refund_method = 'tunai'
    union all select branch_id, date, case when kind = 'piutang' then amount else -amount end from debt_payments where kos_id = p_kos and status = 'selesai' and account = 'kas'
    union all select branch_id, (paid_at at time zone 'Asia/Jakarta')::date, case when kind = 'bayar' then amount else -amount end from svc_payments where kos_id = p_kos and status = 'selesai' and account = 'kas'
    union all select branch_id, date, -amount from expenses where kos_id = p_kos and account = 'kas'
    union all select branch_id, date, case when kind in ('pendapatan_lain', 'setoran_modal', 'pinjaman_masuk', 'tarik_bank') then amount
                                     when kind in ('prive', 'bayar_pinjaman', 'bayar_pajak', 'setor_bank', 'pindah_kas') then -amount else 0 end from cash_entries where kos_id = p_kos and account = 'kas'
    union all select to_branch, date, amount from cash_entries where kos_id = p_kos and kind = 'pindah_kas'
  ), f as (select amt, d from m where p_branch is null or coalesce(b, (select id from main)) = p_branch)
  select jsonb_build_object('akhir', coalesce(sum(amt) filter (where d <= p_day), 0), 'awal', coalesce(sum(amt) filter (where d < p_day), 0),
                            'masuk', coalesce(sum(amt) filter (where d = p_day and amt > 0), 0), 'keluar', coalesce(-sum(amt) filter (where d = p_day and amt < 0), 0))
  from f;
$function$;

CREATE OR REPLACE FUNCTION public.day_close_summary(p_kos uuid, p_day date, p_branch uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_main uuid; r jsonb;
begin
  if not member_in('finance', p_kos) then raise exception 'Tidak punya akses keuangan'; end if;
  if p_day is null or p_day > (now() at time zone 'Asia/Jakarta')::date then raise exception 'Tanggal tidak boleh di masa depan'; end if;
  if p_branch is not null and not exists (select 1 from branches where id = p_branch and kos_id = p_kos) then raise exception 'Lokasi tidak ditemukan'; end if;
  select id into v_main from branches where kos_id = p_kos and is_main limit 1;
  with s as (select * from sales where kos_id = p_kos and sale_date = p_day and (p_branch is null or coalesce(branch_id, v_main) = p_branch)),
  ok as (select * from s where status = 'selesai'),
  rt as (select r.* from sale_returns r join sales x on x.id = r.sale_id where r.kos_id = p_kos and r.return_date = p_day and (p_branch is null or coalesce(x.branch_id, v_main) = p_branch)),
  ppl as (select created_by u from ok union select created_by from rt union select created_by from s where status = 'batal')
  select jsonb_build_object(
    'day', p_day, 'branch', p_branch,
    'trx', (select count(*) from ok),
    'subtotal', (select coalesce(sum(subtotal), 0) from ok),
    'diskon', (select coalesce(sum(discount - promo_discount), 0) from ok),
    'promo', (select coalesce(sum(promo_discount), 0) from ok),
    'total', (select coalesce(sum(total), 0) from ok),
    'ppn', (select coalesce(sum(tax_amount), 0) from ok) - (select coalesce(sum(tax_amount), 0) from rt),
    'retur', (select coalesce(sum(total), 0) from rt), 'retur_n', (select count(*) from rt),
    'omzet', (select coalesce(sum(total - tax_amount), 0) from ok) - (select coalesce(sum(total - tax_amount), 0) from rt),
    'hpp', (select coalesce(sum(cost_total), 0) from ok) - (select coalesce(sum(cost_total), 0) from rt),
    'batal_n', (select count(*) from s where status = 'batal'), 'batal', (select coalesce(sum(total), 0) from s where status = 'batal'),
    'bayar', jsonb_build_object('tunai', (select coalesce(sum(amt_tunai), 0) from ok), 'transfer', (select coalesce(sum(amt_transfer), 0) from ok),
               'kasbon', (select coalesce(sum(amt_kasbon), 0) from ok),
               'retur_tunai', (select coalesce(sum(total), 0) from rt where refund_method = 'tunai')),
    'kasbon_diterima', (select coalesce(sum(amount), 0) from debt_payments where kos_id = p_kos and kind = 'piutang' and status = 'selesai' and date = p_day
                          and (p_branch is null or coalesce(branch_id, v_main) = p_branch)),
    'jam', (select jsonb_build_object('pertama', min(sold_at), 'terakhir', max(sold_at)) from ok),
    'kasir', (select coalesce(jsonb_agg(k order by k.omzet desc), '[]'::jsonb) from (
        select p.u as user_id,
               (select count(*) from ok where created_by is not distinct from p.u) as trx,
               (select coalesce(sum(total - tax_amount), 0) from ok where created_by is not distinct from p.u)
                 - (select coalesce(sum(total - tax_amount), 0) from rt where created_by is not distinct from p.u) as omzet,
               (select coalesce(sum(amt_tunai), 0) from ok where created_by is not distinct from p.u) as tunai,
               (select count(*) from rt where created_by is not distinct from p.u) as retur_n,
               (select count(*) from s where status = 'batal' and created_by is not distinct from p.u) as batal_n
        from ppl p) k),
    'shift', (select coalesce(jsonb_agg(jsonb_build_object('user_id', c.user_id, 'opened_at', c.opened_at, 'closed_at', c.closed_at, 'expected', c.expected_cash,
                 'counted', c.counted_cash, 'diff', c.counted_cash - c.expected_cash) order by c.opened_at), '[]'::jsonb)
              from cash_shifts c where c.kos_id = p_kos and (c.opened_at at time zone 'Asia/Jakarta')::date = p_day),
    'shift_terbuka', (select count(*) from cash_shifts c where c.kos_id = p_kos and c.closed_at is null and (c.opened_at at time zone 'Asia/Jakarta')::date <= p_day),
    'susut', (select coalesce(-sum(m.value), 0) from stock_moves m where m.kos_id = p_kos and m.kind in ('rusak', 'kedaluwarsa', 'opname', 'koreksi')
                and (m.created_at at time zone 'Asia/Jakarta')::date = p_day and (p_branch is null or coalesce(m.branch_id, v_main) = p_branch)),
    'kas', cash_book_until(p_kos, p_day, p_branch)
  ) into r;
  return r || jsonb_build_object('laba_kotor', (r->>'omzet')::numeric - (r->>'hpp')::numeric,
                                 'rata_keranjang', case when (r->>'trx')::int > 0 then round((r->>'omzet')::numeric / (r->>'trx')::int) else 0 end);
end $function$;

CREATE OR REPLACE FUNCTION public.role_allows(p_role text, p_areas text)
 RETURNS boolean
 LANGUAGE sql
 IMMUTABLE
AS $function$
  select case
    when p_role is null then false
    when p_role = 'pemilik' then true
    when coalesce(p_areas, '') = '' then true
    else exists (select 1 from unnest(string_to_array(p_areas, ',')) a
                 where (p_role = 'pengelola' and a <> 'team')
                    or (p_role = 'kasir' and a = 'sell')
                    or (p_role = 'gudang' and a = 'stock')
                    or (p_role = 'penjaga' and a = 'rent')
                    or (p_role = 'operator' and a = 'ops'))
  end;
$function$;
CREATE OR REPLACE FUNCTION public.member_can(k uuid, p text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select coalesce((
    select case when m.role = 'pemilik' then true
                when coalesce(p, '') = '' then true
                when m.areas is not null and plan_has($1, 'akses_modul')
                  then exists (select 1 from unnest(string_to_array(p, ',')) a where a <> 'team' and a = any (m.areas))
                else role_allows(m.role, p) end
    from kos_members m join kos k on k.id = m.kos_id
    where m.kos_id = $1 and m.user_id = auth.uid() and m.active and k.suspended_at is null), false);
$function$;

CREATE OR REPLACE FUNCTION public.member_in(p text, k uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select member_can(k, p);
$function$;

CREATE OR REPLACE FUNCTION public.retail_kpi(p_kos uuid, p_from date, p_to date)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare r jsonb; v_days int; v_inv0 numeric; v_inv1 numeric; v_hpp numeric; v_omzet numeric; v_trx int;
begin
  if not member_in('finance', p_kos) then raise exception 'Tidak punya akses keuangan'; end if;
  if p_from is null or p_to is null or p_from > p_to then raise exception 'Periode tidak valid'; end if;
  v_days := p_to - p_from + 1;
  -- nilai persediaan menurut kartu stok (barang milik toko; titipan konsinyasi tidak dihitung)
  select coalesce(sum(m.value) filter (where (m.created_at at time zone 'Asia/Jakarta')::date < p_from), 0),
         coalesce(sum(m.value) filter (where (m.created_at at time zone 'Asia/Jakarta')::date <= p_to), 0)
    into v_inv0, v_inv1
  from stock_moves m join products p on p.id = m.product_id where m.kos_id = p_kos and p.consign_contact_id is null;
  with s as (select * from sales where kos_id = p_kos and status = 'selesai' and sale_date between p_from and p_to),
  rt as (select * from sale_returns where kos_id = p_kos and return_date between p_from and p_to),
  ln as (
    select l.product_id, l.line_total * case when s.subtotal > 0 then s.total / s.subtotal else 1 end - l.tax_amount as omzet, l.qty * l.unit_qty * l.cost as hpp
    from sale_lines l join s on s.id = l.sale_id
    union all select x.product_id, -x.amount, -x.qty * x.unit_qty * x.cost from sale_return_lines x join rt on rt.id = x.return_id),
  act as (select * from products where kos_id = p_kos and active and not is_kit)
  select jsonb_build_object(
    'from', p_from, 'to', p_to, 'hari', v_days,
    'trx', (select count(*) from s),
    'omzet', (select coalesce(sum(total - tax_amount), 0) from s) - (select coalesce(sum(total - tax_amount), 0) from rt),
    'hpp', (select coalesce(sum(cost_total), 0) from s) - (select coalesce(sum(cost_total), 0) from rt),
    'jenis_per_trx', (select round(avg(n), 1) from (select count(*) n from sale_lines l join s on s.id = l.sale_id group by l.sale_id) z),
    'retur', (select coalesce(sum(total), 0) from rt),
    'batal_n', (select count(*) from sales where kos_id = p_kos and status = 'batal' and sale_date between p_from and p_to),
    'batal', (select coalesce(sum(total), 0) from sales where kos_id = p_kos and status = 'batal' and sale_date between p_from and p_to),
    'stok_habis', (select count(*) from act where stock <= 0),
    'barang_aktif', (select count(*) from act),
    'sempat_habis', (select count(distinct m.product_id) from stock_moves m where m.kos_id = p_kos and m.kind = 'jual' and m.stock_after <= 0
                       and (m.created_at at time zone 'Asia/Jakarta')::date between p_from and p_to),
    'susut', (select coalesce(-sum(value), 0) from stock_moves where kos_id = p_kos and kind in ('rusak', 'kedaluwarsa') and (created_at at time zone 'Asia/Jakarta')::date between p_from and p_to),
    'selisih_hitung', (select coalesce(-sum(value), 0) from stock_moves where kos_id = p_kos and kind in ('opname', 'koreksi') and (created_at at time zone 'Asia/Jakarta')::date between p_from and p_to),
    'persediaan_awal', v_inv0, 'persediaan_akhir', v_inv1,
    'kasir', (select coalesce(jsonb_agg(k order by k.omzet desc), '[]'::jsonb) from (
        select u.u as user_id,
               (select count(*) from s where created_by is not distinct from u.u) as trx,
               (select coalesce(sum(total - tax_amount), 0) from s where created_by is not distinct from u.u)
                 - (select coalesce(sum(total - tax_amount), 0) from rt where created_by is not distinct from u.u) as omzet,
               (select count(*) from rt where created_by is not distinct from u.u) as retur_n,
               (select coalesce(sum(total), 0) from rt where created_by is not distinct from u.u) as retur,
               (select count(*) from sales where kos_id = p_kos and status = 'batal' and sale_date between p_from and p_to and created_by is not distinct from u.u) as batal_n,
               (select coalesce(sum(total), 0) from sales where kos_id = p_kos and status = 'batal' and sale_date between p_from and p_to and created_by is not distinct from u.u) as batal,
               (select count(*) from cash_shifts c where c.kos_id = p_kos and c.user_id = u.u and c.closed_at is not null and abs(c.counted_cash - c.expected_cash) >= 1
                  and (c.opened_at at time zone 'Asia/Jakarta')::date between p_from and p_to) as shift_selisih_n,
               (select coalesce(sum(c.counted_cash - c.expected_cash), 0) from cash_shifts c where c.kos_id = p_kos and c.user_id = u.u and c.closed_at is not null
                  and (c.opened_at at time zone 'Asia/Jakarta')::date between p_from and p_to) as shift_selisih
        from (select created_by u from s union select created_by from rt union select created_by from sales where kos_id = p_kos and status = 'batal' and sale_date between p_from and p_to) u) k),
    'kategori', (select coalesce(jsonb_agg(c order by c.omzet desc), '[]'::jsonb) from (
        select coalesce(pc.name, 'Tanpa kategori') as name, pc.id, round(sum(ln.omzet), 2) as omzet, round(sum(ln.omzet) - sum(ln.hpp), 2) as laba
        from ln join products p on p.id = ln.product_id left join product_categories pc on pc.id = p.category_id
        group by pc.id, pc.name) c),
    'varian', (select coalesce(jsonb_agg(v order by v.omzet desc), '[]'::jsonb) from (
        select g.name, round(sum(ln.omzet), 2) as omzet,
               (select jsonb_agg(jsonb_build_object('label', z.label, 'omzet', z.omzet) order by z.omzet desc) from (
                  select p2.variant_label as label, round(sum(l2.omzet), 2) as omzet from ln l2 join products p2 on p2.id = l2.product_id
                  where p2.variant_group_id = g.id group by p2.variant_label) z) as rinci
        from ln join products p on p.id = ln.product_id join product_variant_groups g on g.id = p.variant_group_id
        group by g.id, g.name) v)
  ) into r;
  v_hpp := (r->>'hpp')::numeric; v_omzet := (r->>'omzet')::numeric; v_trx := (r->>'trx')::int;
  return r || jsonb_build_object(
    'rata_keranjang', case when v_trx > 0 then round(v_omzet / v_trx) end,
    'margin_pct', case when v_omzet > 0 then round(100 * (v_omzet - v_hpp) / v_omzet, 1) end,
    'perputaran', case when (v_inv0 + v_inv1) > 0 then round(v_hpp / ((v_inv0 + v_inv1) / 2), 2) end,
    'hari_persediaan', case when v_hpp > 0 and (v_inv0 + v_inv1) > 0 then round(((v_inv0 + v_inv1) / 2) / (v_hpp / v_days)) end,
    'susut_pct', case when v_omzet > 0 then round(100 * (r->>'susut')::numeric / v_omzet, 2) end,
    'stok_habis_pct', case when (r->>'barang_aktif')::int > 0 then round(100.0 * (r->>'stok_habis')::int / (r->>'barang_aktif')::int, 1) end);
end $function$;



CREATE OR REPLACE FUNCTION public.stock_health(p_kos uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if not member_in('stock,finance', p_kos) then raise exception 'Tidak punya akses ke stok'; end if;
  return (with mv as (
      select m.product_id,
             max(m.created_at) filter (where m.kind = 'jual') as last_sale,
             max(m.created_at) filter (where m.delta > 0 and m.kind in ('beli', 'awal', 'titip', 'koreksi', 'opname')) as last_in,
             min(m.created_at) filter (where m.delta > 0) as first_in,
             coalesce(-sum(m.delta) filter (where m.kind = 'jual' and m.created_at >= now() - interval '90 days'), 0) as sold90,
             coalesce(-sum(m.delta) filter (where m.kind = 'jual' and m.created_at >= now() - interval '30 days'), 0) as sold30
      from stock_moves m where m.kos_id = p_kos group by m.product_id
    ), bt as (select product_id, min(received_at) as oldest from stock_batches where kos_id = p_kos and qty > 0 group by 1),
    base as (
      select p.id, p.name, p.base_unit, p.stock, p.cost, p.min_stock, p.max_stock, p.consign_contact_id is not null as consign,
             mv.last_sale, coalesce(mv.sold30, 0) as sold30, coalesce(mv.sold90, 0) as sold90,
             floor(extract(epoch from now() - coalesce(bt.oldest, mv.last_in, mv.first_in, p.created_at)) / 86400)::int as age,
             case when coalesce(mv.sold90, 0) > 0 then round(p.stock / (mv.sold90 / 90.0)) end as cover
      from products p left join mv on mv.product_id = p.id left join bt on bt.product_id = p.id
      where p.kos_id = p_kos and p.active and not p.is_kit),
    cls as (
      select b.*, case
        when b.stock <= 0 then 'habis'
        when b.sold90 = 0 and b.age < 30 then 'baru'
        when b.sold90 = 0 and b.age >= 90 and (b.last_sale is null or b.last_sale < now() - interval '90 days') then 'mati'
        when b.sold90 = 0 then 'lambat'
        when b.cover > 90 then 'lambat'
        when b.sold30 > 0 and b.cover <= 30 then 'cepat'
        else 'normal' end as kelas,
        (b.max_stock is not null and b.stock > b.max_stock) as over_max
      from base b)
    select jsonb_build_object(
      'aturan', jsonb_build_object('cepat_hari', 30, 'lambat_hari', 90, 'mati_hari', 90, 'baru_hari', 30),
      'ringkas', (select jsonb_object_agg(k, v) from (select kelas as k, jsonb_build_object('n', count(*), 'nilai', round(sum(greatest(stock, 0) * cost), 0)) as v from cls group by kelas) s),
      'over_max', (select count(*) from cls where over_max),
      'rows', (select coalesce(jsonb_agg(jsonb_build_object('product_id', id, 'name', name, 'base_unit', base_unit, 'stock', stock, 'value', round(greatest(stock, 0) * cost, 0),
          'sold30', sold30, 'sold90', sold90, 'cover', cover, 'age', age, 'last_sale', last_sale, 'kelas', kelas, 'over_max', over_max, 'max_stock', max_stock, 'consign', consign)
          order by case kelas when 'mati' then 0 when 'lambat' then 1 when 'habis' then 2 when 'cepat' then 3 when 'baru' then 4 else 5 end, greatest(stock, 0) * cost desc), '[]'::jsonb) from cls)) );
end $function$;

CREATE OR REPLACE FUNCTION auth.uid()
 RETURNS uuid
 LANGUAGE sql
 STABLE
AS $function$
  select 
  coalesce(
    nullif(current_setting('request.jwt.claim.sub', true), ''),
    (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')
  )::uuid
$function$;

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

SELECT set_config('request.jwt.claims',json_build_object('sub',sid(2),'role','authenticated')::text,true);
UPDATE purchase_lines l SET name=p.name FROM products p WHERE p.id=l.product_id;
-- Old sale day to test date basis. Keep original journal dates consistent by setting before posting baseline in future fixture revisions.
CREATE TEMP TABLE b2_open(id uuid PRIMARY KEY,master numeric,branch_old numeric,unit_cost numeric) ON COMMIT DROP;
INSERT INTO b2_open SELECT p.id,p.stock,sl.qty,p.cost FROM products p LEFT JOIN stock_levels sl ON sl.product_id=p.id AND sl.branch_id=sid(3) WHERE p.id IN(SELECT sid(i) FROM generate_series(101,115)i);
CREATE TEMP TABLE b2_pack(id uuid PRIMARY KEY,conv integer,unit_new text) ON COMMIT DROP;
INSERT INTO b2_pack SELECT sid(600+i),(ARRAY[12,11,10,10,16,10,16,6,6])[i],'rtg' FROM generate_series(1,9)i;
CREATE TEMP TABLE b2_sale ON COMMIT DROP AS
SELECT l.*,s.number,s.sale_date,s.branch_id,p.name current_name,p.cost current_cost,COALESCE(t.conv,l.unit_qty) new_conv,CASE WHEN l.cost=0 AND p.cost>0 THEN p.cost ELSE l.cost END new_cost,COALESCE(t.unit_new,l.unit) new_unit
FROM public.sale_lines l JOIN public.sales s ON s.id=l.sale_id JOIN public.products p ON p.id=l.product_id LEFT JOIN b2_pack t ON t.id=l.id
WHERE l.kos_id=sid(1) AND s.kos_id=l.kos_id AND p.kos_id=l.kos_id AND s.status='selesai' AND(t.id IS NOT NULL OR(l.cost=0 AND p.cost>0));
ALTER TABLE b2_sale ADD PRIMARY KEY(id);
CREATE TEMP TABLE b2_note(id uuid PRIMARY KEY,move_id uuid UNIQUE,base_qty numeric,unit_cost numeric) ON COMMIT DROP;
INSERT INTO b2_note SELECT l.id,m.id,l.qty_received*l.unit_qty,p.cost FROM purchase_lines l JOIN products p ON p.id=l.product_id JOIN stock_moves m ON m.ref_id=l.purchase_id AND m.product_id=l.product_id AND m.kind='beli' WHERE l.purchase_id=sid(700);
CREATE TEMP TABLE b2_journal_expected(st text,sid uuid,sys_key text,delta numeric,PRIMARY KEY(st,sid,sys_key)) ON COMMIT DROP;
INSERT INTO b2_journal_expected SELECT 'stock_move',m.id,x.key,x.sign*m.value FROM stock_moves m CROSS JOIN (VALUES ('persediaan',1),('selisih_persediaan',-1)) x(key,sign) WHERE m.product_id=sid(400) AND m.kind='koreksi';
INSERT INTO b2_journal_expected SELECT 'sale',sale_id,x.key,x.sign*delta FROM(SELECT sale_id,sum(round(qty*new_conv*new_cost,2)-round(qty*unit_qty*cost,2)) delta FROM b2_sale GROUP BY sale_id)g CROSS JOIN (VALUES ('hpp',1),('persediaan',-1))x(key,sign) WHERE delta<>0;
CREATE TEMP TABLE b2_baseline AS SELECT md5(string_agg(concat_ws('|',id,sale_id,product_id,unit,qty::text,unit_qty::text,cost::text,line_total::text,branch_id,new_conv::text,new_cost::text),E'\n' ORDER BY id)) fp,sum(round(qty*new_conv*new_cost,2)-round(qty*unit_qty*cost,2)) hpp_delta FROM b2_sale;
CREATE TEMP TABLE b2_initial_journal AS SELECT * FROM b2_journal_expected WHERE st='stock_move';
