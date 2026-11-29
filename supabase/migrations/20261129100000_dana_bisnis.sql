-- Manajemen Dana Bisnis (Business Fund Management Engine), permintaan pemilik 29 Nov 2026.
-- Keputusan pemilik 29 Nov 2026: pos dana = LABEL di atas saldo Kas + Bank (jurnal). Alokasi, isi, lepas, dan transfer antarpos
-- TIDAK membuat jurnal, beban, pendapatan, atau catatan kas. Pemakaian dana = transaksi lama (pengeluaran, belanja tunai/transfer,
-- prive, bayar pinjaman/pajak, bayar utang supplier) yang DITANDAI dengan pos sumbernya (fund_moves kind 'pakai' + source_type/source_id).
-- Σ saldo pos ≤ saldo Kas+Bank; selisihnya = "Belum dialokasikan" (boleh negatif bila kas turun di bawah total pos → peringatan).
-- Rumus tampilan & rekomendasi (rule engine) HANYA di lib/fundEngine.js; angka mentah SATU sumber: fund_core.
-- Paket: Ringkasan (kas, laba, Kas Bebas, Keuntungan Aman Dibagikan) untuk semua; pos/aturan/alokasi/target/transfer/proyeksi = fitur
-- `dana_bisnis` (Paket Bisnis & Pro). Paket turun: data tetap terbaca, menandai pemakaian & melepas dana tetap boleh, buat/ubah pos ditolak.

-- ---------- Fitur paket (dinamis, tidak menimpa daftar migrasi lain) ----------
update public.plan_versions v
set features = (select array_agg(distinct f order by f) from unnest(v.features || '{dana_bisnis}'::text[]) f)
where v.plan_key in ('bisnis', 'pro') and v.id = (public.plan_current(v.plan_key)).id;

do $$ begin
  execute format('create or replace function public.plan_feature_codes() returns text[] language sql immutable as $f$ select %L::text[] $f$',
    (select array_agg(distinct x) from unnest(public.plan_feature_codes() || '{dana_bisnis}'::text[]) x));
end $$;

do $$ declare d text; begin
  select pg_get_constraintdef(oid) into d from pg_constraint where conname = 'growth_rules_trigger_event_check';
  if position('FUND.MANAGEMENT.REQUESTED' in d) = 0 then
    alter table public.growth_rules drop constraint growth_rules_trigger_event_check;
    execute 'alter table public.growth_rules add constraint growth_rules_trigger_event_check ' || replace(d, ']))))', ', ''FUND.MANAGEMENT.REQUESTED''::text]))))');
  end if;
end $$;

do $$ declare d text; begin
  d := pg_get_functiondef('public.growth_event_feature(text)'::regprocedure);
  if position('FUND.MANAGEMENT.REQUESTED' in d) = 0 then
    if position(' end;' in d) = 0 then raise exception 'growth_event_feature: pola tidak ditemukan'; end if;
    execute regexp_replace(d, ' end;(\s*\$function\$)', ' when ''FUND.MANAGEMENT.REQUESTED'' then ''dana_bisnis'' end;\1');
  end if;
end $$;

insert into public.growth_rules(id, name, context, kind, from_plan, to_plan, to_months, trigger_event, title, message, cta, cta_secondary, priority, frequency_days, general, updated_by)
select 'UPGRADE.FUND.' || upper(p.k), 'Manajemen dana (' || p.n || ')', 'fitur', 'upgrade', p.k, 'bisnis', 1, 'FUND.MANAGEMENT.REQUESTED',
  'Atur laba ke pos dana yang jelas.',
  'Paket Bisnis membuka pos dana, aturan alokasi laba, target dana, transfer antarpos, proteksi dana darurat, dan proyeksi — tanpa mengubah pembukuan Anda.',
  'Upgrade ke Paket Bisnis', 'Nanti saja', 25, 7, false, 'sistem'
from (values ('gratis', 'Gratis'), ('dasar', 'Dasar')) as p(k, n)
on conflict (id) do nothing;

