-- Program remains a Business Builder record. Packages are separate rows with their own pricing and validity.
create table public.edu_program_profiles (
  program_id uuid primary key references public.bb_records(id) on delete cascade,
  kos_id uuid not null references public.kos(id) on delete cascade,
  level text not null default '',
  sessions integer not null default 1 check (sessions between 1 and 500),
  minutes integer not null default 60 check (minutes between 1 and 720),
  capacity integer not null default 10 check (capacity between 1 and 10000),
  requirements text not null default '',
  outcome text not null default '',
  evaluation text not null default '',
  curriculum text not null default '',
  active boolean not null default true
);
create table public.edu_packages (
  id uuid primary key default gen_random_uuid(),
  kos_id uuid not null references public.kos(id) on delete cascade,
  program_id uuid not null references public.bb_records(id) on delete restrict,
  name text not null check (length(trim(name)) between 2 and 100),
  kind text not null check (kind in ('Bulanan','Per sesi','Privat','Kelompok')),
  price numeric(14,2) not null check (price between 0 and 999999999),
  sessions integer not null check (sessions between 1 and 500),
  valid_days integer not null check (valid_days between 1 and 3650),
  promo_price numeric(14,2) check (promo_price between 0 and price),
  promo_until date,
  active boolean not null default true,
  check ((promo_price is null) = (promo_until is null))
);
create index edu_packages_by_program on public.edu_packages(kos_id,program_id);
create table public.edu_admissions (
  id uuid primary key default gen_random_uuid(),
  number bigint generated always as identity unique,
  kos_id uuid not null references public.kos(id) on delete cascade,
  package_id uuid not null references public.edu_packages(id) on delete restrict,
  program_id uuid not null references public.bb_records(id) on delete restrict,
  class_id uuid references public.bb_records(id) on delete restrict,
  session_id uuid references public.bb_records(id) on delete restrict,
  identity_data jsonb not null,
  package_name text not null,
  quoted_price numeric(14,2) not null,
  valid_days integer not null,
  source text not null check (source in ('Admin','Portal online')),
  status text not null default 'Menunggu' check (status in ('Menunggu','Daftar tunggu','Diterima','Ditolak')),
  note text not null default '',
  participant_id uuid unique references public.bb_records(id) on delete restrict,
  bill_id uuid unique references public.bb_records(id) on delete restrict,
  created_at timestamptz not null default now(),
  starts_on date,
  decided_at timestamptz,
  decided_by text,
  request_key uuid not null unique,
  device_hash text
);
create index edu_admissions_workspace on public.edu_admissions(kos_id,created_at desc);
create index edu_admissions_device on public.edu_admissions(kos_id,device_hash,created_at desc) where device_hash is not null;

alter table public.edu_program_profiles enable row level security;
alter table public.edu_packages enable row level security;
alter table public.edu_admissions enable row level security;
revoke all on public.edu_program_profiles,public.edu_packages,public.edu_admissions from public,anon,authenticated;
create trigger zz_kos_open_guard before insert or update or delete on public.edu_program_profiles for each row execute function public.kos_open_guard();
create trigger zz_kos_open_guard before insert or update or delete on public.edu_packages for each row execute function public.kos_open_guard();
create trigger zz_kos_open_guard before insert or update or delete on public.edu_admissions for each row execute function public.kos_open_guard();

create function public.edu_ready(p_kos uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from kos k join bb_workspace w on w.kos_id=k.id
    where k.id=p_kos and k.business_type='kustom' and k.closed_at is null and k.suspended_at is null
      and coalesce(k.setup_status,'active')='active' and w.status='aktif'
      and (k.category_code='pendidikan' or ((k.category_code is null or k.category_code='lainnya')
        and (k.template_code='bb_pendidikan' or w.template='bb_pendidikan'))));
$$;

create function public.edu_objects(p_kos uuid,p_key text,p_id uuid default null) returns setof public.bb_records
language sql stable security definer set search_path = public as $$
  select r.* from bb_records r join bb_objects o on o.id=r.object_id and o.kos_id=r.kos_id
  where r.kos_id=p_kos and o.key=p_key and o.active and r.archived_at is null and (p_id is null or r.id=p_id);
$$;

