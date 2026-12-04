create table public.edu_bill_profiles (
  bill_id uuid primary key references public.bb_records(id) on delete cascade,
  kos_id uuid not null references public.kos(id) on delete cascade,
  participant_id uuid not null references public.bb_records(id) on delete restrict,
  program_id uuid references public.bb_records(id) on delete set null,
  package_id uuid references public.edu_packages(id) on delete set null,
  kind text not null,
  cycle text not null,
  period date not null,
  issue_on date not null,
  due date not null check(due>=issue_on),
  amount numeric(14,2) not null check(amount>=0),
  lines jsonb not null,
  note text not null default '' check(length(note)<=1000),
  methods text[] not null default '{}',
  series uuid,
  request_id uuid,
  position integer not null default 1,
  renewal_quota int,
  renewal_days int,
  renewal_start date,
  unique(kos_id,request_id,participant_id,position)
);
create index edu_bill_profiles_kos on public.edu_bill_profiles(kos_id,issue_on);
create index edu_bill_profiles_student on public.edu_bill_profiles(kos_id,participant_id);
create table public.edu_bill_payments (
  cash_id uuid primary key references public.cash_entries(id) on delete cascade,
  bill_id uuid not null references public.edu_bill_profiles(bill_id) on delete restrict,
  kos_id uuid not null references public.kos(id) on delete cascade,
  method text not null check(method in ('Tunai','Transfer Bank','QRIS','E-wallet','Lainnya')),
  reference text not null default '' check(length(reference)<=160)
);
create index edu_bill_payments_bill on public.edu_bill_payments(bill_id);
alter table public.edu_bill_profiles enable row level security;
alter table public.edu_bill_payments enable row level security;
revoke all on public.edu_bill_profiles,public.edu_bill_payments from public,anon,authenticated;
create trigger zz_kos_open_guard before insert or update on public.edu_bill_profiles for each row execute function public.kos_open_guard();
create trigger zz_kos_open_guard before insert or update on public.edu_bill_payments for each row execute function public.kos_open_guard();

create function public.edu_bill_guard(p_kos uuid) returns void
language plpgsql stable security definer set search_path=public as $$
begin
  perform bb_kustom(p_kos,'finance');
  if not edu_ready(p_kos) then raise exception 'Ruang kerja pendidikan belum aktif';end if;
end $$;

create function public.edu_bill_rows(p_kos uuid,p_id uuid default null,p_person uuid default null)
returns table(id uuid,number text,title text,participant_id uuid,participant text,phone text,program_id uuid,program text,package_id uuid,
 kind text,cycle text,period text,issue_on date,due date,amount numeric,paid numeric,balance numeric,status text,managed boolean,
 lines jsonb,note text,methods text[],legacy_at timestamptz,series uuid)