-- ---------- Tabel ----------
create table public.fund_pots (
  id uuid primary key default gen_random_uuid(),
  kos_id uuid not null references public.kos(id) on delete cascade,
  name text not null check (length(trim(name)) between 1 and 60),
  role text not null default 'lainnya' check (role in ('modal_kerja', 'operasional', 'darurat', 'pengembangan', 'investasi', 'kewajiban', 'pemilik', 'lainnya')),
  color text check (color is null or color ~ '^#[0-9A-Fa-f]{6}$'),
  protected boolean not null default false,          -- dana terproteksi: dikurangkan dari Kas Bebas, pemakaian/transfer keluar wajib alasan
  min_balance numeric(14,2) check (min_balance is null or min_balance >= 0),   -- saldo minimum pos (peringatan bila di bawahnya)
  target_amount numeric(14,2) check (target_amount is null or target_amount > 0),
  target_date date,
  note text check (note is null or length(note) <= 300),
  sort int not null default 0,
  archived_at timestamptz,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index fund_pots_kos on public.fund_pots(kos_id) where archived_at is null;
create unique index fund_pots_name on public.fund_pots(kos_id, lower(trim(name))) where archived_at is null;

-- Pengaturan per bisnis: aturan alokasi & batas minimum kas (tanpa angka bawaan).
create table public.fund_config (
  kos_id uuid primary key references public.kos(id) on delete cascade,
  mode text not null default 'manual' check (mode in ('manual', 'otomatis')),
  lines jsonb not null default '[]',                 -- [{pot_id, pct}] Σ pct ≤ 100; sisanya tetap di "Belum dialokasikan"
  min_cash numeric(14,2) check (min_cash is null or min_cash >= 0),
  version int not null default 0,
  updated_by uuid,
  updated_at timestamptz not null default now()
);

-- Satu kali alokasi laba per bulan (dibatalkan = status batal, gerakannya ikut batal).
create table public.fund_runs (
  id uuid primary key default gen_random_uuid(),
  kos_id uuid not null references public.kos(id) on delete cascade,
  period date not null check (period = date_trunc('month', period)::date),
  profit numeric(14,2) not null,                     -- laba bersih bulan itu (jurnal) saat dialokasikan
  available numeric(14,2) not null,                  -- kas belum dialokasikan saat itu
  total numeric(14,2) not null check (total >= 0),
  capped boolean not null default false,             -- dipotong karena kas belum dialokasikan < usulan
  source text not null default 'manual' check (source in ('manual', 'otomatis')),
  lines jsonb not null,                              -- [{pot_id, pct, amount}]
  note text check (note is null or length(note) <= 300),
  status text not null default 'aktif' check (status in ('aktif', 'batal')),
  void_reason text,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  voided_at timestamptz
);
create unique index fund_runs_period on public.fund_runs(kos_id, period) where status = 'aktif';

create table public.fund_moves (
  id uuid primary key default gen_random_uuid(),
  kos_id uuid not null references public.kos(id) on delete cascade,
  date date not null,
  kind text not null check (kind in ('alokasi', 'isi', 'lepas', 'transfer', 'pakai')),
  from_pot uuid references public.fund_pots(id),    -- null = Belum dialokasikan
  to_pot uuid references public.fund_pots(id),      -- null = Belum dialokasikan / keluar (pakai)
  amount numeric(14,2) not null check (amount > 0),
  run_id uuid references public.fund_runs(id),
  source_type text check (source_type in ('expense', 'purchase', 'cash_entry', 'debt_payment')),
  source_id uuid,
  note text check (note is null or length(note) <= 300),
  flags jsonb not null default '[]',                 -- peringatan saat dicatat (melebihi saldo, pos terproteksi, di atas batas aman)
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  voided_at timestamptz,
  void_reason text,
  constraint fund_moves_shape check (
    (kind in ('alokasi', 'isi') and from_pot is null and to_pot is not null and source_type is null) or
    (kind = 'lepas' and from_pot is not null and to_pot is null and source_type is null) or
    (kind = 'transfer' and from_pot is not null and to_pot is not null and from_pot <> to_pot and source_type is null) or
    (kind = 'pakai' and from_pot is not null and to_pot is null and source_type is not null and source_id is not null)),
  constraint fund_moves_run check ((kind = 'alokasi') = (run_id is not null))
);
create index fund_moves_kos on public.fund_moves(kos_id, date desc) where voided_at is null;
create index fund_moves_src on public.fund_moves(source_type, source_id) where voided_at is null;

do $$ declare t text; begin
  foreach t in array array['fund_pots', 'fund_config', 'fund_runs', 'fund_moves'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('create trigger zz_kos_open_guard before insert or update or delete on public.%I for each row execute function public.kos_open_guard()', t);
  end loop;
end $$;

-- ---------- Penjaga ----------
create or replace function public.fund_guard(p_kos uuid, p_write boolean)
returns void language plpgsql stable security definer set search_path = public as $$
begin
  if not member_in('finance', p_kos) then raise exception 'Tidak punya akses keuangan bisnis ini'; end if;
  if p_write and not plan_has(p_kos, 'dana_bisnis') then
    raise exception 'BATAS_PAKET: Pos dana, aturan alokasi, dan target dana tersedia mulai Paket Bisnis.'; end if;
end $$;

-- ---------- Sumber pemakaian dana (transaksi lama yang mengeluarkan uang) ----------
-- SATU daftar dipakai untuk validasi tanda, daftar "belum ditandai", dan riwayat. value = uang keluar saat ini (0/null = dihapus/batal).
create or replace function public.fund_sources(p_kos uuid, p_from date, p_to date, p_type text default null, p_id uuid default null)
returns table(source_type text, source_id uuid, src_date date, descr text, value numeric, impact text, cat text, account text)
language sql stable security definer set search_path = public as $$
  select 'expense', e.id, e.date, coalesce(nullif(e.description, ''), c.name, 'Pengeluaran'), e.amount,
         case e.kind when 'modal' then 'Aset tetap' when 'non_operasional' then 'Beban lain' else 'Beban operasional' end,
         case e.kind when 'modal' then 'investasi' else 'operasional' end, e.account
  from expenses e left join expense_categories c on c.id = e.category_id
  where e.kos_id = p_kos and (p_type is null or p_type = 'expense') and (p_id is null or e.id = p_id)
    and (p_id is not null or e.date between p_from and p_to)
  union all
  select 'purchase', p.id, p.purchase_date, 'Belanja ' || p.number || coalesce(' · ' || ct.name, ''), p.total, 'Persediaan', 'modal_kerja',
         case p.pay_method when 'transfer' then 'bank' else 'kas' end
  from purchases p left join contacts ct on ct.id = p.contact_id
  where p.kos_id = p_kos and p.pay_method in ('tunai', 'transfer') and p.status in ('selesai', 'sebagian') and p.total > 0
    and (p_type is null or p_type = 'purchase') and (p_id is null or p.id = p_id)
    and (p_id is not null or p.purchase_date between p_from and p_to)
  union all
  select 'cash_entry', x.id, x.date,
         coalesce(nullif(x.description, ''), case x.kind when 'prive' then 'Pengambilan pemilik' when 'bayar_pinjaman' then 'Bayar pinjaman' else 'Setor pajak' end),
         x.amount, case x.kind when 'prive' then 'Prive pemilik' when 'bayar_pinjaman' then 'Kewajiban pinjaman' else 'Kewajiban pajak' end,
         case x.kind when 'prive' then 'pemilik' else 'kewajiban' end, x.account
  from cash_entries x
  where x.kos_id = p_kos and x.kind in ('prive', 'bayar_pinjaman', 'bayar_pajak')
    and (p_type is null or p_type = 'cash_entry') and (p_id is null or x.id = p_id)
    and (p_id is not null or x.date between p_from and p_to)
  union all
  select 'debt_payment', d.id, d.date, 'Bayar utang' || coalesce(' · ' || ct.name, ''), d.amount, 'Utang supplier', 'kewajiban', d.account
  from debt_payments d left join contacts ct on ct.id = d.contact_id
  where d.kos_id = p_kos and d.kind = 'utang' and d.status = 'selesai'
    and (p_type is null or p_type = 'debt_payment') and (p_id is null or d.id = p_id)
    and (p_id is not null or d.date between p_from and p_to);
$$;
revoke execute on function public.fund_sources(uuid, date, date, text, uuid) from public, anon, authenticated;

-- Nilai efektif setiap gerak 'pakai': sumber hilang/batal → 0; total tanda melebihi nilai sumber (sumber diubah) → dibagi sebanding.
create or replace function public.fund_moves_eff(p_kos uuid)
returns table(id uuid, kind text, date date, from_pot uuid, to_pot uuid, amount numeric, eff numeric, source_type text, source_id uuid,
              src_ok boolean, src_value numeric, descr text, impact text, run_id uuid, note text, flags jsonb, created_at timestamptz, created_by uuid)
language sql stable security definer set search_path = public as $$
  with m as (select * from fund_moves where kos_id = p_kos and voided_at is null),
  u as (select source_type, source_id, sum(amount) tagged from m where kind = 'pakai' group by 1, 2),
  s as (select f.* from u cross join lateral fund_sources(p_kos, null, null, u.source_type, u.source_id) f)
  select m.id, m.kind, m.date, m.from_pot, m.to_pot, m.amount,
         case when m.kind <> 'pakai' then m.amount
              when s.source_id is null or coalesce(s.value, 0) <= 0 then 0
              when u.tagged > s.value then round(m.amount * s.value / u.tagged, 2) else m.amount end,
         m.source_type, m.source_id, case when m.kind = 'pakai' then s.source_id is not null and s.value > 0 end, s.value, s.descr, s.impact,
         m.run_id, m.note, m.flags, m.created_at, m.created_by
  from m left join u on u.source_type = m.source_type and u.source_id = m.source_id
         left join s on s.source_type = m.source_type and s.source_id = m.source_id;
$$;
revoke execute on function public.fund_moves_eff(uuid) from public, anon, authenticated;

create or replace function public.fund_pot_balance(p_kos uuid, p_pot uuid)
returns numeric language sql stable security definer set search_path = public as $$
  select coalesce(sum(case when to_pot = p_pot then eff else 0 end) - sum(case when from_pot = p_pot then eff else 0 end), 0)
  from fund_moves_eff(p_kos) where to_pot = p_pot or from_pot = p_pot;
$$;
revoke execute on function public.fund_pot_balance(uuid, uuid) from public, anon, authenticated;

-- Saldo Kas + Bank dari jurnal (sama dengan Analisis/Pembukuan) per tanggal.
create or replace function public.fund_cash_at(p_kos uuid, p_date date)
returns numeric language sql stable security definer set search_path = public as $$
  select coalesce(sum(l.debit - l.credit), 0)
  from acct_lines l join acct_entries e on e.id = l.entry_id join acct_accounts a on a.id = l.account_id
  where l.kos_id = p_kos and a.type = 'aset' and a.sys_key in ('kas', 'bank') and e.entry_date <= p_date;
$$;
revoke execute on function public.fund_cash_at(uuid, date) from public, anon, authenticated;

-- Laba bersih (Σ pendapatan − Σ beban jurnal) pada rentang tanggal — sama dengan biz_financials/Pembukuan.
create or replace function public.fund_profit(p_kos uuid, p_from date, p_to date)
returns numeric language sql stable security definer set search_path = public as $$
  select coalesce(sum(case when a.type = 'pendapatan' then l.credit - l.debit else l.credit - l.debit end), 0)
  from acct_lines l join acct_entries e on e.id = l.entry_id join acct_accounts a on a.id = l.account_id
  where l.kos_id = p_kos and a.type in ('pendapatan', 'beban') and e.entry_date between coalesce(p_from, '1900-01-01') and p_to;
$$;
revoke execute on function public.fund_profit(uuid, date, date) from public, anon, authenticated;

-- Kewajiban jatuh tempo dalam p_days hari: utang supplier terbuka (jatuh tempo ≤ batas atau tanpa tempo), cicilan/pelunasan pinjaman,
-- utang pajak (PPh final terutang + PPN keluaran − PPN masukan, tidak negatif). Rincian ikut dikirim untuk drill-down.
create or replace function public.fund_obligations(p_kos uuid, p_days int)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_today date := (now() at time zone 'Asia/Jakarta')::date; v_lim date; v_sup jsonb; v_loan jsonb; v_tax numeric; v_pph numeric; v_ppn numeric;
begin
  v_lim := v_today + p_days;
  select coalesce(jsonb_agg(jsonb_build_object('contact', c.name, 'number', p.number, 'doc_type', p.doc_type, 'doc_id', p.doc_id, 'due', p.due_date,
                     'amount', round(p.open_amount, 2), 'lewat', p.due_date is not null and p.due_date < v_today) order by p.due_date nulls first), '[]')
  into v_sup
  from payable_open(p_kos) p left join contacts c on c.id = p.contact_id
  where p.open_amount > 0 and (p.due_date is null or p.due_date <= v_lim);
  select coalesce(jsonb_agg(jsonb_build_object('lender', q.lender, 'id', q.id, 'due', q.due_date, 'sisa', q.sisa, 'amount', q.due_amt)), '[]') into v_loan
  from (select l.id, l.lender, l.due_date,
               greatest(l.principal - coalesce((select sum(x.amount - x.interest) from cash_entries x where x.loan_id = l.id and x.kind = 'bayar_pinjaman'), 0), 0) sisa,
               l.installment
        from loans l where l.kos_id = p_kos and l.status = 'aktif') q0
  cross join lateral (select q0.id, q0.lender, q0.due_date, q0.sisa,
         round(case when q0.sisa <= 0 then 0
                    when q0.due_date is not null and q0.due_date <= v_lim then q0.sisa
                    when q0.installment is not null then least(q0.installment * greatest(ceil(p_days / 30.0), 1), q0.sisa)
                    else 0 end, 2) due_amt) q
  where q.due_amt > 0;
  select coalesce(sum(l.credit - l.debit) filter (where a.sys_key = 'utang_pph'), 0),
         coalesce(sum(l.credit - l.debit) filter (where a.sys_key in ('ppn_keluaran', 'ppn_masukan')), 0)
  into v_pph, v_ppn
  from acct_lines l join acct_entries e on e.id = l.entry_id join acct_accounts a on a.id = l.account_id
  where l.kos_id = p_kos and a.sys_key in ('utang_pph', 'ppn_keluaran', 'ppn_masukan') and e.entry_date <= v_today;
  v_tax := greatest(v_pph, 0) + greatest(v_ppn, 0);
  return jsonb_build_object('hari', p_days,
    'utang_usaha', coalesce((select sum((x->>'amount')::numeric) from jsonb_array_elements(v_sup) x), 0),
    'pinjaman', coalesce((select sum((x->>'amount')::numeric) from jsonb_array_elements(v_loan) x), 0),
    'pajak', round(v_tax, 2), 'pph', round(greatest(v_pph, 0), 2), 'ppn', round(greatest(v_ppn, 0), 2),
    'supplier', v_sup, 'loans', v_loan);
end $$;
revoke execute on function public.fund_obligations(uuid, int) from public, anon, authenticated;

-- ---------- Inti: SATU sumber angka Manajemen Dana ----------
-- p_month = bulan yang ditampilkan (awal bulan). Bulan berjalan = s.d. hari ini.
create or replace function public.fund_core(p_kos uuid, p_month date)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_today date := (now() at time zone 'Asia/Jakarta')::date; v_m date := date_trunc('month', coalesce(p_month, v_today))::date;
        v_end date; v_cash numeric; v_base jsonb; v_obl jsonb; v_cfg fund_config; v_pots jsonb; v_sum numeric;
        v_profit numeric; v_prev numeric; v_cum numeric; v_prive numeric; v_series jsonb; v_moves jsonb; v_runs jsonb;
        v_res jsonb; v_untag jsonb; v_feat boolean := plan_has(p_kos, 'dana_bisnis'); v_prevm date;
begin
  v_end := least((v_m + interval '1 month')::date - 1, v_today); v_prevm := (v_m - interval '1 month')::date;
  v_cash := fund_cash_at(p_kos, v_today);
  v_base := scenario_baseline_core(p_kos);
  v_obl := fund_obligations(p_kos, 30);
  select * into v_cfg from fund_config where kos_id = p_kos;
  v_profit := fund_profit(p_kos, v_m, v_end);
  v_prev := fund_profit(p_kos, v_prevm, v_m - 1);
  v_cum := fund_profit(p_kos, null, v_today);
  v_prive := coalesce((select sum(amount) from cash_entries where kos_id = p_kos and kind = 'prive' and date <= v_today), 0);

  with e as (select * from fund_moves_eff(p_kos)),
  b as (select p.id, coalesce(sum(case when e.to_pot = p.id then e.eff else 0 end) - sum(case when e.from_pot = p.id then e.eff else 0 end), 0) bal,
               coalesce(sum(e.eff) filter (where e.from_pot = p.id and e.kind = 'pakai' and e.date between v_m and v_end), 0) used_m,
               coalesce(sum(e.eff) filter (where e.to_pot = p.id and e.kind in ('alokasi', 'isi') and e.date between v_m and v_end), 0) in_m
        from fund_pots p left join e on e.to_pot = p.id or e.from_pot = p.id
        where p.kos_id = p_kos and p.archived_at is null group by p.id)
  select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'role', p.role, 'color', p.color, 'protected', p.protected,
           'min_balance', p.min_balance, 'target_amount', p.target_amount, 'target_date', p.target_date, 'note', p.note, 'sort', p.sort,
           'balance', round(b.bal, 2), 'used_month', round(b.used_m, 2), 'in_month', round(b.in_m, 2)) order by p.sort, p.created_at), '[]'),
         coalesce(sum(b.bal), 0)
  into v_pots, v_sum
  from fund_pots p join b on b.id = p.id;

  -- Saldo Kas+Bank akhir bulan (12 bulan terakhir s.d. bulan dipilih) untuk grafik perkembangan.
  select jsonb_agg(jsonb_build_object('month', m, 'cash', fund_cash_at(p_kos, least((m + interval '1 month')::date - 1, v_today))) order by m)
  into v_series from generate_series((v_m - interval '11 months')::date, v_m, interval '1 month') g(g0) cross join lateral (select g0::date m) x;

  select coalesce(jsonb_agg(r order by (r->>'created_at') desc), '[]') into v_moves from (
    select jsonb_build_object('id', e.id, 'kind', e.kind, 'date', e.date, 'from_pot', e.from_pot, 'to_pot', e.to_pot, 'amount', e.amount, 'eff', e.eff,
             'source_type', e.source_type, 'source_id', e.source_id, 'src_ok', e.src_ok, 'descr', e.descr, 'impact', e.impact, 'note', e.note,
             'flags', e.flags, 'created_at', e.created_at) r
    from fund_moves_eff(p_kos) e order by e.date desc, e.created_at desc limit 12) q;

  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'period', period, 'profit', profit, 'total', total, 'capped', capped, 'source', source,
           'lines', lines, 'created_at', created_at) order by period desc), '[]') into v_runs
  from (select * from fund_runs where kos_id = p_kos and status = 'aktif' order by period desc limit 12) r;

  -- Uang keluar 60 hari terakhir yang belum ditandai pos (untuk saran & tindak lanjut)
  select jsonb_build_object('jumlah', count(*), 'nilai', coalesce(round(sum(s.value - coalesce(t.tagged, 0)), 2), 0)) into v_untag
  from fund_sources(p_kos, v_today - 60, v_today) s
  left join (select source_type, source_id, sum(amount) tagged from fund_moves where kos_id = p_kos and kind = 'pakai' and voided_at is null group by 1, 2) t
    on t.source_type = s.source_type and t.source_id = s.source_id
  where s.value > coalesce(t.tagged, 0);

  v_res := jsonb_build_object(
    'tanggal', v_today, 'bulan', v_m, 'sampai', v_end, 'fitur', v_feat,
    'kas', round(v_cash, 2),
    'kas_bulan_lalu', round(fund_cash_at(p_kos, v_m - 1), 2),
    'laba', round(v_profit, 2), 'laba_bulan_lalu', round(v_prev, 2),
    'laba_kumulatif', round(v_cum, 2), 'prive_kumulatif', round(v_prive, 2),
    'rata', jsonb_build_object('bulan_data', v_base->'bulan_data', 'hpp', v_base->'hpp', 'beban_operasional', v_base->'beban_operasional',
             'pendapatan', v_base->'pendapatan', 'pendapatan_lain', v_base->'pendapatan_lain', 'beban_lain', v_base->'beban_lain',
             'bunga', v_base->'bunga', 'pajak', v_base->'pajak', 'pokok_bulanan', v_base->'pokok_bulanan', 'penyusutan', v_base->'penyusutan'),
    'kewajiban', v_obl,
    'min_cash', v_cfg.min_cash, 'mode', coalesce(v_cfg.mode, 'manual'), 'rules', coalesce(v_cfg.lines, '[]'), 'rules_version', coalesce(v_cfg.version, 0),
    'pots', case when v_feat or jsonb_array_length(v_pots) > 0 then v_pots else '[]' end,
    'total_pos', round(v_sum, 2), 'belum_dialokasikan', round(v_cash - v_sum, 2),
    'series', v_series, 'moves', v_moves, 'runs', v_runs,
    'alokasi_bulan_lalu', (select jsonb_build_object('id', id, 'total', total) from fund_runs where kos_id = p_kos and period = v_prevm and status = 'aktif'),
    'belum_ditandai', v_untag);
  return v_res || jsonb_build_object('aman', fund_safe_from(v_res));
