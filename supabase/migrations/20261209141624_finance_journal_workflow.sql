-- A governed workflow alongside native accounting. Native operations and legacy permissions are unchanged.
create table prasara_private.journal_requests (
  id uuid primary key default gen_random_uuid(),
  kos_id uuid not null references public.kos(id) on delete cascade,
  request_key uuid not null,
  kind text not null check(kind in ('manual','adjustment','reversal')),
  status text not null default 'draft' check(status in ('draft','submitted','returned','posted')),
  entry_date date not null,
  description text not null,
  lines jsonb not null check(jsonb_typeof(lines)='array'),
  reason text,
  original_id uuid,
  posted_id uuid unique,
  posted_number text,
  created_by uuid not null,
  submitted_by uuid,
  reviewed_by uuid,
  approval_mode text check(approval_mode in ('separate','sole_owner')),
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp(),
  unique(kos_id,request_key),
  check((kind='reversal')=(original_id is not null)),
  check((status='posted')=(posted_id is not null and posted_number is not null))
);
create unique index journal_requests_one_reversal on prasara_private.journal_requests(kos_id,original_id) where original_id is not null;
create index journal_requests_list on prasara_private.journal_requests(kos_id,updated_at desc,id desc);
create table prasara_private.journal_request_events (
  id bigint generated always as identity primary key,
  request_id uuid not null references prasara_private.journal_requests(id) on delete cascade,
  action text not null check(action in ('create','update','submit','return','approve','reschedule')),
  actor_id uuid not null,
  reason text,
  mode text,
  created_at timestamptz not null default clock_timestamp()
);
create index journal_request_events_req on prasara_private.journal_request_events(request_id,id desc);
alter table prasara_private.journal_requests enable row level security;
alter table prasara_private.journal_request_events enable row level security;
revoke all on prasara_private.journal_requests,prasara_private.journal_request_events from public,anon,authenticated;

create function prasara_private.journal_workflow_guard(k uuid, require_plan boolean default true)
returns boolean language plpgsql stable set search_path=pg_catalog,public as $$
begin
  if auth.uid() is null then
    raise exception 'Akses keuangan diperlukan' using errcode='42501';
  end if;
  if prasara_private.finance_scope(k,current_date,current_date,null) is not null then
    raise exception 'Jurnal manual tanpa atribusi lokasi memerlukan akses seluruh bisnis' using errcode='42501';
  end if;
  if require_plan and not coalesce(public.plan_has(k,'jurnal_manual'),false) then
    raise exception 'BATAS_PAKET: Jurnal manual tersedia mulai Paket Bisnis.' using errcode='42501';
  end if;
  return coalesce(public.plan_has(k,'jurnal_manual'),false);
end $$;

create function prasara_private.journal_workflow_date(k uuid,d date)
returns void language plpgsql stable set search_path=pg_catalog,public as $$
begin
  if d is null or not isfinite(d) or d<date '1900-01-01' or d>(now() at time zone 'Asia/Jakarta')::date then
    raise exception 'Tanggal jurnal tidak valid' using errcode='22023';
  end if;
  if public.acct_period_closed(k,d) then
    raise exception 'Tanggal jurnal berada pada periode yang sudah ditutup' using errcode='55000';
  end if;
end $$;

create function prasara_private.journal_workflow_lines(k uuid,provided jsonb,check_balance boolean)
returns jsonb language plpgsql stable set search_path=pg_catalog,public as $$
declare ln jsonb; account_id uuid; account_code text; d numeric; c numeric; dr numeric:=0; cr numeric:=0;
  normalized jsonb:='[]'::jsonb; memo text;