language sql stable security definer set search_path=public as $$
  with marks as (
    select pay.bill_id,sum(c.amount) amount from edu_bill_payments pay join cash_entries c on c.id=pay.cash_id
    where pay.kos_id=p_kos and (p_id is null or pay.bill_id=p_id) group by pay.bill_id
  ), source as (
    select r.id,r.number,r.title,person.id pid,person.title student,person.data->>'no_hp' contact,pr.id program_id,pr.title program,
      coalesce(b.package_id,a.package_id) package_id,coalesce(b.kind,case when a.id is null then 'Biaya Program' else 'Pendaftaran' end) kind,
      coalesce(b.cycle,'Sekali Bayar') cycle,coalesce(b.period::text,r.data->>'periode') period,
      coalesce(b.issue_on,(r.created_at at time zone 'Asia/Jakarta')::date) issue_on,
      coalesce(b.due,case when (r.data->>'jatuh_tempo') ~ '^\d{4}-\d{2}-\d{2}$' then (r.data->>'jatuh_tempo')::date end) due,
      coalesce(b.amount,case when (r.data->>'jumlah')~'^[0-9]+(\.[0-9]+)?$' then (r.data->>'jumlah')::numeric end,0) amount,
      coalesce(m.amount,0) posted,r.money_at,st.label bill_state,b.bill_id is not null managed,b.lines,b.note,b.methods,b.series
    from edu_objects(p_kos,'tagihan',p_id) r left join edu_bill_profiles b on b.bill_id=r.id
    left join edu_admissions a on a.bill_id=r.id and a.kos_id=p_kos
    left join bb_records person on person.kos_id=p_kos and person.id::text=coalesce(b.participant_id::text,a.participant_id::text,r.data->>'siswa',r.data->>'peserta')
    left join bb_records cl on cl.kos_id=p_kos and cl.id::text=person.data->>'kelas_id'
    left join bb_records pr on pr.kos_id=p_kos and pr.id::text=coalesce(b.program_id::text,a.program_id::text,person.data->>'program',cl.data->>'program')
    left join bb_statuses st on st.id=r.status_id left join marks m on m.bill_id=r.id
    where p_person is null or person.id=p_person
  ), measured as (
    select s.*,case when not managed and (money_at is not null or bill_state='Lunas') then amount else posted end received,
      (now() at time zone 'Asia/Jakarta')::date today from source s
  )
  select m.id,m.number,m.title,m.pid,coalesce(m.student,m.title),m.contact,m.program_id,m.program,m.package_id,m.kind,m.cycle,m.period,m.issue_on,m.due,
    m.amount,m.received,case when issue_on>today or lower(coalesce(bill_state,'')) in ('batal','dibatalkan') then 0 else greatest(0,m.amount-m.received) end,
    case when lower(coalesce(bill_state,'')) in ('batal','dibatalkan') then 'Batal' when issue_on>today then 'Terjadwal'
      when m.amount=0 then 'Gratis' when m.received>=m.amount then 'Lunas' when m.received>0 then 'Sebagian' else 'Belum bayar' end,
    m.managed,coalesce(m.lines,jsonb_build_array(jsonb_build_object('label',m.kind,'amount',m.amount))),coalesce(m.note,''),coalesce(m.methods,'{}'),m.money_at,m.series
  from measured m
$$;

-- A linked invoice is recognized by the existing journal and its cash receipts. Never also recognize it as a Builder cash receipt.
create function public.edu_bill_native_guard() returns trigger
language plpgsql security definer set search_path=public as $$
begin
  if exists(select from edu_bill_profiles where bill_id=new.id) then
    if new.data is distinct from old.data or new.archived_at is distinct from old.archived_at then
      raise exception 'Tagihan Pendidikan dikelola dari Tagihan & Pembayaran';
    end if;
    if new.status_id is distinct from old.status_id and not (
      exists(select from bb_statuses where id=new.status_id and object_id=new.object_id and active and label='Lunas')
      and exists(select from edu_bill_rows(new.kos_id,new.id) b where b.status in ('Lunas','Gratis'))
    ) then raise exception 'Status tagihan mengikuti pembayaran yang tercatat';end if;
    new.money_at:=null;
  end if;
  return new;
end $$;
create trigger zz_edu_bill_native_guard before update of status_id,archived_at,data,money_at on public.bb_records
for each row execute function public.edu_bill_native_guard();

create function public.edu_bill_cash_guard() returns trigger
language plpgsql security definer set search_path=public as $$
begin
  if exists(select from edu_bill_payments where cash_id=old.id) and exists(select from kos where id=old.kos_id) then
    raise exception 'Penerimaan ini terkait tagihan pendidikan dan tidak dapat diubah dari Kas';
  end if;
  return case when tg_op='DELETE' then old else new end;
end $$;
create trigger zz_edu_bill_cash_guard before update or delete on public.cash_entries for each row execute function public.edu_bill_cash_guard();

create function public.edu_bill_project(p_kos uuid,p_bill uuid) returns void
language plpgsql security definer set search_path=public as $$
declare target uuid; b record; activated date;
begin
  select * into b from edu_bill_rows(p_kos,p_bill);
  if not found or b.status not in ('Lunas','Gratis') then return;end if;
  if b.kind='Perpanjangan Paket' then
    select greatest(b.issue_on,(now() at time zone 'Asia/Jakarta')::date,
      (select max(a.starts_on+a.valid_days) from edu_admissions a where a.kos_id=p_kos and a.participant_id=b.participant_id
        and a.program_id=b.program_id and a.status='Diterima'),
      (select max(e.renewal_start+e.renewal_days) from edu_bill_profiles e where e.kos_id=p_kos and e.participant_id=b.participant_id
        and e.program_id=b.program_id and e.bill_id<>p_bill))
      into activated;
    update edu_bill_profiles set renewal_start=activated where bill_id=p_bill and renewal_quota is not null and renewal_start is null;
  end if;
  select s.id into target from bb_records r join bb_statuses s on s.object_id=r.object_id and s.active and s.label='Lunas' where r.id=p_bill limit 1;
  if target is not null then update bb_records set status_id=target,updated_at=now() where id=p_bill and status_id is distinct from target;end if;