end $$;
revoke execute on function public.fund_core(uuid, date) from public, anon, authenticated;

create or replace function public.fund_overview(p_kos uuid, p_month date default null)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  perform fund_guard(p_kos, false);
  perform acct_sync_internal(p_kos);
  return fund_core(p_kos, p_month);
end $$;

-- ---------- Pos dana ----------
create or replace function public.fund_pot_save(p_kos uuid, p jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_id uuid := nullif(p->>'id', '')::uuid; r fund_pots; v_old jsonb; v_name text := trim(coalesce(p->>'name', ''));
        v_target numeric := nullif(p->>'target_amount', '')::numeric; v_min numeric := nullif(p->>'min_balance', '')::numeric;
begin
  perform fund_guard(p_kos, true);
  if length(v_name) not between 1 and 60 then raise exception 'Nama pos wajib diisi (maks. 60 huruf)'; end if;
  if v_target is not null and v_target <= 0 then raise exception 'Target dana harus lebih dari 0 (kosongkan bila tanpa target)'; end if;
  if v_min is not null and v_min < 0 then raise exception 'Saldo minimum tidak boleh negatif'; end if;
  if v_id is null and (select count(*) from fund_pots where kos_id = p_kos and archived_at is null) >= 20 then
    raise exception 'Maksimal 20 pos dana aktif'; end if;
  perform pg_advisory_xact_lock(hashtext('fund:' || p_kos));
  if exists (select 1 from fund_pots where kos_id = p_kos and archived_at is null and lower(trim(name)) = lower(v_name) and id is distinct from v_id) then
    raise exception 'Nama pos "%" sudah dipakai', v_name; end if;
  if v_id is null then
    insert into fund_pots(kos_id, name, role, color, protected, min_balance, target_amount, target_date, note, sort)
    values (p_kos, v_name, coalesce(nullif(p->>'role', ''), 'lainnya'), nullif(p->>'color', ''), coalesce((p->>'protected')::boolean, false),
            v_min, v_target, nullif(p->>'target_date', '')::date, nullif(trim(coalesce(p->>'note', '')), ''),
            coalesce((p->>'sort')::int, (select coalesce(max(sort), 0) + 1 from fund_pots where kos_id = p_kos)))
    returning * into r;
    perform config_log(p_kos, 'buat_pos_dana', r.name, null, to_jsonb(r) - 'kos_id', null, 'rendah', null);
  else
    select * into r from fund_pots where id = v_id and kos_id = p_kos and archived_at is null;
    if r.id is null then raise exception 'Pos dana tidak ditemukan'; end if;
    v_old := to_jsonb(r) - 'kos_id';
    update fund_pots set name = v_name, role = coalesce(nullif(p->>'role', ''), role), color = nullif(p->>'color', ''),
           protected = coalesce((p->>'protected')::boolean, protected), min_balance = v_min, target_amount = v_target,
           target_date = nullif(p->>'target_date', '')::date, note = nullif(trim(coalesce(p->>'note', '')), ''),
           sort = coalesce((p->>'sort')::int, sort), updated_at = now()
    where id = v_id returning * into r;
    perform config_log(p_kos, 'ubah_pos_dana', r.name, v_old, to_jsonb(r) - 'kos_id', null, case when (v_old->>'protected')::boolean and not r.protected then 'sedang' else 'rendah' end, null);
  end if;
  return jsonb_build_object('id', r.id);
end $$;

-- Arsipkan pos: saldo harus 0 (lepas dulu ke Belum dialokasikan). Dipakai di aturan → dikeluarkan dari aturan.
create or replace function public.fund_pot_archive(p_kos uuid, p_pot uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare r fund_pots; v_bal numeric;
begin
  perform fund_guard(p_kos, false);
  select * into r from fund_pots where id = p_pot and kos_id = p_kos and archived_at is null;
  if r.id is null then raise exception 'Pos dana tidak ditemukan'; end if;
  perform pg_advisory_xact_lock(hashtext('fund:' || p_kos));
  v_bal := fund_pot_balance(p_kos, p_pot);
  if v_bal <> 0 then raise exception 'Saldo pos masih Rp %. Lepas atau pindahkan saldonya dulu.', to_char(v_bal, 'FM999G999G999G990'); end if;
  update fund_pots set archived_at = now(), updated_at = now() where id = p_pot;
  update fund_config set lines = coalesce((select jsonb_agg(x) from jsonb_array_elements(lines) x where x->>'pot_id' <> p_pot::text), '[]'),
         version = version + 1, updated_at = now(), updated_by = auth.uid() where kos_id = p_kos;
  perform config_log(p_kos, 'arsip_pos_dana', r.name, null, null, null, 'rendah', null);
  return jsonb_build_object('ok', true);
end $$;

-- Pos bawaan usulan (dibuat HANYA saat pemilik mengetuk; tanpa saldo & tanpa persen).
create or replace function public.fund_pots_seed(p_kos uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_type text; n int := 0; r record;
begin
  perform fund_guard(p_kos, true);
  if exists (select 1 from fund_pots where kos_id = p_kos and archived_at is null) then raise exception 'Pos dana sudah ada'; end if;
  select business_type into v_type from kos where id = p_kos;
  for r in select * from (values
      (1, case v_type when 'properti' then 'Perawatan & Operasional' else 'Modal Kerja' end, case v_type when 'properti' then 'operasional' else 'modal_kerja' end, '#15803D', false),
      (2, 'Operasional', 'operasional', '#2563EB', false),
      (3, 'Dana Darurat', 'darurat', '#D97706', true),
      (4, 'Pengembangan Bisnis', 'pengembangan', '#7C3AED', false),
      (5, 'Investasi Aset', 'investasi', '#0D9488', false),
      (6, 'Utang & Pajak', 'kewajiban', '#EA580C', true),
      (7, 'Dana Pemilik', 'pemilik', '#64748B', false)) x(s, name, role, color, prot)
    where not (v_type = 'properti' and x.s = 2) loop
    insert into fund_pots(kos_id, name, role, color, protected, sort) values (p_kos, r.name, r.role, r.color, r.prot, r.s);
    n := n + 1;
  end loop;
  perform config_log(p_kos, 'buat_pos_dana', n || ' pos bawaan', null, null, null, 'rendah', null);
  return jsonb_build_object('dibuat', n);
end $$;

-- ---------- Aturan alokasi & batas minimum kas ----------
create or replace function public.fund_rules_save(p_kos uuid, p_mode text, p_lines jsonb, p_min_cash numeric)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_clean jsonb := '[]'; x jsonb; v_sum numeric := 0; v_old fund_config; v_seen uuid[] := '{}'; v_pot uuid; v_pct numeric;
begin
  perform fund_guard(p_kos, true);
  if coalesce(p_mode, 'manual') not in ('manual', 'otomatis') then raise exception 'Mode tidak dikenal'; end if;
  if p_min_cash is not null and p_min_cash < 0 then raise exception 'Batas minimum kas tidak boleh negatif'; end if;
  if jsonb_typeof(coalesce(p_lines, '[]')) <> 'array' then raise exception 'Format aturan tidak valid'; end if;
  for x in select * from jsonb_array_elements(coalesce(p_lines, '[]')) loop
    v_pot := nullif(x->>'pot_id', '')::uuid; v_pct := round(coalesce((x->>'pct')::numeric, 0), 2);
    if v_pct = 0 then continue; end if;
    if v_pct < 0 or v_pct > 100 then raise exception 'Persen tiap pos harus 0–100'; end if;
    if v_pot is null or not exists (select 1 from fund_pots where id = v_pot and kos_id = p_kos and archived_at is null) then raise exception 'Pos dana di aturan tidak ditemukan'; end if;
    if v_pot = any(v_seen) then raise exception 'Satu pos hanya boleh muncul sekali di aturan'; end if;
    v_seen := v_seen || v_pot; v_sum := v_sum + v_pct;
    v_clean := v_clean || jsonb_build_array(jsonb_build_object('pot_id', v_pot, 'pct', v_pct));
  end loop;
  if v_sum > 100 then raise exception 'Total persen aturan % %% melebihi 100%%', v_sum; end if;
  if p_mode = 'otomatis' and jsonb_array_length(v_clean) = 0 then raise exception 'Mode otomatis butuh minimal satu pos dengan persen'; end if;
  perform pg_advisory_xact_lock(hashtext('fund:' || p_kos));
  select * into v_old from fund_config where kos_id = p_kos;
  insert into fund_config(kos_id, mode, lines, min_cash, version, updated_by, updated_at)
  values (p_kos, coalesce(p_mode, 'manual'), v_clean, p_min_cash, 1, auth.uid(), now())
  on conflict (kos_id) do update set mode = excluded.mode, lines = excluded.lines, min_cash = excluded.min_cash,
    version = fund_config.version + 1, updated_by = auth.uid(), updated_at = now();
  perform config_log(p_kos, 'ubah_aturan_dana', 'Aturan alokasi · ' || v_sum || '%',
    case when v_old.kos_id is not null then jsonb_build_object('mode', v_old.mode, 'lines', v_old.lines, 'min_cash', v_old.min_cash) end,
    jsonb_build_object('mode', p_mode, 'lines', v_clean, 'min_cash', p_min_cash), null, 'rendah', null);
  return jsonb_build_object('ok', true, 'total_pct', v_sum);
end $$;

-- Riwayat perubahan aturan & pos (dari config_history).
create or replace function public.fund_config_history(p_kos uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  perform fund_guard(p_kos, false);
  return coalesce((select jsonb_agg(jsonb_build_object('at', h.created_at, 'action', h.action, 'summary', h.target, 'reason', h.reason, 'before', h.before, 'after', h.after,
                    'by', (select coalesce(u.raw_user_meta_data->>'name', u.email) from auth.users u where u.id::text = h.actor::text))
                    order by h.created_at desc)
                   from (select * from config_history where kos_id = p_kos and action in ('buat_pos_dana', 'ubah_pos_dana', 'arsip_pos_dana', 'ubah_aturan_dana')
                         order by created_at desc limit 100) h), '[]');
end $$;

-- ---------- Alokasi laba ----------
-- Usulan: laba bersih bulan (sudah lewat) × persen aturan, dibatasi kas yang belum dialokasikan (pos tidak boleh melebihi uang nyata).
create or replace function public.fund_alloc_plan(p_kos uuid, p_period date, p_lines jsonb)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_today date := (now() at time zone 'Asia/Jakarta')::date; v_m date := date_trunc('month', p_period)::date; v_profit numeric;
        v_avail numeric; v_lines jsonb; v_out jsonb := '[]'; x jsonb; v_total numeric := 0; v_f numeric := 1; v_amt numeric; v_n int := 0; v_i int := 0;
        v_cash numeric; v_pots numeric; v_manual boolean;
begin
  if v_m >= date_trunc('month', v_today)::date then raise exception 'Alokasi laba hanya untuk bulan yang sudah selesai'; end if;
  v_profit := fund_profit(p_kos, v_m, (v_m + interval '1 month')::date - 1);
  v_cash := fund_cash_at(p_kos, v_today);
  select coalesce(sum(case when e.to_pot is not null then e.eff else 0 end) - sum(case when e.from_pot is not null then e.eff else 0 end), 0) into v_pots
  from fund_moves_eff(p_kos) e
  where (e.to_pot is null or exists (select 1 from fund_pots p where p.id = e.to_pot and p.archived_at is null))
    and (e.from_pot is null or exists (select 1 from fund_pots p where p.id = e.from_pot and p.archived_at is null));
  v_avail := greatest(round(v_cash - v_pots, 2), 0);
  v_manual := p_lines is not null and exists (select 1 from jsonb_array_elements(p_lines) y where y ? 'amount');
  v_lines := coalesce(p_lines, (select lines from fund_config where kos_id = p_kos), '[]');
  for x in select * from jsonb_array_elements(v_lines) loop
    if not exists (select 1 from fund_pots where id = (x->>'pot_id')::uuid and kos_id = p_kos and archived_at is null) then raise exception 'Pos dana di aturan tidak ditemukan'; end if;
    v_amt := case when v_manual then round(coalesce((x->>'amount')::numeric, 0), 0) else floor(greatest(v_profit, 0) * coalesce((x->>'pct')::numeric, 0) / 100) end;
    if v_amt < 0 then raise exception 'Nominal alokasi tidak boleh negatif'; end if;
    v_out := v_out || jsonb_build_array(jsonb_build_object('pot_id', x->>'pot_id', 'pct', x->'pct', 'amount', v_amt));
    v_total := v_total + v_amt;
  end loop;
  if v_manual and v_total > greatest(v_profit, 0) then raise exception 'Total alokasi melebihi laba bersih bulan itu'; end if;
  if v_total > v_avail and v_total > 0 then
    v_f := v_avail / v_total; v_total := 0; v_n := jsonb_array_length(v_out);
    select jsonb_agg(y || jsonb_build_object('amount', floor((y->>'amount')::numeric * v_f), 'usul', (y->>'amount')::numeric)) into v_out from jsonb_array_elements(v_out) y;
    select coalesce(sum((y->>'amount')::numeric), 0) into v_total from jsonb_array_elements(v_out) y;
  end if;
  return jsonb_build_object('period', v_m, 'profit', round(v_profit, 2), 'available', v_avail, 'total', v_total, 'capped', v_f < 1,
    'lines', v_out, 'sudah', (select jsonb_build_object('id', id, 'total', total, 'at', created_at) from fund_runs where kos_id = p_kos and period = v_m and status = 'aktif'));
end $$;
revoke execute on function public.fund_alloc_plan(uuid, date, jsonb) from public, anon, authenticated;

create or replace function public.fund_alloc_preview(p_kos uuid, p_period date, p_lines jsonb default null)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  perform fund_guard(p_kos, false);
  perform acct_sync_internal(p_kos);
  return fund_alloc_plan(p_kos, p_period, p_lines);
end $$;

create or replace function public.fund_alloc_run_core(p_kos uuid, p_period date, p_lines jsonb, p_note text, p_source text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v jsonb; v_run uuid; x jsonb; v_date date;
begin
  perform pg_advisory_xact_lock(hashtext('fund:' || p_kos));
  v := fund_alloc_plan(p_kos, p_period, p_lines);
  if v->'sudah' <> 'null'::jsonb then raise exception 'Laba bulan ini sudah dialokasikan. Batalkan alokasi lama dulu bila ingin mengulang.'; end if;
  if (v->>'profit')::numeric <= 0 then raise exception 'Laba bersih bulan itu tidak positif, tidak ada yang dialokasikan'; end if;
  if (v->>'total')::numeric <= 0 then raise exception 'Tidak ada nominal yang bisa dialokasikan (aturan kosong atau kas belum dialokasikan habis)'; end if;
  v_date := least((now() at time zone 'Asia/Jakarta')::date, ((v->>'period')::date + interval '1 month')::date);
  insert into fund_runs(kos_id, period, profit, available, total, capped, source, lines, note)
  values (p_kos, (v->>'period')::date, (v->>'profit')::numeric, (v->>'available')::numeric, (v->>'total')::numeric, (v->>'capped')::boolean,
          p_source, v->'lines', nullif(trim(coalesce(p_note, '')), ''))
  returning id into v_run;
  for x in select * from jsonb_array_elements(v->'lines') loop
    if (x->>'amount')::numeric > 0 then
      insert into fund_moves(kos_id, date, kind, to_pot, amount, run_id, note)
      values (p_kos, v_date, 'alokasi', (x->>'pot_id')::uuid, (x->>'amount')::numeric, v_run, 'Alokasi laba ' || to_char((v->>'period')::date, 'MM/YYYY'));
    end if;
  end loop;
  return v || jsonb_build_object('id', v_run);
end $$;
revoke execute on function public.fund_alloc_run_core(uuid, date, jsonb, text, text) from public, anon, authenticated;

create or replace function public.fund_alloc_run(p_kos uuid, p_period date, p_lines jsonb default null, p_note text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  perform fund_guard(p_kos, true);
  perform acct_sync_internal(p_kos);
  return fund_alloc_run_core(p_kos, p_period, p_lines, p_note, 'manual');
end $$;

create or replace function public.fund_alloc_void(p_kos uuid, p_run uuid, p_reason text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare r fund_runs;
begin
  perform fund_guard(p_kos, false);
  if length(trim(coalesce(p_reason, ''))) < 3 then raise exception 'Alasan pembatalan wajib diisi'; end if;
  select * into r from fund_runs where id = p_run and kos_id = p_kos and status = 'aktif';
  if r.id is null then raise exception 'Alokasi tidak ditemukan'; end if;
  perform pg_advisory_xact_lock(hashtext('fund:' || p_kos));
  -- Dana yang sudah dipindah/terpakai tidak bisa "dibatalkan alokasinya": pindahkan kembali dulu agar tidak ada pos minus.
  if exists (select 1 from fund_moves m where m.run_id = p_run and m.voided_at is null and fund_pot_balance(p_kos, m.to_pot) < m.amount) then
    raise exception 'Sebagian dana alokasi ini sudah dipindah atau dipakai. Kembalikan dulu ke pos asalnya sebelum membatalkan.'; end if;
  update fund_runs set status = 'batal', void_reason = trim(p_reason), voided_at = now() where id = p_run;
  update fund_moves set voided_at = now(), void_reason = trim(p_reason) where run_id = p_run and voided_at is null;
  perform config_log(p_kos, 'batal_alokasi_dana', 'Alokasi laba ' || to_char(r.period, 'MM/YYYY'), jsonb_build_object('total', r.total), null, trim(p_reason), 'sedang', null);
  return jsonb_build_object('ok', true);
end $$;

-- Otomatis (cron harian, service role): alokasikan laba bulan lalu untuk bisnis mode otomatis yang berhak & belum dialokasikan.
create or replace function public.fund_auto_tick(p_limit int default 300)
returns jsonb language plpgsql security definer set search_path = public as $$
declare k record; v_prev date := (date_trunc('month', (now() at time zone 'Asia/Jakarta')::date) - interval '1 month')::date; n int := 0; s int := 0; f int := 0;
begin
  for k in select c.kos_id from fund_config c join kos o on o.id = c.kos_id
           where c.mode = 'otomatis' and o.closed_at is null and coalesce(o.setup_status, 'active') = 'active'
             and not exists (select 1 from fund_runs r where r.kos_id = c.kos_id and r.period = v_prev and r.status = 'aktif')
           limit p_limit loop
    n := n + 1;
    begin
      if not plan_has(k.kos_id, 'dana_bisnis') then s := s + 1; continue; end if;
      perform acct_sync_internal(k.kos_id);
      if fund_profit(k.kos_id, v_prev, (v_prev + interval '1 month')::date - 1) <= 0 then s := s + 1; continue; end if;
      perform fund_alloc_run_core(k.kos_id, v_prev, null, 'Otomatis dari aturan alokasi', 'otomatis');
    exception when others then f := f + 1;
    end;
  end loop;
  return jsonb_build_object('diperiksa', n, 'dilewati', s, 'gagal', f);
end $$;
revoke execute on function public.fund_auto_tick(int) from public, anon, authenticated;
grant execute on function public.fund_auto_tick(int) to service_role;

-- ---------- Isi, lepas, transfer antarpos ----------
create or replace function public.fund_move(p_kos uuid, p jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_kind text := p->>'kind'; v_from uuid := nullif(p->>'from_pot', '')::uuid; v_to uuid := nullif(p->>'to_pot', '')::uuid;
        v_amt numeric := round(coalesce((p->>'amount')::numeric, 0), 2); v_note text := nullif(trim(coalesce(p->>'note', '')), '');
        v_today date := (now() at time zone 'Asia/Jakarta')::date; v_bal numeric; v_core jsonb; pf fund_pots; pt fund_pots; v_id uuid; v_flags jsonb := '[]';
begin
  if v_kind not in ('isi', 'lepas', 'transfer') then raise exception 'Jenis gerak dana tidak dikenal'; end if;
  perform fund_guard(p_kos, v_kind <> 'lepas');
  if v_amt <= 0 then raise exception 'Nominal harus lebih dari 0'; end if;
  perform pg_advisory_xact_lock(hashtext('fund:' || p_kos));
  if v_from is not null then
    select * into pf from fund_pots where id = v_from and kos_id = p_kos and archived_at is null;
    if pf.id is null then raise exception 'Pos asal tidak ditemukan'; end if;
    v_bal := fund_pot_balance(p_kos, v_from);
    if v_amt > v_bal then raise exception 'Saldo pos % hanya Rp %', pf.name, to_char(greatest(v_bal, 0), 'FM999G999G999G990'); end if;
    if pf.protected and (v_note is null or length(v_note) < 3) then raise exception 'Pos % terproteksi: tulis alasan memindahkan dananya', pf.name; end if;
    if pf.protected then v_flags := v_flags || '["pos_terproteksi"]'; end if;
    if pf.min_balance is not null and v_bal - v_amt < pf.min_balance then v_flags := v_flags || '["di_bawah_minimum"]'; end if;
  end if;
  if v_to is not null then
    select * into pt from fund_pots where id = v_to and kos_id = p_kos and archived_at is null;
    if pt.id is null then raise exception 'Pos tujuan tidak ditemukan'; end if;
  end if;
  if v_kind = 'isi' then
    if v_from is not null or v_to is null then raise exception 'Isi pos butuh pos tujuan'; end if;
    v_core := jsonb_build_object('kas', fund_cash_at(p_kos, v_today));
    select (v_core->>'kas')::numeric - coalesce(sum(fund_pot_balance(p_kos, id)), 0) into v_bal from fund_pots where kos_id = p_kos and archived_at is null;
    if v_amt > v_bal then raise exception 'Kas yang belum dialokasikan hanya Rp %', to_char(greatest(v_bal, 0), 'FM999G999G999G990'); end if;
  elsif v_kind = 'lepas' then
    if v_from is null or v_to is not null then raise exception 'Lepas dana butuh pos asal'; end if;
  else
    if v_from is null or v_to is null or v_from = v_to then raise exception 'Transfer butuh pos asal dan tujuan yang berbeda'; end if;
  end if;
  insert into fund_moves(kos_id, date, kind, from_pot, to_pot, amount, note, flags)
  values (p_kos, v_today, v_kind, v_from, v_to, v_amt, v_note, v_flags) returning id into v_id;
  return jsonb_build_object('id', v_id, 'flags', v_flags);
end $$;

create or replace function public.fund_move_void(p_kos uuid, p_move uuid, p_reason text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare m fund_moves;
begin
  perform fund_guard(p_kos, false);
  if length(trim(coalesce(p_reason, ''))) < 3 then raise exception 'Alasan wajib diisi'; end if;
  select * into m from fund_moves where id = p_move and kos_id = p_kos and voided_at is null;
  if m.id is null then raise exception 'Catatan dana tidak ditemukan'; end if;
  if m.kind = 'alokasi' then raise exception 'Alokasi laba dibatalkan per bulan dari tab Alokasi Laba'; end if;
  perform pg_advisory_xact_lock(hashtext('fund:' || p_kos));
  -- Membatalkan isi/transfer masuk tidak boleh membuat pos tujuan minus.
  if m.to_pot is not null and fund_pot_balance(p_kos, m.to_pot) < m.amount then
    raise exception 'Dana di pos tujuan sudah terpakai. Pindahkan dana kembali dulu.'; end if;
  update fund_moves set voided_at = now(), void_reason = trim(p_reason) where id = p_move;
  return jsonb_build_object('ok', true);
end $$;

-- ---------- Pemakaian dana (tanda pada transaksi lama) ----------
-- Saran pos sumber: aturan tertulis — peran pos sesuai jenis transaksi (beban → operasional, belanja → modal kerja, aset → investasi,
-- prive → pemilik, pinjaman/pajak/utang → kewajiban); bila saldo pos itu kurang, pos tidak terproteksi dengan saldo terbesar yang cukup.
create or replace function public.fund_suggest_core(p_kos uuid, p_cat text, p_amount numeric)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare r record; v_best jsonb; v_alt jsonb;
        v_role text := case when p_cat in ('operasional', 'modal_kerja', 'investasi', 'pemilik', 'kewajiban') then p_cat else '-' end;
begin
  for r in select p.id, p.name, p.role, p.protected, fund_pot_balance(p_kos, p.id) bal
           from fund_pots p where p.kos_id = p_kos and p.archived_at is null
           order by (p.role = v_role) desc, p.sort loop
    if v_best is null and r.role = v_role then
      v_best := jsonb_build_object('pot_id', r.id, 'name', r.name, 'balance', round(r.bal, 2), 'cukup', r.bal >= p_amount, 'alasan', 'sesuai_peran');
    end if;
    if v_alt is null and not r.protected and r.bal >= p_amount and (v_best is null or (v_best->>'pot_id')::uuid <> r.id) then
      v_alt := jsonb_build_object('pot_id', r.id, 'name', r.name, 'balance', round(r.bal, 2), 'cukup', true, 'alasan', 'saldo_cukup');
    end if;
  end loop;
  if v_best is null or not (v_best->>'cukup')::boolean then return coalesce(v_alt, v_best) || jsonb_build_object('peran', v_best); end if;
  return v_best;
end $$;
revoke execute on function public.fund_suggest_core(uuid, text, numeric) from public, anon, authenticated;

-- Daftar uang keluar (periode) + status tanda + saran pos. Untuk Riwayat Penggunaan & tindak lanjut "belum ditandai".
create or replace function public.fund_outflows(p_kos uuid, p_from date, p_to date, p_only_open boolean default false)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  perform fund_guard(p_kos, false);
  if p_to - p_from > 400 then raise exception 'Periode maksimal 400 hari'; end if;
  return coalesce((select jsonb_agg(r order by r->>'date' desc, r->>'descr') from (
    select jsonb_build_object('source_type', s.source_type, 'source_id', s.source_id, 'date', s.src_date, 'descr', s.descr, 'value', s.value,
             'impact', s.impact, 'cat', s.cat, 'account', s.account, 'tagged', coalesce(t.tagged, 0), 'open', s.value - coalesce(t.tagged, 0),
             'tags', coalesce(t.tags, '[]'),
             'saran', case when s.value > coalesce(t.tagged, 0) then fund_suggest_core(p_kos, s.cat, s.value - coalesce(t.tagged, 0)) end) r
    from fund_sources(p_kos, p_from, p_to) s
    left join (select source_type, source_id, sum(amount) tagged,
                      jsonb_agg(jsonb_build_object('id', m.id, 'pot_id', m.from_pot, 'name', p.name, 'amount', m.amount, 'flags', m.flags)) tags
               from fund_moves m join fund_pots p on p.id = m.from_pot
               where m.kos_id = p_kos and m.kind = 'pakai' and m.voided_at is null group by 1, 2) t
      on t.source_type = s.source_type and t.source_id = s.source_id
    where s.value > 0 and (not p_only_open or s.value > coalesce(t.tagged, 0))
    order by s.src_date desc limit 500) q), '[]');
end $$;

create or replace function public.fund_suggest(p_kos uuid, p_cat text, p_amount numeric)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  perform fund_guard(p_kos, false);
  return fund_suggest_core(p_kos, p_cat, coalesce(p_amount, 0));
end $$;

-- Tandai transaksi lama dipakai dari pos. Melebihi saldo pos / pos terproteksi / prive di atas batas aman = BOLEH (kenyataan), diberi flags.
create or replace function public.fund_use(p_kos uuid, p_source_type text, p_source_id uuid, p_pot uuid, p_amount numeric, p_note text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare s record; v_tagged numeric; v_amt numeric; pt fund_pots; v_bal numeric; v_flags jsonb := '[]'; v_id uuid; v_note text := nullif(trim(coalesce(p_note, '')), '');
begin
  perform fund_guard(p_kos, false);   -- menandai tetap boleh walau paket turun (pos sudah ada)
  select * into s from fund_sources(p_kos, null, null, p_source_type, p_source_id) limit 1;
  if s.source_id is null or coalesce(s.value, 0) <= 0 then raise exception 'Transaksi sumber tidak ditemukan atau bukan uang keluar'; end if;
  select * into pt from fund_pots where id = p_pot and kos_id = p_kos and archived_at is null;
  if pt.id is null then raise exception 'Pos dana tidak ditemukan'; end if;
  perform pg_advisory_xact_lock(hashtext('fund:' || p_kos));
  select coalesce(sum(amount), 0) into v_tagged from fund_moves where kos_id = p_kos and kind = 'pakai' and voided_at is null
    and source_type = p_source_type and source_id = p_source_id;
  v_amt := round(coalesce(p_amount, s.value - v_tagged), 2);
  if v_amt <= 0 then raise exception 'Nominal harus lebih dari 0'; end if;
  if v_tagged + v_amt > s.value then raise exception 'Transaksi ini hanya Rp %, sudah ditandai Rp %', to_char(s.value, 'FM999G999G999G990'), to_char(v_tagged, 'FM999G999G999G990'); end if;
  v_bal := fund_pot_balance(p_kos, p_pot);
  if v_amt > v_bal then v_flags := v_flags || '["melebihi_saldo"]'; end if;
  if pt.protected then
    if v_note is null or length(v_note) < 3 then raise exception 'Pos % terproteksi: tulis alasan memakai dana ini', pt.name; end if;
    v_flags := v_flags || '["pos_terproteksi"]';
  end if;
  if pt.min_balance is not null and v_bal - v_amt < pt.min_balance then v_flags := v_flags || '["di_bawah_minimum"]'; end if;
  insert into fund_moves(kos_id, date, kind, from_pot, amount, source_type, source_id, note, flags)
  values (p_kos, s.src_date, 'pakai', p_pot, v_amt, p_source_type, p_source_id, v_note, v_flags) returning id into v_id;
  return jsonb_build_object('id', v_id, 'flags', v_flags, 'balance_after', round(v_bal - v_amt, 2));
end $$;

create or replace function public.fund_use_remove(p_kos uuid, p_move uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  perform fund_guard(p_kos, false);
  update fund_moves set voided_at = now(), void_reason = 'Tanda dilepas' where id = p_move and kos_id = p_kos and kind = 'pakai' and voided_at is null;
  if not found then raise exception 'Tanda pemakaian tidak ditemukan'; end if;
  return jsonb_build_object('ok', true);
end $$;

-- ---------- Pengambilan pemilik ----------
-- Mencatat prive lewat cash_entries (mesin Kas lama: jurnal Prive ↔ Kas/Bank tetap dibuat acct_sync) + tanda pos opsional.
-- Di atas Keuntungan Aman Dibagikan = BOLEH dengan alasan, ditandai 'di_atas_batas_aman'. Batas aman dihitung lib/fundEngine.js
-- dan dikirim ulang oleh server di sini dengan rumus yang SAMA (fund_safe_core) agar tidak bisa dipalsukan dari browser.
create or replace function public.fund_safe_from(c jsonb)
returns jsonb language plpgsql immutable as $$
-- Kas Bebas (Available Free Cash) = Kas+Bank − cadangan modal kerja − biaya operasional 30 hari − kewajiban jatuh tempo 30 hari
--   − dana terproteksi lain − batas minimum kas. Tiap cadangan = yang lebih besar antara saldo pos berperan itu dan kebutuhan
--   dari data (rata-rata HPP bulanan, rata-rata beban operasional bulanan, kewajiban 30 hari) — agar pos & kebutuhan tidak dihitung dua kali.
-- Keuntungan Aman Dibagikan = min(Kas Bebas, laba kumulatif − prive kumulatif), tidak negatif.
declare v_mk numeric; v_op numeric; v_kw numeric; v_prot numeric; v_min numeric := coalesce((c->>'min_cash')::numeric, 0);
        n_mk numeric := greatest(coalesce((c->'rata'->>'hpp')::numeric, 0), 0);
        n_op numeric := greatest(coalesce((c->'rata'->>'beban_operasional')::numeric, 0), 0);
        n_kw numeric := coalesce((c->'kewajiban'->>'utang_usaha')::numeric, 0) + coalesce((c->'kewajiban'->>'pinjaman')::numeric, 0) + coalesce((c->'kewajiban'->>'pajak')::numeric, 0);
        v_free numeric; v_avail numeric;
begin
  select coalesce(sum(greatest((x->>'balance')::numeric, 0)) filter (where x->>'role' = 'modal_kerja'), 0),
         coalesce(sum(greatest((x->>'balance')::numeric, 0)) filter (where x->>'role' = 'operasional'), 0),
         coalesce(sum(greatest((x->>'balance')::numeric, 0)) filter (where x->>'role' = 'kewajiban'), 0),
         coalesce(sum(greatest((x->>'balance')::numeric, 0)) filter (where x->>'role' not in ('modal_kerja', 'operasional', 'kewajiban') and (x->>'protected')::boolean), 0)
  into v_mk, v_op, v_kw, v_prot from jsonb_array_elements(coalesce(c->'pots', '[]')) x;
  v_free := round((c->>'kas')::numeric - greatest(v_mk, n_mk) - greatest(v_op, n_op) - greatest(v_kw, n_kw) - v_prot - v_min, 2);
  v_avail := greatest(round((c->>'laba_kumulatif')::numeric - (c->>'prive_kumulatif')::numeric, 2), 0);
  return jsonb_build_object('kas', (c->>'kas')::numeric,
    'modal_kerja', round(greatest(v_mk, n_mk), 2), 'modal_kerja_pos', v_mk, 'modal_kerja_kebutuhan', round(n_mk, 2),
    'operasional', round(greatest(v_op, n_op), 2), 'operasional_pos', v_op, 'operasional_kebutuhan', round(n_op, 2),
    'kewajiban', round(greatest(v_kw, n_kw), 2), 'kewajiban_pos', v_kw, 'kewajiban_kebutuhan', round(n_kw, 2),
    'terproteksi', round(v_prot, 2), 'min_cash', v_min, 'min_cash_diatur', c->'min_cash' <> 'null'::jsonb and c ? 'min_cash',
    'kas_bebas', v_free, 'laba_tersedia', v_avail, 'aman', greatest(least(v_free, v_avail), 0));
end $$;

create or replace function public.fund_safe_core(p_kos uuid)
returns jsonb language sql stable security definer set search_path = public as $$ select fund_core(p_kos, null)->'aman' $$;
revoke execute on function public.fund_safe_core(uuid) from public, anon, authenticated;

create or replace function public.fund_owner_draw(p_kos uuid, p jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_amt numeric := round(coalesce((p->>'amount')::numeric, 0), 2); v_acc text := coalesce(nullif(p->>'account', ''), 'kas');
        v_date date := coalesce(nullif(p->>'date', '')::date, (now() at time zone 'Asia/Jakarta')::date); v_pot uuid := nullif(p->>'pot_id', '')::uuid;
        v_note text := nullif(trim(coalesce(p->>'note', '')), ''); v_safe jsonb; v_id uuid; v_flags jsonb := '[]'; v_use jsonb;
begin
  perform fund_guard(p_kos, false);
  if v_amt <= 0 then raise exception 'Nominal harus lebih dari 0'; end if;
  if v_acc not in ('kas', 'bank') then raise exception 'Akun harus kas atau bank'; end if;
  if v_date > (now() at time zone 'Asia/Jakarta')::date then raise exception 'Tanggal tidak boleh di masa depan'; end if;
  perform acct_sync_internal(p_kos);
  v_safe := fund_safe_core(p_kos);
  if v_amt > (v_safe->>'aman')::numeric then
    if v_note is null or length(v_note) < 3 then
      raise exception 'Melebihi Keuntungan Aman Dibagikan (Rp %). Tulis alasan bila tetap ingin mencatat.', to_char((v_safe->>'aman')::numeric, 'FM999G999G999G990'); end if;
    v_flags := v_flags || '["di_atas_batas_aman"]';
  end if;
  insert into cash_entries(kos_id, kind, date, amount, account, description)
  values (p_kos, 'prive', v_date, v_amt, v_acc, coalesce(v_note, 'Pengambilan pemilik')) returning id into v_id;
  if v_pot is not null then
    v_use := fund_use(p_kos, 'cash_entry', v_id, v_pot, v_amt, v_note);
    update fund_moves set flags = flags || v_flags where id = (v_use->>'id')::uuid;
    v_flags := v_flags || (v_use->'flags');
  end if;
  if v_flags ? 'di_atas_batas_aman' then
    perform config_log(p_kos, 'prive_di_atas_batas', 'Pengambilan pemilik Rp ' || to_char(v_amt, 'FM999G999G999G990'),
      jsonb_build_object('aman', v_safe->'aman'), jsonb_build_object('amount', v_amt), v_note, 'sedang', null);
  end if;
  return jsonb_build_object('id', v_id, 'flags', v_flags, 'aman', v_safe->'aman');
end $$;

create or replace function public.fund_owner_draws(p_kos uuid, p_from date, p_to date)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  perform fund_guard(p_kos, false);
  perform acct_sync_internal(p_kos);
  return jsonb_build_object('aman', fund_safe_core(p_kos),
    'rows', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'date', x.date, 'amount', x.amount, 'account', x.account, 'description', x.description,
               'tags', (select coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'name', p.name, 'amount', m.amount, 'flags', m.flags)), '[]')
                        from fund_moves m join fund_pots p on p.id = m.from_pot
                        where m.kos_id = p_kos and m.kind = 'pakai' and m.voided_at is null and m.source_type = 'cash_entry' and m.source_id = x.id))
             order by x.date desc, x.created_at desc)
             from cash_entries x where x.kos_id = p_kos and x.kind = 'prive' and x.date between p_from and p_to), '[]'),
    'per_bulan', coalesce((select jsonb_agg(jsonb_build_object('month', m, 'prive', v, 'laba', fund_profit(p_kos, m, (m + interval '1 month')::date - 1)) order by m)
             from (select date_trunc('month', date)::date m, sum(amount) v from cash_entries where kos_id = p_kos and kind = 'prive' and date between p_from and p_to group by 1) q), '[]'));
end $$;

-- Riwayat lengkap gerak dana (termasuk yang dibatalkan) dengan filter.
create or replace function public.fund_history(p_kos uuid, p_from date, p_to date, p_pot uuid default null, p_kind text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  perform fund_guard(p_kos, false);
  if p_to - p_from > 400 then raise exception 'Periode maksimal 400 hari'; end if;
  return coalesce((select jsonb_agg(r order by r->>'date' desc, r->>'created_at' desc) from (
    select jsonb_build_object('id', m.id, 'kind', m.kind, 'date', m.date, 'from_pot', m.from_pot, 'to_pot', m.to_pot, 'amount', m.amount,
             'eff', coalesce(e.eff, 0), 'source_type', m.source_type, 'source_id', m.source_id, 'src_ok', e.src_ok, 'descr', e.descr, 'impact', e.impact,
             'note', m.note, 'flags', m.flags, 'run_id', m.run_id, 'voided', m.voided_at is not null, 'void_reason', m.void_reason,
             'created_at', m.created_at, 'by', (select coalesce(u.raw_user_meta_data->>'name', u.email) from auth.users u where u.id = m.created_by)) r
    from fund_moves m left join fund_moves_eff(p_kos) e on e.id = m.id
    where m.kos_id = p_kos and m.date between p_from and p_to
      and (p_pot is null or m.from_pot = p_pot or m.to_pot = p_pot) and (p_kind is null or m.kind = p_kind)
    order by m.date desc, m.created_at desc limit 500) q), '[]');
end $$;

-- ---------- Izin eksekusi ----------
do $$ declare f text; begin
  foreach f in array array['fund_overview(uuid,date)', 'fund_pot_save(uuid,jsonb)', 'fund_pot_archive(uuid,uuid)', 'fund_pots_seed(uuid)',
    'fund_rules_save(uuid,text,jsonb,numeric)', 'fund_config_history(uuid)', 'fund_alloc_preview(uuid,date,jsonb)', 'fund_alloc_run(uuid,date,jsonb,text)',
    'fund_alloc_void(uuid,uuid,text)', 'fund_move(uuid,jsonb)', 'fund_move_void(uuid,uuid,text)', 'fund_outflows(uuid,date,date,boolean)',
    'fund_suggest(uuid,text,numeric)', 'fund_use(uuid,text,uuid,uuid,numeric,text)', 'fund_use_remove(uuid,uuid)', 'fund_owner_draw(uuid,jsonb)',
    'fund_owner_draws(uuid,date,date)', 'fund_history(uuid,date,date,uuid,text)'] loop
    execute format('revoke execute on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
revoke execute on function public.fund_guard(uuid, boolean) from public, anon;