create function public.edu_catalog_data(p_kos uuid,p_public boolean) returns jsonb
language sql stable security definer set search_path = public as $$
  with programmes as (
    select r.id,r.title as name,coalesce(r.data->>'keterangan','') description,
      coalesce(p.level,'') level,coalesce(p.sessions,1) sessions,coalesce(p.minutes,60) minutes,coalesce(p.capacity,10) capacity,
      coalesce(p.requirements,'') requirements,coalesce(p.outcome,'') outcome,coalesce(p.evaluation,'') evaluation,
      coalesce(p.curriculum,'') curriculum,coalesce(p.active,true) active
    from edu_objects(p_kos,'program') r left join edu_program_profiles p on p.program_id=r.id
    where not p_public or coalesce(p.active,true)
  ), packages as (
    select p.id,p.program_id,p.name,p.kind,p.price,p.sessions,p.valid_days,p.promo_price,p.promo_until,p.active,
      case when p.promo_until >= (now() at time zone 'Asia/Jakarta')::date then coalesce(p.promo_price,p.price) else p.price end effective_price
    from edu_packages p join programmes r on r.id=p.program_id where p.kos_id=p_kos and (not p_public or p.active)
  ), classes as (
    select r.id,r.title name,r.data->>'program' program_id,r.data->>'pelatih' trainer
    from edu_objects(p_kos,'kelas') r join programmes p on p.id::text=r.data->>'program'
  ), sessions as (
    select r.id,r.title name,r.data->>'kelas_id' class_id,r.data->>'mulai' start_at
    from edu_objects(p_kos,'sesi') r join classes c on c.id::text=r.data->>'kelas_id'
  ), participant_stats as (
    select r.data->>'program' program_id,r.data->>'kelas_id' class_id,count(*) total
    from (select * from edu_objects(p_kos,'siswa') union all select * from edu_objects(p_kos,'peserta')) r
    where not p_public and coalesce(r.data->>'status_peserta','Aktif') <> 'Selesai'
    group by 1,2
  ), revenue as (
    select a.program_id,sum(case when s.label='Lunas' then coalesce((b.data->>'jumlah')::numeric,a.quoted_price) else 0 end) total
    from edu_admissions a join bb_records b on b.id=a.bill_id join bb_statuses s on s.id=b.status_id
    where not p_public and a.kos_id=p_kos and member_in('finance',p_kos) and b.archived_at is null group by a.program_id
  )
  select jsonb_build_object(
    'participant_count',case when p_public then null else coalesce((select sum(total) from participant_stats),0) end,
    'programs',coalesce((select jsonb_agg(to_jsonb(p) || case when p_public then '{}'::jsonb else jsonb_build_object(
      'participants',coalesce((select sum(total) from participant_stats x where x.program_id=p.id::text or x.class_id in (select id::text from classes where program_id=p.id::text)),0),
      'occupied',coalesce((select sum(total) from participant_stats x where x.class_id in (select id::text from classes where program_id=p.id::text)),0),
      'revenue',(select total from revenue where program_id=p.id),
      'class_count',(select count(*) from classes where program_id=p.id::text)) end order by p.name) from programmes p),'[]'::jsonb),
    'packages',coalesce((select jsonb_agg(to_jsonb(p) order by p.name) from packages p),'[]'::jsonb),
    'classes',coalesce((select jsonb_agg(to_jsonb(c) order by c.name) from classes c),'[]'::jsonb),
    'sessions',coalesce((select jsonb_agg(to_jsonb(s) order by s.start_at) from sessions s),'[]'::jsonb));
$$;