end $$;

create function public.edu_bill_from_admission() returns trigger
language plpgsql security definer set search_path=public as $$
declare date_now date:=(now() at time zone 'Asia/Jakarta')::date;
begin
  if new.status='Diterima' and new.bill_id is not null and new.bill_id is distinct from old.bill_id then
    insert into edu_bill_profiles(bill_id,kos_id,participant_id,program_id,package_id,kind,cycle,period,issue_on,due,amount,lines)
    values(new.bill_id,new.kos_id,new.participant_id,new.program_id,new.package_id,'Pendaftaran','Per Paket',date_trunc('month',new.starts_on)::date,
      date_now,greatest(new.starts_on,date_now),new.quoted_price,jsonb_build_array(jsonb_build_object('label',new.package_name,'amount',new.quoted_price)));
    perform edu_bill_project(new.kos_id,new.bill_id);
  end if;
  return null;
end $$;
create trigger edu_bill_from_admission after update of bill_id on public.edu_admissions for each row execute function public.edu_bill_from_admission();

create function public.edu_bill_create(p_kos uuid,p jsonb) returns jsonb
language plpgsql security definer set search_path=public as $$
declare obj bb_objects; person record; person_id uuid; people uuid[]; program uuid:=nullif(p->>'program_id','')::uuid;
  pack uuid:=nullif(p->>'package_id','')::uuid; methods text[]; first date:=(p->>'period')::date; due date:=(p->>'due')::date;
  date_now date:=(now() at time zone 'Asia/Jakarta')::date; open_on date; deadline date; month_date date; count_month int:=coalesce((p->>'months')::int,1);
  receipt uuid:=(p->>'request_id')::uuid; base numeric:=(p->>'base')::numeric; extra numeric:=coalesce((p->>'extra')::numeric,0);
  discount numeric:=coalesce((p->>'discount')::numeric,0); units int:=coalesce((p->>'units')::int,1); renewal edu_packages; net numeric; bill uuid; obj_key text; code text; payload jsonb; items jsonb;
  kind text:=p->>'kind'; cycle text:=p->>'cycle'; initial_status uuid; ids uuid[]:='{}'; n int;