begin
  if jsonb_typeof(provided) is distinct from 'array' then raise exception 'Baris jurnal harus berupa daftar' using errcode='22023'; end if;
  if jsonb_array_length(provided)>100 or octet_length(provided::text)>100000 then
    raise exception 'Maksimum 100 baris jurnal manual' using errcode='22023';
  end if;
  for ln in select value from jsonb_array_elements(provided) loop
    if jsonb_typeof(ln)<>'object' or coalesce((ln->>'account_id'),'') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
      raise exception 'Pilih akun yang valid' using errcode='22023';
    end if;
    account_id:=(ln->>'account_id')::uuid;
    select a.code into account_code from public.acct_accounts a where a.kos_id=k and a.id=account_id and a.active;
    if account_code is null then raise exception 'Akun tidak aktif atau bukan milik bisnis ini' using errcode='22023'; end if;
    if coalesce(ln->>'debit','0') !~ '^[0-9]{1,12}(\.[0-9]{1,2})?$'
        or coalesce(ln->>'credit','0') !~ '^[0-9]{1,12}(\.[0-9]{1,2})?$' then
      raise exception 'Nilai debit/kredit harus nonnegatif dengan maksimal 2 desimal' using errcode='22023';
    end if;
    d:=coalesce((ln->>'debit')::numeric,0); c:=coalesce((ln->>'credit')::numeric,0);
    memo:=nullif(btrim(ln->>'memo'),'');
    if (d>0)=(c>0) or length(coalesce(memo,''))>500 then
      raise exception 'Gunakan tepat satu nilai debit atau kredit positif pada setiap baris' using errcode='22023';
    end if;
    dr:=dr+d; cr:=cr+c;
    normalized:=normalized||jsonb_build_array(jsonb_build_object('account_id',account_id,'code',account_code,'debit',d,'credit',c,'memo',memo));
  end loop;
  if check_balance and (dr<=0 or dr<>cr or jsonb_array_length(normalized)<2
      or (select count(distinct x->>'account_id') from jsonb_array_elements(normalized) x)<2) then
    raise exception 'Jurnal harus seimbang, positif, dan memakai minimal dua akun berbeda' using errcode='22023';
  end if;
  return normalized;
end $$;

create function prasara_private.journal_workflow_approval(r prasara_private.journal_requests)
returns text language sql stable set search_path=pg_catalog,public as $$
  select case when not coalesce(public.member_can(r.kos_id,'team'),false) then null
    when auth.uid() is distinct from r.created_by and auth.uid() is distinct from r.submitted_by then 'separate'
    when exists(select 1 from public.kos_members m
          where m.kos_id=r.kos_id and m.active and m.role='pemilik' and m.user_id<>auth.uid()) then null
    else 'sole_owner' end;
$$;

create function prasara_private.journal_workflow_row(r prasara_private.journal_requests)
returns jsonb language sql stable set search_path=pg_catalog,public as $$
  select (to_jsonb(r)-'request_key'-'kos_id')||jsonb_build_object(
    'can_edit',r.kind in ('manual','adjustment') and r.status in ('draft','returned') and r.created_by=auth.uid() and plan.enabled,
    'can_submit',r.status in ('draft','returned') and r.created_by=auth.uid() and plan.enabled,
    'can_reschedule',r.kind='reversal' and r.status in ('draft','returned') and r.created_by=auth.uid() and plan.enabled,
    'can_approve',r.status='submitted' and plan.enabled and a.mode is not null and not public.acct_period_closed(r.kos_id,r.entry_date),
    'can_return',r.status='submitted' and plan.enabled and coalesce(public.member_can(r.kos_id,'team'),false),
    'next_approval_mode',case when r.status='submitted' then a.mode end,
    'history',(select coalesce(jsonb_agg(to_jsonb(e)-'request_id' order by e.id desc),'[]'::jsonb)
      from (select * from prasara_private.journal_request_events where request_id=r.id order by id desc limit 15) e))
  from (select prasara_private.journal_workflow_approval(r) mode) a
  cross join (select coalesce(public.plan_has(r.kos_id,'jurnal_manual'),false) enabled) plan;
$$;

create function public.finance_journal_requests(p_kos uuid,p_limit integer default 30,p_offset integer default 0)
returns jsonb language plpgsql stable security definer set search_path=pg_catalog,public as $$
declare lim integer:=least(100,greatest(coalesce(p_limit,30),1));
  ofs integer:=least(100000,greatest(coalesce(p_offset,0),0));
  entitled boolean; owner_right boolean; result jsonb;
begin
  entitled:=prasara_private.journal_workflow_guard(p_kos,false);
  owner_right:=coalesce(public.member_can(p_kos,'team'),false);
  with page as (
    select r from prasara_private.journal_requests r where r.kos_id=p_kos
    order by r.updated_at desc,r.id desc offset ofs limit lim+1
  ), numbered as (
    select r,row_number() over(order by (r).updated_at desc,(r).id desc) n from page
  )
  select jsonb_build_object('rows',coalesce(jsonb_agg(prasara_private.journal_workflow_row(r) order by n)
    filter(where n<=lim),'[]'::jsonb),'next_offset',case when count(*)>lim then ofs+lim end)
  into result from numbered;
  return result||jsonb_build_object('can_create',entitled,'can_approve',entitled and owner_right,
    'accounts',(select coalesce(jsonb_agg(jsonb_build_object('id',a.id,'code',a.code,'name',a.name,'type',a.type)
      order by a.code),'[]'::jsonb) from public.acct_accounts a where a.kos_id=p_kos and a.active));