create function public.edu_catalog(p_kos uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  perform bb_kustom(p_kos,'ops');
  if not edu_ready(p_kos) then raise exception 'Ruang kerja pendidikan belum aktif'; end if;
  return edu_catalog_data(p_kos,false);
end $$;

create function public.edu_program_save(p_kos uuid,p_id uuid,p jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare obj uuid; saved uuid := coalesce(p_id,gen_random_uuid());
begin
  perform bb_kustom(p_kos,'settings');
  if not edu_ready(p_kos) then raise exception 'Ruang kerja pendidikan belum aktif'; end if;
  select id into obj from bb_objects where kos_id=p_kos and key='program' and active;
  if obj is null or nullif(trim(p->>'name'),'') is null then raise exception 'Nama program wajib diisi'; end if;
  if p_id is not null and not exists(select from edu_objects(p_kos,'program',p_id)) then raise exception 'Program tidak ditemukan'; end if;
  perform bb_record_save(saved,p_kos,obj,
    coalesce((select data from edu_objects(p_kos,'program',saved)),'{}'::jsonb)
    || jsonb_build_object('nama',left(trim(p->>'name'),120),'keterangan',left(coalesce(p->>'description',''),3000)),null);
  insert into edu_program_profiles(program_id,kos_id,level,sessions,minutes,capacity,requirements,outcome,evaluation,curriculum,active)
  values(saved,p_kos,left(coalesce(p->>'level',''),80),(p->>'sessions')::int,(p->>'minutes')::int,(p->>'capacity')::int,
    left(coalesce(p->>'requirements',''),2000),left(coalesce(p->>'outcome',''),2000),left(coalesce(p->>'evaluation',''),2000),
    left(coalesce(p->>'curriculum',''),12000),coalesce((p->>'active')::boolean,true))
  on conflict(program_id) do update set level=excluded.level,sessions=excluded.sessions,minutes=excluded.minutes,capacity=excluded.capacity,
    requirements=excluded.requirements,outcome=excluded.outcome,evaluation=excluded.evaluation,curriculum=excluded.curriculum,active=excluded.active;
  if jsonb_typeof(p->'initial_package')='object' then
    perform edu_package_save(p_kos,null,(p->'initial_package') || jsonb_build_object('program_id',saved));
  end if;
  return saved;
end $$;

create function public.edu_package_save(p_kos uuid,p_id uuid,p jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare program uuid := (p->>'program_id')::uuid; saved uuid := coalesce(p_id,gen_random_uuid());
begin
  perform bb_kustom(p_kos,'settings');
  if not edu_ready(p_kos) or program is null or not exists(select from edu_objects(p_kos,'program',program)) then raise exception 'Program tidak tersedia'; end if;
  if p_id is not null and not exists(select from edu_packages where id=p_id and kos_id=p_kos and program_id=program) then raise exception 'Paket tidak ditemukan'; end if;
  insert into edu_packages(id,kos_id,program_id,name,kind,price,sessions,valid_days,promo_price,promo_until,active)
  values(saved,p_kos,program,left(trim(p->>'name'),100),p->>'kind',(p->>'price')::numeric,(p->>'sessions')::integer,
    (p->>'valid_days')::integer,nullif(p->>'promo_price','')::numeric,nullif(p->>'promo_until','')::date,coalesce((p->>'active')::boolean,true))
  on conflict(id) do update set name=excluded.name,kind=excluded.kind,price=excluded.price,sessions=excluded.sessions,valid_days=excluded.valid_days,
    promo_price=excluded.promo_price,promo_until=excluded.promo_until,active=excluded.active;
  return saved;
end $$;

create function public.edu_public_workspace(p_slug text) returns uuid
language sql stable security definer set search_path = public as $$
  select pg.kos_id from public_pages pg where pg.slug=lower(p_slug) and pg.enabled and pg.show_prices and module_on(pg.kos_id,'u_halaman') and edu_ready(pg.kos_id);
$$;
create function public.edu_portal(p_slug text) returns jsonb
language sql stable security definer set search_path = public as $$
  select edu_catalog_data(k.id,true)||jsonb_build_object('business',k.name) from kos k where k.id=edu_public_workspace(p_slug);
$$;

create function public.edu_admission_create(p_kos uuid,p jsonb,p_hash text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  pkg edu_packages;
  selected_class uuid := nullif(p->>'class_id','')::uuid;
  selected_session uuid := nullif(p->>'session_id','')::uuid;
  request_id uuid := (p->>'request_key')::uuid;
  person text := left(trim(coalesce(p->>'name','')),120);
  guardian text := left(trim(coalesce(p->>'guardian','')),120);
  phone text := regexp_replace(coalesce(p->>'phone',''),'[^0-9+]','','g');
  birth date := nullif(p->>'birth','')::date;
  row edu_admissions;
  offered numeric;
begin
  if not edu_ready(p_kos) or request_id is null then raise exception 'Pendaftaran tidak tersedia'; end if;
  -- Serialize retries before looking up the request so they return the original registration.
  perform pg_advisory_xact_lock(hashtextextended(request_id::text,0));
  select * into row from edu_admissions where request_key=request_id and kos_id=p_kos and device_hash is not distinct from p_hash;
  if found then return jsonb_build_object('id',row.id,'number',row.number,'price',row.quoted_price); end if;
  if p_hash is not null then
    perform pg_advisory_xact_lock(hashtextextended(p_kos::text || p_hash,1));
    if (select count(*) from edu_admissions where kos_id=p_kos and device_hash=p_hash and created_at>now()-interval '1 day') >= 10 then
      raise exception 'Batas pendaftaran online hari ini tercapai';
    end if;
  end if;
  if length(person)<2 or length(guardian)<2 or phone !~ '^\+?[0-9]{7,16}$' or birth is null or birth > current_date
    or coalesce(p->>'gender','') not in ('Perempuan','Laki-laki') then raise exception 'Periksa identitas dan kontak wali'; end if;
  select e.* into pkg from edu_packages e join edu_objects(p_kos,'program') r on r.id=e.program_id
  left join edu_program_profiles profile on profile.program_id=e.program_id
  where e.id=(p->>'package_id')::uuid and e.kos_id=p_kos and e.active and coalesce(profile.active,true);
  if pkg.id is null then raise exception 'Paket aktif tidak ditemukan'; end if;
  offered := case when pkg.promo_until >= (now() at time zone 'Asia/Jakarta')::date then coalesce(pkg.promo_price,pkg.price) else pkg.price end;
  if p ? 'expected_price' and (p->>'expected_price')::numeric is distinct from offered then
    raise exception 'Tarif paket berubah. Muat ulang formulir dan konfirmasi tarif terbaru';
  end if;
  if selected_class is not null and not exists(select from edu_objects(p_kos,'kelas',selected_class) where data->>'program'=pkg.program_id::text) then raise exception 'Kelas tidak sesuai program'; end if;
  if selected_session is not null and (selected_class is null or not exists(select from edu_objects(p_kos,'sesi',selected_session) where data->>'kelas_id'=selected_class::text)) then raise exception 'Sesi tidak sesuai kelas'; end if;
  insert into edu_admissions(kos_id,package_id,program_id,class_id,session_id,identity_data,package_name,quoted_price,valid_days,source,note,request_key,device_hash)
  values(p_kos,pkg.id,pkg.program_id,selected_class,selected_session,jsonb_build_object('name',person,'guardian',guardian,
    'phone',phone,'birth',birth,'gender',p->>'gender','email',left(coalesce(p->>'email',''),160),
    'address',left(coalesce(p->>'address',''),500),'relation',left(coalesce(p->>'relation',''),40)),pkg.name,
    offered,pkg.valid_days,case when p_hash is null then 'Admin' else 'Portal online' end,left(coalesce(p->>'note',''),1000),request_id,p_hash)
  returning * into row;
  return jsonb_build_object('id',row.id,'number',row.number,'price',row.quoted_price);
end $$;

create function public.edu_admission_save(p_kos uuid,p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  perform bb_kustom(p_kos,'ops');
  return edu_admission_create(p_kos,p,null);
end $$;
create function public.edu_admission_public(p_slug text,p jsonb,p_hash text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare workspace uuid := edu_public_workspace(p_slug);
begin
  if workspace is null or coalesce(p_hash,'') !~ '^[a-f0-9]{64}$' or p->>'consent' is distinct from 'true' then raise exception 'Pendaftaran online tidak tersedia'; end if;
  return edu_admission_create(workspace,p,p_hash);
end $$;

create function public.edu_admission_list(p_kos uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  perform bb_kustom(p_kos,'ops');
  if not edu_ready(p_kos) then raise exception 'Ruang kerja pendidikan belum aktif'; end if;
  return jsonb_build_object('slug',(select slug from public_pages where kos_id=p_kos and edu_public_workspace(slug)=p_kos limit 1),
    'rows',coalesce((select jsonb_agg(to_jsonb(a)-'device_hash'-'request_key' order by a.created_at desc)
      from (select * from edu_admissions where kos_id=p_kos order by created_at desc limit 2000) a),'[]'::jsonb));
end $$;

create function public.edu_admission_decide(p_kos uuid,p_id uuid,p_status text,p_note text default '') returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  a edu_admissions; student_obj bb_objects; bill_obj bb_objects; class_limit int; occupied int;
  student_id uuid; bill uuid; student_data jsonb; bill_data jsonb; student_field text;
  start_date date := (now() at time zone 'Asia/Jakarta')::date;
begin
  perform bb_kustom(p_kos,'settings');
  if not edu_ready(p_kos) or p_status not in ('Diterima','Ditolak','Daftar tunggu','Menunggu') then raise exception 'Keputusan tidak valid'; end if;
  select * into a from edu_admissions where kos_id=p_kos and id=p_id for update;
  if not found then raise exception 'Pendaftaran tidak ditemukan'; end if;
  if a.status=p_status then return jsonb_build_object('status',a.status,'participant_id',a.participant_id,'bill_id',a.bill_id); end if;
  if a.status in ('Diterima','Ditolak') then raise exception 'Keputusan pendaftaran sudah final'; end if;
  if p_status='Diterima' then
    -- Recheck references at the point of acceptance.
    if not exists(select from edu_objects(p_kos,'program',a.program_id)) then raise exception 'Program sudah tidak tersedia'; end if;
    if a.class_id is not null then
      perform pg_advisory_xact_lock(hashtextextended(a.class_id::text,2));
      if not exists(select from edu_objects(p_kos,'kelas',a.class_id) where data->>'program'=a.program_id::text) then raise exception 'Kelas sudah tidak tersedia'; end if;
      select coalesce((select capacity from edu_program_profiles where program_id=a.program_id),10) into class_limit;
      select count(*) into occupied from (select * from edu_objects(p_kos,'siswa') union all select * from edu_objects(p_kos,'peserta')) r
      where r.data->>'kelas_id'=a.class_id::text and coalesce(r.data->>'status_peserta','Aktif')<>'Selesai';
      if occupied>=class_limit then raise exception 'Kelas penuh. Pindahkan pendaftaran ke daftar tunggu.'; end if;
    end if;
    if a.session_id is not null then
      select (data->>'mulai')::timestamptz at time zone 'Asia/Jakarta' into start_date from edu_objects(p_kos,'sesi',a.session_id) where data->>'kelas_id'=a.class_id::text;
      if not found or start_date is null then raise exception 'Sesi sudah tidak tersedia'; end if;
    end if;
    select * into student_obj from bb_objects where kos_id=p_kos and key in ('siswa','peserta') and active order by (key='siswa') desc limit 1;
    select * into bill_obj from bb_objects where kos_id=p_kos and key='tagihan' and active;
    if student_obj.id is null or bill_obj.id is null then raise exception 'Modul peserta dan tagihan harus aktif'; end if;
    select f.key into student_field from bb_fields f where f.object_id=bill_obj.id and f.type='reference' and f.ref_object=student_obj.id and f.active order by f.sort limit 1;
    if student_field is null then raise exception 'Tagihan belum terhubung ke data peserta'; end if;
    student_id := gen_random_uuid(); bill := gen_random_uuid();
    student_data := jsonb_build_object('nama',a.identity_data->>'name','wali',a.identity_data->>'guardian','no_hp',a.identity_data->>'phone',
      'tanggal_lahir',a.identity_data->>'birth','jenis_kelamin',a.identity_data->>'gender','hubungan',nullif(a.identity_data->>'relation',''),
      'mulai',start_date,'program',a.program_id,'kelas_id',a.class_id,'status_peserta','Aktif');
    student_data := student_data || jsonb_build_object(coalesce(student_obj.title_field,'nama'),a.identity_data->>'name');
    select coalesce(jsonb_object_agg(f.key,student_data->f.key),'{}') into student_data
      from bb_fields f where f.object_id=student_obj.id and f.active and student_data ? f.key
        and (f.type<>'select' or student_data->>f.key=any(f.choices));
    perform bb_record_save(student_id,p_kos,student_obj.id,student_data,null);
    bill_data := jsonb_build_object(student_field,student_id,'periode','REG-' || a.number || ' · ' || a.package_name,
      'jumlah',a.quoted_price,'jatuh_tempo',greatest(start_date,(now() at time zone 'Asia/Jakarta')::date));
    perform bb_record_save(bill,p_kos,bill_obj.id,bill_data,null);
    perform bb_event(student_id,'ubah','Diterima dari pendaftaran REG-' || a.number || ' · Paket ' || a.package_name || ' · Berlaku ' || a.valid_days || ' hari');
  end if;
  update edu_admissions set status=p_status,starts_on=case when p_status='Diterima' then start_date end,note=left(coalesce(nullif(trim(p_note),''),note),1000),
    participant_id=student_id,bill_id=bill,decided_at=now(),decided_by=actor_email()
  where id=a.id;
  return jsonb_build_object('status',p_status,'participant_id',student_id,'bill_id',bill);
end $$;

create function public.edu_admission_place(p_kos uuid,p_id uuid,p_class uuid,p_session uuid) returns void
language plpgsql security definer set search_path = public as $$
declare a edu_admissions;
begin
  perform bb_kustom(p_kos,'settings');
  if not edu_ready(p_kos) then raise exception 'Ruang kerja pendidikan belum aktif'; end if;
  select * into a from edu_admissions where kos_id=p_kos and id=p_id for update;
  if not found or a.status not in ('Menunggu','Daftar tunggu') then raise exception 'Pendaftaran tidak bisa diubah'; end if;
  if p_class is not null and not exists(select from edu_objects(p_kos,'kelas',p_class) where data->>'program'=a.program_id::text) then raise exception 'Kelas tidak sesuai program'; end if;
  if p_session is not null and (p_class is null or not exists(select from edu_objects(p_kos,'sesi',p_session) where data->>'kelas_id'=p_class::text)) then raise exception 'Sesi tidak sesuai kelas'; end if;
  update edu_admissions set class_id=p_class,session_id=p_session where id=a.id;
end $$;

create function public.edu_participant_admission(p_kos uuid,p_participant uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  perform bb_kustom(p_kos,'ops');
  if not edu_ready(p_kos) then return null; end if;
  return (select jsonb_build_object('id',a.id,'number',a.number,'package_name',a.package_name,'starts_on',a.starts_on,
    'valid_until',a.starts_on+a.valid_days-1,'session_id',a.session_id,'bill_id',a.bill_id)
    from edu_admissions a where a.kos_id=p_kos and a.participant_id=p_participant and a.status='Diterima');
end $$;

-- Documents use the same private attachment path, role checks, and quotas as existing modules.
alter table public.attachments drop constraint attachments_entity_check;
alter table public.attachments add constraint attachments_entity_check check (entity in ('bb_record','svc_order','maint_ticket','occupant','expense','project','room_item','room_inspection','contract','edu_admission'));
do $$ declare source text := pg_get_functiondef('public.att_target(text,uuid)'::regprocedure);
begin
  if position('  if p_entity = ''bb_record'' then' in source)=0 then raise exception 'Attachment target signature changed'; end if;
  execute replace(source,'  if p_entity = ''bb_record'' then',$patch$  if p_entity = 'edu_admission' then
    select a.kos_id, 'ops', 'ops' into kos_id, read_area, write_area from edu_admissions a where a.id=p_id;
  elsif p_entity = 'bb_record' then$patch$);
end $$;

revoke execute on function public.edu_ready(uuid),public.edu_objects(uuid,text,uuid),public.edu_catalog_data(uuid,boolean),public.edu_public_workspace(text),
  public.edu_admission_create(uuid,jsonb,text),public.edu_admission_public(text,jsonb,text),
  public.edu_catalog(uuid),public.edu_program_save(uuid,uuid,jsonb),public.edu_package_save(uuid,uuid,jsonb),
  public.edu_admission_save(uuid,jsonb),public.edu_admission_list(uuid),public.edu_admission_decide(uuid,uuid,text,text),public.edu_admission_place(uuid,uuid,uuid,uuid),public.edu_participant_admission(uuid,uuid),public.edu_portal(text)
  from public,anon,authenticated;
grant execute on function public.edu_catalog(uuid),public.edu_program_save(uuid,uuid,jsonb),public.edu_package_save(uuid,uuid,jsonb),
  public.edu_admission_save(uuid,jsonb),public.edu_admission_list(uuid),public.edu_admission_decide(uuid,uuid,text,text),public.edu_admission_place(uuid,uuid,uuid,uuid),public.edu_participant_admission(uuid,uuid) to authenticated;
grant execute on function public.edu_portal(text) to anon,authenticated;
grant execute on function public.edu_admission_public(text,jsonb,text) to service_role;