begin
  perform edu_bill_guard(p_kos);
  perform pg_advisory_xact_lock(hashtext('bbno'||p_kos::text));
  if receipt is null or first is null or extract(day from first)<>1 or due is null or due<greatest(first,date_now)
    or due>first+interval '2 months' or first>date_now+interval '12 months' or count_month not between 1 and 12 then raise exception 'Periode, jatuh tempo, atau jumlah tagihan berulang tidak valid';end if;
  if kind is null or kind not in ('Pendaftaran','Biaya Program','Perpanjangan Paket','Biaya Tambahan')
    or cycle is null or cycle not in ('Bulanan','Per Sesi','Per Jam','Per Paket','Per Semester','Sekali Bayar','Cicilan','Gratis')
    or (count_month>1 and cycle<>'Bulanan') then raise exception 'Jenis atau skema tagihan tidak valid';end if;
  if units not between 1 and 10000 or (cycle not in ('Per Sesi','Per Jam') and units<>1) then raise exception 'Jumlah satuan tidak valid';end if;
  base:=base*units;
  if base is null or base<0 or extra<0 or discount<0 or discount>base+extra
    or base+extra>999999999999 or trunc(base)<>base or trunc(extra)<>extra or trunc(discount)<>discount then raise exception 'Nominal rincian tidak valid';end if;
  net:=base+extra-discount;
  if cycle='Gratis' and net<>0 then raise exception 'Tagihan gratis harus bernilai Rp 0';end if;
  select array_agg(bill_id order by position,participant_id) into ids from edu_bill_profiles where kos_id=p_kos and request_id=receipt;
  if ids is not null then return to_jsonb(ids);end if;
  if program is not null and not exists(select from edu_objects(p_kos,'program',program)) then raise exception 'Program tidak tersedia';end if;
  if pack is not null and not exists(select from edu_packages where kos_id=p_kos and id=pack and program_id=program and active) then raise exception 'Paket tidak sesuai program';end if;
  if kind='Perpanjangan Paket' then
    select * into renewal from edu_packages where id=pack and program_id=program and kos_id=p_kos and active;
    if not found or count_month<>1 or (net=0 and first>date_now) then raise exception 'Perpanjangan memerlukan paket dan satu tagihan. Paket gratis diterbitkan pada periode berjalan';end if;
  end if;
  people:=array(select distinct value::uuid from jsonb_array_elements_text(p->'people') order by 1);
  if cardinality(people) not between 1 and 50 or cardinality(people)*count_month>300 then raise exception 'Pilih 1–50 peserta dan maksimal 300 tagihan per proses';end if;
  methods:=array(select distinct value from jsonb_array_elements_text(coalesce(p->'methods','[]')));
  if not methods <@ array['Tunai','Transfer Bank','QRIS','E-wallet','Lainnya'] then raise exception 'Metode pembayaran tidak valid';end if;
  select * into obj from bb_objects where kos_id=p_kos and key='tagihan' and active;
  if not found then raise exception 'Data Tagihan belum aktif';end if;
  select id into initial_status from bb_statuses where object_id=obj.id and active and is_initial limit 1;
  items:=jsonb_build_array(jsonb_build_object('label',kind||case when units>1 then ' · '||units||' '||case when cycle='Per Jam' then 'jam' else 'sesi' end else '' end,'amount',base));
  if extra>0 then items:=items||jsonb_build_array(jsonb_build_object('label',coalesce(nullif(left(trim(p->>'extra_label'),100),''),'Biaya tambahan'),'amount',extra));end if;
  if discount>0 then items:=items||jsonb_build_array(jsonb_build_object('label','Diskon','amount',-discount));end if;
  ids:='{}';
  for person_id in select unnest(people) loop
    select * into person from edu_eval_people(p_kos) where id=person_id;
    if not found or (program is not null and not exists(select from edu_graduation_roster(p_kos,program) where id=person_id))
      then raise exception 'Peserta tidak terhubung ke program yang dipilih';end if;
    select f.key into obj_key from bb_fields f join bb_records r on r.object_id=f.ref_object
      where f.object_id=obj.id and f.type='reference' and f.active and r.id=person_id order by f.sort limit 1;
    if obj_key is null then raise exception 'Tagihan belum terhubung ke jenis data peserta';end if;
    for n in 1..count_month loop
      month_date:=(first+make_interval(months=>n-1))::date;
      open_on:=greatest(date_now,month_date);
      deadline:=(due+make_interval(months=>n-1))::date;
      if acct_period_closed(p_kos,open_on) then raise exception 'Periode pembukuan sudah ditutup';end if;
      bill:=gen_random_uuid();
      code:=obj.prefix||'-'||to_char(date_now,'YYMMDD')||'-'||upper(left(replace(bill::text,'-',''),12));
      payload:=bb_clean(obj.id,jsonb_build_object(obj_key,person_id,'periode',to_char(month_date,'YYYY-MM'),'jumlah',net,'jatuh_tempo',deadline),'{}','pemilik');
      insert into bb_records(id,kos_id,object_id,number,title,status_id,data,created_by) values(bill,p_kos,obj.id,code,
        left(kind||' · '||person.name,150),initial_status,payload,actor_email());
      insert into edu_bill_profiles(bill_id,kos_id,participant_id,program_id,package_id,kind,cycle,period,issue_on,due,amount,lines,note,methods,series,request_id,position,renewal_quota,renewal_days)
      values(bill,p_kos,person_id,program,pack,kind,cycle,month_date,open_on,deadline,net,items,
        coalesce(p->>'note',''),methods,case when count_month>1 then receipt end,receipt,n,renewal.sessions,renewal.valid_days);
      update bb_records set money_at=null where id=bill;
      perform bb_event(bill,'dibuat','Tagihan pendidikan · '||cycle);
      perform edu_bill_project(p_kos,bill);
      ids:=array_append(ids,bill);
    end loop;
  end loop;
  return to_jsonb(ids);