end $$;

create function public.finance_journal_request_save(p_kos uuid,p_id uuid,p_date date,p_description text,
  p_lines jsonb,p_request_key uuid default null,p_expected_updated_at timestamptz default null,p_kind text default 'manual')
returns jsonb language plpgsql volatile security definer set search_path=pg_catalog,public as $$
declare r prasara_private.journal_requests%rowtype; normal_lines jsonb; actor uuid:=auth.uid();
  description_clean text:=btrim(p_description);
begin
  perform prasara_private.journal_workflow_guard(p_kos);
  if p_kind is null or p_kind not in ('manual','adjustment') then
    raise exception 'Jenis draf jurnal tidak valid' using errcode='22023';
  end if;
  if p_id is null and p_request_key is null then raise exception 'Kunci permintaan diperlukan' using errcode='22023'; end if;
  if p_id is null then
    perform pg_advisory_xact_lock(hashtextextended(concat_ws(':','journal-draft',p_kos,p_request_key),0));
    select * into r from prasara_private.journal_requests where kos_id=p_kos and request_key=p_request_key;
    if found then
      if r.created_by<>actor or r.kind<>p_kind then raise exception 'Kunci permintaan tidak dapat digunakan' using errcode='42501'; end if;
      return prasara_private.journal_workflow_row(r);
    end if;
  else
    select * into r from prasara_private.journal_requests where kos_id=p_kos and id=p_id for update;
    if not found or r.created_by<>actor then raise exception 'Draf jurnal tidak tersedia' using errcode='42501'; end if;
    if r.kind='reversal' or r.status not in ('draft','returned') then
      raise exception 'Hanya draf/retur manual yang dapat diedit oleh pembuat' using errcode='55000';
    end if;
    if p_expected_updated_at is not null and r.updated_at<>p_expected_updated_at then
      raise exception 'Draf berubah; muat ulang dahulu' using errcode='40001';
    end if;
  end if;
  if p_date is null or not isfinite(p_date) or p_date<date '1900-01-01' or p_date>(now() at time zone 'Asia/Jakarta')::date
    or coalesce(length(description_clean),0) not between 5 and 500 then
    raise exception 'Tanggal dan keterangan (5–500 karakter) diperlukan' using errcode='22023';
  end if;
  normal_lines:=prasara_private.journal_workflow_lines(p_kos,p_lines,false);
  if p_id is null then
    insert into prasara_private.journal_requests(kos_id,request_key,kind,entry_date,description,lines,created_by)
      values(p_kos,p_request_key,p_kind,p_date,description_clean,normal_lines,actor) returning * into r;
  else
    update prasara_private.journal_requests set kind=p_kind,entry_date=p_date,description=description_clean,lines=normal_lines,updated_at=clock_timestamp()
      where id=p_id returning * into r;
  end if;
  insert into prasara_private.journal_request_events(request_id,action,actor_id)
    values(r.id,case when p_id is null then 'create' else 'update' end,actor);
  return prasara_private.journal_workflow_row(r);
end $$;

create function public.finance_journal_request_reversal(p_kos uuid,p_original_id uuid,p_date date,
  p_reason text,p_request_key uuid)
returns jsonb language plpgsql volatile security definer set search_path=pg_catalog,public as $$
declare r prasara_private.journal_requests%rowtype; e public.acct_entries%rowtype; reversal_lines jsonb;
  actor uuid:=auth.uid(); reason_clean text:=btrim(p_reason);
begin
  perform prasara_private.journal_workflow_guard(p_kos);
  if p_original_id is null or p_request_key is null or coalesce(length(reason_clean),0) not between 5 and 500 then
    raise exception 'Jurnal asal dan alasan pembalikan (5–500 karakter) diperlukan' using errcode='22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(concat_ws(':','journal-draft',p_kos,p_request_key),0));
  perform pg_advisory_xact_lock(hashtextextended(concat_ws(':','journal-reversal',p_kos,p_original_id),0));
  select * into r from prasara_private.journal_requests where kos_id=p_kos and request_key=p_request_key;
  if found then
    if r.created_by<>actor or r.original_id is distinct from p_original_id then
      raise exception 'Kunci permintaan tidak dapat digunakan' using errcode='42501';
    end if;
    return prasara_private.journal_workflow_row(r);
  end if;
  select * into e from public.acct_entries where id=p_original_id and kos_id=p_kos;
  if not found or e.kind<>'manual' or e.source_type is not null or e.source_id is not null
      or exists(select 1 from prasara_private.journal_requests j
        where j.kos_id=p_kos and j.kind='reversal' and j.posted_id=p_original_id) then
    raise exception 'Hanya jurnal manual asli yang dapat dibalik; balik transaksi otomatis dari sumbernya' using errcode='22023';
  end if;
  if exists(select 1 from prasara_private.journal_requests j where j.kos_id=p_kos and j.original_id=p_original_id) then
    raise exception 'Jurnal ini sudah mempunyai permintaan pembalikan' using errcode='23505';
  end if;
  perform prasara_private.journal_workflow_date(p_kos,p_date);
  if p_date<e.entry_date then raise exception 'Tanggal pembalikan tidak boleh sebelum jurnal asal' using errcode='22023'; end if;
  select coalesce(jsonb_agg(jsonb_build_object('account_id',l.account_id,'debit',l.credit,'credit',l.debit,'memo',l.memo) order by l.id),'[]'::jsonb)
    into reversal_lines from public.acct_lines l where l.kos_id=p_kos and l.entry_id=e.id;
  reversal_lines:=prasara_private.journal_workflow_lines(p_kos,reversal_lines,true);
  insert into prasara_private.journal_requests(kos_id,request_key,kind,entry_date,description,lines,reason,original_id,created_by)
    values(p_kos,p_request_key,'reversal',p_date,'Pembalikan '||e.number||': '||reason_clean,reversal_lines,reason_clean,e.id,actor)
    returning * into r;
  insert into prasara_private.journal_request_events(request_id,action,actor_id,reason) values(r.id,'create',actor,reason_clean);
  return prasara_private.journal_workflow_row(r);
end $$;

create function public.finance_journal_request_action(p_kos uuid,p_id uuid,p_action text,p_reason text default null,p_expected_updated_at timestamptz default null,p_date date default null)
returns jsonb language plpgsql volatile security definer set search_path=pg_catalog,public as $$
declare r prasara_private.journal_requests%rowtype; actor uuid:=auth.uid(); approval text; number_posted text;
  id_posted uuid; normalized_lines jsonb; reason_clean text:=nullif(btrim(p_reason),'');