end $$;

create function public.edu_bill_pay(p_kos uuid,p_id uuid,p_payment uuid,p_amount numeric,p_date date,p_method text,p_account text,p_reference text default '')
returns uuid language plpgsql security definer set search_path=public as $$
declare b record; prior edu_bill_payments;
begin
  perform edu_bill_guard(p_kos);
  perform pg_advisory_xact_lock(hashtext('bbno'||p_kos::text));
  if p_payment is null or p_amount is null or p_amount<=0 or trunc(p_amount)<>p_amount or p_date is null
    or p_date>(now() at time zone 'Asia/Jakarta')::date or p_account is null or p_account not in ('kas','bank')
    or p_method is null or p_method not in ('Tunai','Transfer Bank','QRIS','E-wallet','Lainnya') then raise exception 'Isi nominal, tanggal, metode dan akun pembayaran';end if;
  select * into prior from edu_bill_payments where cash_id=p_payment;
  if found then
    if prior.kos_id=p_kos and prior.bill_id=p_id and prior.method=p_method and prior.reference=coalesce(p_reference,'')
      and exists(select from cash_entries where id=p_payment and amount=p_amount and date=p_date and account=p_account) then return p_payment;end if;
    raise exception 'Permintaan pembayaran sudah dipakai dengan data berbeda';
  end if;
  perform 1 from bb_records where kos_id=p_kos and id=p_id for update;
  select * into b from edu_bill_rows(p_kos,p_id);
  if not found or b.participant_id is null or b.status not in ('Belum bayar','Sebagian') or p_amount>b.balance then
    raise exception 'Tagihan tidak terbuka atau nominal melebihi sisa pembayaran';end if;
  if p_date<b.issue_on or acct_period_closed(p_kos,p_date) then raise exception 'Tanggal sebelum tagihan terbit atau periode pembukuan sudah ditutup';end if;
  if not b.managed then
    if acct_period_closed(p_kos,b.issue_on) then b.issue_on:=p_date;end if;
    insert into edu_bill_profiles(bill_id,kos_id,participant_id,program_id,package_id,kind,cycle,period,issue_on,due,amount,lines)
    values(p_id,p_kos,b.participant_id,b.program_id,b.package_id,b.kind,b.cycle,date_trunc('month',b.issue_on)::date,
      b.issue_on,greatest(b.issue_on,coalesce(b.due,b.issue_on)),b.amount,b.lines);
    update bb_records set money_at=null where id=p_id;
  end if;
  insert into cash_entries(id,kos_id,kind,date,amount,account,description)
  values(p_payment,p_kos,'pendapatan_lain',p_date,p_amount,p_account,left('Pembayaran pendidikan · '||b.number||' · '||b.participant,200));
  insert into edu_bill_payments values(p_payment,p_id,p_kos,p_method,coalesce(p_reference,''));
  perform edu_bill_project(p_kos,p_id);
  perform bb_event(p_id,'ubah','Pembayaran '||p_amount::text||' · '||p_method);
  return p_payment;
end $$;

create function public.edu_bill_receipts(p_kos uuid,p_bill uuid) returns jsonb
language sql stable security definer set search_path=public as $$
  select coalesce(jsonb_agg(jsonb_build_object('id',c.id,'date',c.date,'amount',c.amount,'account',c.account,'method',p.method,
    'reference',p.reference,'number','KWT-'||upper(left(replace(c.id::text,'-',''),16))) order by c.date desc,c.created_at desc,c.id),'[]')
  from edu_bill_payments p join cash_entries c on c.id=p.cash_id where p.kos_id=p_kos and p.bill_id=p_bill
$$;

create function public.edu_billing(p_kos uuid,p_month date,p_id uuid default null) returns jsonb
language plpgsql stable security definer set search_path=public as $$
begin
  perform edu_bill_guard(p_kos);
  if p_id is not null then
    return (select to_jsonb(b)||jsonb_build_object('receipts',edu_bill_receipts(p_kos,b.id),
      'package',(select name from edu_packages where id=b.package_id and kos_id=p_kos))
      from edu_bill_rows(p_kos,p_id) b);
  end if;
  if p_month is null then raise exception 'Pilih bulan tagihan';end if;
  return jsonb_build_object(
    'programs',coalesce((select jsonb_agg(jsonb_build_object('id',id,'name',title) order by title) from edu_objects(p_kos,'program')),'[]'),
    'people',coalesce((select jsonb_agg(to_jsonb(p) order by name) from edu_eval_people(p_kos) p),'[]'),
    'packages',coalesce((select jsonb_agg(jsonb_build_object('id',id,'program_id',program_id,'name',name,'price',
      case when promo_until>=(now() at time zone 'Asia/Jakarta')::date then coalesce(promo_price,price) else price end) order by name)
      from edu_packages where kos_id=p_kos and active),'[]'),
    'bills',coalesce((select jsonb_agg(to_jsonb(b)-'phone'-'methods'-'lines'-'note' order by b.issue_on desc,b.number)
      from edu_bill_rows(p_kos) b where b.balance>0 or date_trunc('month',b.issue_on)::date=p_month or b.period=p_month::text),'[]'),
    'payments',coalesce((select jsonb_agg(jsonb_build_object('id',c.id,'bill_id',p.bill_id,'date',c.date,'amount',c.amount,'method',p.method,
      'participant',r.title,'program_id',b.program_id,'participant_id',b.participant_id) order by c.date desc,c.created_at desc)
      from edu_bill_payments p join cash_entries c on c.id=p.cash_id join edu_bill_profiles b on b.bill_id=p.bill_id
      join bb_records r on r.id=b.participant_id where p.kos_id=p_kos and date_trunc('month',c.date)::date=p_month),'[]'),
    'legacy',coalesce((select jsonb_agg(jsonb_build_object('amount',b.paid,'program_id',b.program_id,'participant_id',b.participant_id))
      from edu_bill_rows(p_kos) b where not b.managed and date_trunc('month',b.legacy_at at time zone 'Asia/Jakarta')::date=p_month),'[]'),
    'trend',coalesce((select jsonb_agg(jsonb_build_object('month',d::date,'amount',(
      select coalesce(sum(value),0) from edu_bill_revenue(p_kos) x where x.day>=d::date and x.day<(d+interval '1 month')::date)) order by d)
      from generate_series(p_month-interval '3 months',p_month,interval '1 month') d),'[]')
  );
end $$;

create function public.edu_bill_revenue(p_kos uuid)
returns table(day date,program_id uuid,value numeric)
language sql stable security definer set search_path=public as $$
  select c.date,b.program_id,c.amount from edu_bill_payments p join cash_entries c on c.id=p.cash_id
    join edu_bill_profiles b on b.bill_id=p.bill_id where p.kos_id=p_kos
  union all
  select (b.legacy_at at time zone 'Asia/Jakarta')::date,b.program_id,b.paid
    from edu_bill_rows(p_kos) b where not b.managed and b.legacy_at is not null
$$;

create function public.edu_bill_portal(p_token uuid) returns jsonb
language plpgsql stable security definer set search_path=public as $$
declare pass edu_attendance_passes:=edu_material_pass(p_token);
begin
  if not exists(select from edu_eval_people(pass.kos_id) where id=pass.participant_id) then return '[]';end if;
  return coalesce((select jsonb_agg((to_jsonb(b)-'phone'-'legacy_at'-'participant_id'-'note')||
    jsonb_build_object('receipts',(select coalesce(jsonb_agg(r-'reference'),'[]') from jsonb_array_elements(edu_bill_receipts(pass.kos_id,b.id)) r),
      'business',(select name from kos where id=pass.kos_id)) order by issue_on desc,number)
    from edu_bill_rows(pass.kos_id,null,pass.participant_id) b where b.status not in ('Terjadwal','Batal')),'[]');
end $$;