begin
  perform prasara_private.journal_workflow_guard(p_kos);
  if p_action is null or p_action not in ('submit','approve','return','reschedule') or length(coalesce(reason_clean,''))>500 then
    raise exception 'Tindakan jurnal tidak valid' using errcode='22023';
  end if;
  select * into r from prasara_private.journal_requests where kos_id=p_kos and id=p_id for update;
  if not found then raise exception 'Permintaan jurnal tidak ditemukan' using errcode='42501'; end if;
  if not (p_action='approve' and r.status='posted')
     and (p_action='approve' or p_expected_updated_at is not null) and r.updated_at is distinct from p_expected_updated_at then
    raise exception 'Versi jurnal berubah. Muat ulang dan periksa kembali sebelum memutuskan.' using errcode='40001';
  end if;
  if p_action='reschedule' then
    if r.kind<>'reversal' or r.created_by<>actor or r.status not in ('draft','returned') then
      raise exception 'Hanya pembuat dapat mengganti tanggal draf pembalikan' using errcode='42501';
    end if;
    perform prasara_private.journal_workflow_date(p_kos,p_date);
    if not exists(select 1 from public.acct_entries j where j.kos_id=p_kos and j.id=r.original_id and j.entry_date<=p_date) then
      raise exception 'Tanggal pembalikan tidak boleh sebelum jurnal asal' using errcode='22023';
    end if;
    if r.entry_date=p_date then return prasara_private.journal_workflow_row(r); end if;
    reason_clean:=concat_ws(' ',r.entry_date::text,'→',p_date::text,reason_clean);
    update prasara_private.journal_requests set entry_date=p_date,updated_at=clock_timestamp() where id=p_id returning * into r;
  elsif p_action='submit' then
    if r.created_by<>actor then raise exception 'Hanya pembuat yang boleh mengajukan draf' using errcode='42501'; end if;
    if r.status='submitted' and r.submitted_by=actor then return prasara_private.journal_workflow_row(r); end if;
    if r.status not in ('draft','returned') then raise exception 'Status tidak dapat diajukan' using errcode='55000'; end if;
    perform prasara_private.journal_workflow_date(p_kos,r.entry_date);
    normalized_lines:=prasara_private.journal_workflow_lines(p_kos,r.lines,true);
    update prasara_private.journal_requests set status='submitted',lines=normalized_lines,
      submitted_by=actor,reviewed_by=null,updated_at=clock_timestamp() where id=p_id returning * into r;
  elsif p_action='return' then
    if not coalesce(public.member_can(p_kos,'team'),false) then raise exception 'Hanya pemilik yang dapat mengembalikan jurnal' using errcode='42501'; end if;
    if r.status='returned' and r.reviewed_by=actor then return prasara_private.journal_workflow_row(r); end if;
    if r.status<>'submitted' then raise exception 'Hanya jurnal yang diajukan dapat dikembalikan' using errcode='55000'; end if;
    if coalesce(length(reason_clean),0)<5 then raise exception 'Tulis alasan pengembalian (setidaknya 5 karakter)' using errcode='22023'; end if;
    update prasara_private.journal_requests set status='returned',reviewed_by=actor,updated_at=clock_timestamp()
      where id=p_id returning * into r;
  else
    if not coalesce(public.member_can(p_kos,'team'),false) then raise exception 'Hanya pemilik yang dapat menyetujui jurnal' using errcode='42501'; end if;
    if r.status='posted' then return prasara_private.journal_workflow_row(r); end if;
    if r.status<>'submitted' then raise exception 'Hanya jurnal yang sudah diajukan dapat diposting' using errcode='55000'; end if;
    approval:=prasara_private.journal_workflow_approval(r);
    if approval is null then raise exception 'Pemilik lain harus menyetujui pengajuan ini' using errcode='42501'; end if;
    if approval='sole_owner' and reason_clean is null then
      reason_clean:='Pengecualian: satu-satunya pemilik aktif meninjau pengajuannya sendiri.';
    end if;
    -- Native sync and native manual numbering use this same xact lock. Re-check after acquiring it.
    perform pg_advisory_xact_lock(hashtext('acct:'||p_kos::text));
    perform prasara_private.journal_workflow_date(p_kos,r.entry_date);
    normalized_lines:=prasara_private.journal_workflow_lines(p_kos,r.lines,true);
    number_posted:=public.acct_manual(p_kos,r.entry_date,r.description,normalized_lines);
    select id into strict id_posted from public.acct_entries where kos_id=p_kos and number=number_posted;
    update prasara_private.journal_requests set status='posted',lines=normalized_lines,posted_id=id_posted,posted_number=number_posted,
      approval_mode=approval,reviewed_by=actor,updated_at=clock_timestamp() where id=p_id returning * into r;
  end if;
  insert into prasara_private.journal_request_events(request_id,action,actor_id,reason,mode)
    values(r.id,p_action,actor,reason_clean,approval);
  return prasara_private.journal_workflow_row(r);
end $$;

revoke all on function prasara_private.journal_workflow_guard(uuid,boolean),
  prasara_private.journal_workflow_date(uuid,date),prasara_private.journal_workflow_lines(uuid,jsonb,boolean),
  prasara_private.journal_workflow_approval(prasara_private.journal_requests),
  prasara_private.journal_workflow_row(prasara_private.journal_requests) from public,anon,authenticated;
revoke all on function public.finance_journal_requests(uuid,integer,integer),
  public.finance_journal_request_save(uuid,uuid,date,text,jsonb,uuid,timestamptz,text),
  public.finance_journal_request_reversal(uuid,uuid,date,text,uuid),
  public.finance_journal_request_action(uuid,uuid,text,text,timestamptz,date) from public,anon,authenticated;
grant execute on function public.finance_journal_requests(uuid,integer,integer),
  public.finance_journal_request_save(uuid,uuid,date,text,jsonb,uuid,timestamptz,text),
  public.finance_journal_request_reversal(uuid,uuid,date,text,uuid),
  public.finance_journal_request_action(uuid,uuid,text,text,timestamptz,date) to authenticated;