-- Feed the existing automatic journal: issue Dr Piutang / Cr Pendapatan Jasa.
-- Existing cash entries still drive Kas & Bank. For a linked receipt, the journal
-- uses Dr Kas/Bank / Cr Piutang in place of the ordinary Pendapatan Lain entry.
do $$
declare src text:=pg_get_functiondef('public.acct_desired(uuid)'::regprocedure);
  marker text:='  select ''bb_record'', r.id';
  cash_marker text:=E'    where c.kos_id = p_kos and x.v <> 0\n  union all';
begin
  if position(marker in src)=0 or position(cash_marker in src)=0 then raise exception 'Journal sources changed';end if;
  src:=replace(src,cash_marker,E'    where c.kos_id = p_kos and x.v <> 0 and not exists(select from edu_bill_payments p where p.cash_id=c.id)\n  union all');
  execute replace(src,marker,$patch$  select 'edu_invoice',b.bill_id,b.issue_on,'Tagihan pendidikan '||r.number,x.k,x.v
  from edu_bill_profiles b join bb_records r on r.id=b.bill_id and r.archived_at is null
  cross join lateral(values('piutang_jasa',b.amount),('pendapatan_jasa',-b.amount)) x(k,v)
  where b.kos_id=p_kos and b.amount>0 and b.issue_on<=(now() at time zone 'Asia/Jakarta')::date
  union all
  select 'cash_entry',c.id,c.date,c.description,x.k,x.v
  from cash_entries c join edu_bill_payments p on p.cash_id=c.id
  cross join lateral(values(c.account,c.amount),('piutang_jasa',-c.amount)) x(k,v)
  where c.kos_id=p_kos
  union all
  select 'bb_record', r.id$patch$);
end $$;

do $$
declare src text:=pg_get_functiondef('public.owner_overview2(date)'::regprocedure);
  marker text:=E'        v_recv := null; v_pay := null;\n      else';
begin
  if position(marker in src)=0 then raise exception 'Custom business overview changed';end if;
  execute replace(src,marker,$patch$        v_recv := case when edu_ready(k.id) then (select coalesce(sum(balance),0) from edu_bill_rows(k.id)) end; v_pay := null;
      else$patch$);
end $$;

do $$
declare src text:=pg_get_functiondef('public.edu_dashboard(uuid)'::regprocedure);
  first int:=strpos(src,'    ), bills as materialized (');
  last int:=strpos(src,'    ), pending_tasks as (');
begin
  if first=0 or last<=first then raise exception 'Education dashboard billing changed';end if;
  execute left(src,first-1)||$patch$    ), open_bills as materialized (
      select b.id,b.participant title,b.due::text due,b.balance amount from edu_bill_rows(p_kos) b where has_finance and b.balance>0
    ), dues as (
      select id,title,due,amount from open_bills where due<=to_char(local_day+7,'YYYY-MM-DD') order by due,id limit 3
    ), revenue_by_month as (
      select date_trunc('month',r.day)::date period_start,sum(r.value) revenue
      from edu_bill_revenue(p_kos) r where has_finance and r.day between first_month and local_day group by 1
$patch$||substring(src from last);
end $$;

do $$
declare src text:=pg_get_functiondef('public.edu_catalog_data(uuid,boolean)'::regprocedure);
  first int:=strpos(src,'  ), revenue as (');
  last int:=strpos(src,E'  )\n  select jsonb_build_object(');
begin
  if first=0 or last<=first then raise exception 'Education program revenue changed';end if;
  execute left(src,first-1)||$patch$  ), revenue as (
    select x.program_id,sum(x.value) total from edu_bill_revenue(p_kos) x
    where not p_public and member_in('finance',p_kos) and x.program_id is not null group by x.program_id
$patch$||substring(src from last);
end $$;

alter table public.attachments drop constraint attachments_entity_check;
alter table public.attachments add constraint attachments_entity_check
  check (entity in ('bb_record','svc_order','maint_ticket','occupant','expense','project','room_item','room_inspection','contract','edu_admission','edu_instructor','edu_lesson','edu_bill_payment'));

do $$
declare src text:=pg_get_functiondef('public.att_target(text,uuid)'::regprocedure);
  marker text:='  if p_entity = ''edu_lesson'' then';
begin
  if position(marker in src)=0 then raise exception 'Attachment target signature changed';end if;
  execute replace(src,marker,$patch$  if p_entity = 'edu_bill_payment' then
    select p.kos_id,'finance','finance' into kos_id,read_area,write_area from edu_bill_payments p where p.cash_id=p_id;
    if kos_id is null then raise exception 'Pembayaran tidak tersedia';end if;
    perform edu_bill_guard(kos_id);
  elsif p_entity = 'edu_lesson' then$patch$);
end $$;

revoke all on function public.edu_bill_guard(uuid),public.edu_bill_rows(uuid,uuid,uuid),public.edu_bill_native_guard(),
  public.edu_bill_cash_guard(),public.edu_bill_project(uuid,uuid),public.edu_bill_from_admission(),public.edu_bill_create(uuid,jsonb),
  public.edu_bill_pay(uuid,uuid,uuid,numeric,date,text,text,text),public.edu_bill_receipts(uuid,uuid),public.edu_billing(uuid,date,uuid),
  public.edu_bill_revenue(uuid),public.edu_bill_portal(uuid) from public,anon,authenticated;
grant execute on function public.edu_bill_create(uuid,jsonb),public.edu_bill_pay(uuid,uuid,uuid,numeric,date,text,text,text),
  public.edu_billing(uuid,date,uuid) to authenticated;
grant execute on function public.edu_bill_portal(uuid) to anon,authenticated;

create function public.edu_bill_enrollments(p_kos uuid,p_person uuid)
returns table(program_id uuid,package_id uuid,package_name text,starts_on date,valid_days int,session_quota int,bill_id uuid,bill_status text)
language sql stable security definer set search_path=public as $$
  select a.program_id,a.package_id,a.package_name,a.starts_on,a.valid_days,a.session_quota,a.bill_id,b.status
  from edu_admissions a left join lateral edu_bill_rows(p_kos,a.bill_id) b on a.bill_id is not null
  where a.kos_id=p_kos and a.participant_id=p_person and a.status='Diterima'
  union all
  select e.program_id,e.package_id,coalesce(p.name,'Perpanjangan paket'),e.renewal_start,e.renewal_days,e.renewal_quota,e.bill_id,
    case when e.amount=0 then 'Gratis' else 'Lunas' end
  from edu_bill_profiles e left join edu_packages p on p.id=e.package_id
  where e.kos_id=p_kos and e.participant_id=p_person and e.renewal_start is not null
$$;
revoke all on function public.edu_bill_enrollments(uuid,uuid) from public,anon,authenticated;

do $$
declare src text:=pg_get_functiondef('public.edu_att_person_data(uuid,uuid,boolean)'::regprocedure);
  first int:=strpos(src,'    ), enrollment as (');
  last int:=strpos(src,'    ), usage as (');
begin
  if first=0 or last<=first then raise exception 'Attendance enrollment query changed';end if;
  execute left(src,first-1)||$patch$    ), enrollment as (
      select a.session_quota quota,a.starts_on,a.starts_on+a.valid_days-1 valid_until,a.package_name,
        case when not p_public and member_in('finance',p_kos) then a.bill_id end bill_id,a.program_id,
        case when p_public or member_in('finance',p_kos) then a.bill_status end bill_status
      from edu_bill_enrollments(p_kos,p_person) a
      order by (a.starts_on<=(now() at time zone 'Asia/Jakarta')::date) desc,
        case when a.starts_on>(now() at time zone 'Asia/Jakarta')::date then a.starts_on end,
        a.starts_on desc,a.bill_id limit 1
$patch$||substring(src from last);
end $$;

do $$
declare src text:=pg_get_functiondef('public.edu_material_visible(uuid,uuid)'::regprocedure);
  a text:=$old$from edu_admissions a where a.kos_id=p_kos and a.participant_id=p_person and a.program_id=l.program_id and a.status='Diterima'$old$;
  b text:=$old$from edu_admissions a where a.kos_id=p_kos and a.participant_id=p_person
      and a.package_id=l.package_id and a.status='Diterima'$old$;
begin
  if position(a in src)=0 or position(b in src)=0 then raise exception 'Material entitlement query changed';end if;
  execute replace(replace(src,a,'from edu_bill_enrollments(p_kos,p_person) a where a.program_id=l.program_id'),
    b,'from edu_bill_enrollments(p_kos,p_person) a where a.package_id=l.package_id');
end $$;
