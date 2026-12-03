-- Teaching information extends the SDM employee identity.
create table public.edu_instructors (
  staff_id uuid primary key references public.staff(id) on delete cascade,
  kos_id uuid not null references public.kos(id) on delete cascade,
  schedule_name text not null check(length(trim(schedule_name)) between 2 and 120),
  role text not null check(role in ('Guru','Tutor','Pelatih','Instruktur','Mentor','Trainer')),
  specialties text not null default '' check(length(specialties)<=500),
  certificate text not null default '' check(length(certificate)<=500),
  certificate_until date,
  email text check(length(email)<=160), address text check(length(address)<=500),
  birth date, gender text check(gender in ('Laki-laki','Perempuan')),
  available_days smallint[] not null default '{}' check(available_days <@ array[1,2,3,4,5,6,7]::smallint[]),
  program_ids uuid[] not null default '{}',
  monthly numeric(12,2) not null default 0 check(monthly>=0),
  hourly numeric(12,2) not null default 0 check(hourly>=0),
  per_session numeric(12,2) not null default 0 check(per_session>=0),
  commission numeric(5,2) not null default 0 check(commission between 0 and 100)
);
create unique index edu_instructor_schedule_name on public.edu_instructors(kos_id,public.edu_schedule_key(schedule_name));
create table public.edu_instructor_reviews (
  staff_id uuid not null references public.edu_instructors(staff_id) on delete cascade,
  period date not null,
  rating numeric(2,1) check(rating between 1 and 5),
  note text not null default '' check(length(note)<=1000),
  commission_basis numeric(12,2) not null default 0 check(commission_basis>=0),
  primary key(staff_id,period)
);
alter table public.edu_instructors enable row level security;
alter table public.edu_instructor_reviews enable row level security;
revoke all on public.edu_instructors,public.edu_instructor_reviews from public,anon,authenticated;
alter table public.payroll_lines add column education_honor numeric(14,2) not null default 0
  check(education_honor>=0 and bonus>=education_honor);
create trigger zz_kos_open_guard before insert or update or delete on public.edu_instructors
  for each row execute function public.kos_open_guard();

create function public.edu_instructor_guard(p_kos uuid) returns void
language plpgsql stable security definer set search_path=public as $$
begin
  perform sdm_guard(p_kos);
  if not edu_ready(p_kos) then raise exception 'Ruang kerja pendidikan belum aktif'; end if;
end $$;

-- Only names are exposed to the existing class and session assignment controls.
create function public.edu_instructor_options(p_kos uuid) returns text[]
language plpgsql stable security definer set search_path=public as $$
begin
  perform bb_kustom(p_kos,'ops');
  if not edu_ready(p_kos) then return '{}'; end if;
  return array(select i.schedule_name from edu_instructors i join staff st on st.id=i.staff_id
    where i.kos_id=p_kos and st.active order by i.schedule_name);
end $$;

create function public.edu_instructor_save(p_kos uuid,p jsonb) returns uuid
language plpgsql security definer set search_path=public as $$
declare sid uuid:=nullif(p->>'staff_id','')::uuid; st staff; alias text; old edu_instructors;
  programs uuid[]; weekdays smallint[]; c bb_records;
begin
  perform edu_instructor_guard(p_kos);
  perform pg_advisory_xact_lock(hashtextextended(p_kos::text,608));
  if sid is null then
    if exists(select from staff s where s.kos_id=p_kos and
      (edu_schedule_key(s.name)=edu_schedule_key(p->>'name') or
       (nullif(regexp_replace(s.phone,'[^0-9]','','g'),'') is not null
        and regexp_replace(s.phone,'[^0-9]','','g')=regexp_replace(p->>'phone','[^0-9]','','g')))) then
      raise exception 'Karyawan dengan nama atau nomor tersebut sudah ada. Pilih dari daftar Karyawan.';
    end if;
    sid:=staff_save(p_kos,null,jsonb_build_object('name',p->>'name','phone',p->>'phone','position',p->>'role','join_date',p->>'join_date'));
  end if;
  select * into st from staff where kos_id=p_kos and id=sid;
  if not found then raise exception 'Karyawan tidak ditemukan'; end if;
  select * into old from edu_instructors where staff_id=sid;
  alias:=coalesce(old.schedule_name,nullif(trim(p->>'schedule_name'),''),st.name);
  if exists(select from edu_instructors where kos_id=p_kos and staff_id<>sid
    and edu_schedule_key(schedule_name)=edu_schedule_key(alias)) then
    raise exception 'Nama di jadwal sudah ditautkan ke pengajar lain.';
  end if;
  programs:=array(select distinct value::uuid from jsonb_array_elements_text(coalesce(p->'program_ids','[]')));
  weekdays:=array(select distinct value::smallint from jsonb_array_elements_text(coalesce(p->'available_days','[]')) order by 1);
  if exists(select from unnest(programs) u(id) where not exists(select from edu_objects(p_kos,'program',u.id))) then
    raise exception 'Program tidak ditemukan';
  end if;
  insert into edu_instructors(staff_id,kos_id,schedule_name,role,specialties,certificate,certificate_until,email,address,birth,gender,available_days,program_ids,monthly,hourly,per_session,commission)
  values(sid,p_kos,alias,p->>'role',coalesce(p->>'specialties',''),coalesce(p->>'certificate',''),nullif(p->>'certificate_until','')::date,
    nullif(p->>'email',''),nullif(p->>'address',''),nullif(p->>'birth','')::date,nullif(p->>'gender',''),weekdays,programs,
    coalesce(nullif(p->>'monthly','')::numeric,0),coalesce(nullif(p->>'hourly','')::numeric,0),
    coalesce(nullif(p->>'per_session','')::numeric,0),coalesce(nullif(p->>'commission','')::numeric,0))
  on conflict(staff_id) do update set role=excluded.role,specialties=excluded.specialties,certificate=excluded.certificate,
    certificate_until=excluded.certificate_until,email=excluded.email,address=excluded.address,birth=excluded.birth,gender=excluded.gender,
    available_days=excluded.available_days,program_ids=excluded.program_ids,monthly=excluded.monthly,hourly=excluded.hourly,
    per_session=excluded.per_session,commission=excluded.commission;
  if nullif(p->>'class_id','') is not null then
    select * into c from edu_objects(p_kos,'kelas',(p->>'class_id')::uuid);
    if not found then raise exception 'Kelas tidak ditemukan'; end if;
    perform bb_kustom(p_kos,'settings');
    perform pg_advisory_xact_lock(hashtextextended(c.id::text,2));
    select * into c from bb_records where id=c.id and kos_id=p_kos for update;
    -- Existing assignments remain editable from the class or session itself.
    if edu_schedule_key(c.data->>'pelatih') not in ('',edu_schedule_key(alias))
      or exists(select from edu_schedule_rows(p_kos) s where s.class_id=c.id) then
      raise exception 'Kelas sudah memiliki pengajar atau sesi. Atur penugasan dari detail kelas atau sesi.';
    end if;
    perform bb_record_save(c.id,p_kos,c.object_id,c.data||jsonb_build_object('pelatih',alias),null);
  end if;
  return sid;
end $$;

create function public.edu_instructor_work(p_kos uuid,p_staff uuid,p_period date)
returns table(sessions bigint,minutes bigint,hadir bigint,recorded bigint)
language sql stable security definer set search_path=public as $$
  select done.sessions,done.minutes,att.hadir,att.recorded
  from (select count(*) sessions,coalesce(sum(s.minutes),0) minutes
    from edu_instructors i cross join lateral edu_schedule_rows(p_kos) s
    where i.kos_id=p_kos and i.staff_id=p_staff and s.status='Selesai'
      and edu_schedule_key(s.trainer)=edu_schedule_key(i.schedule_name)
      and s.start_at >= p_period::timestamp at time zone 'Asia/Jakarta'
      and s.start_at < (p_period+interval '1 month') at time zone 'Asia/Jakarta') done,
  (select count(*) filter(where status='hadir') hadir,count(*) filter(where status in ('hadir','alpa','izin','sakit','cuti')) recorded
    from attendance where kos_id=p_kos and staff_id=p_staff and work_date>=p_period and work_date<p_period+interval '1 month') att;
$$;

create function public.edu_instructor_directory(p_kos uuid,p_period date,p_staff uuid default null) returns jsonb
language plpgsql stable security definer set search_path=public as $$
declare day_now date:=(now() at time zone 'Asia/Jakarta')::date; week_start date:=date_trunc('week',day_now)::date;
  profile edu_instructors;
begin
  perform edu_instructor_guard(p_kos);
  if p_period is null or extract(day from p_period)<>1 then raise exception 'Pilih bulan yang valid'; end if;
  if p_staff is null then
    return (with booked as materialized (
      select edu_schedule_key(trainer) trainer,count(*) amount from edu_schedule_rows(p_kos)
      where start_at >= week_start::timestamp at time zone 'Asia/Jakarta'
        and start_at < (week_start+7)::timestamp at time zone 'Asia/Jakarta'
        and status<>'Dibatalkan' group by 1
    ), classes as materialized (
      select edu_schedule_key(data->>'pelatih') trainer,count(*) amount from edu_objects(p_kos,'kelas') group by 1
    )
    select jsonb_build_object(
      'people',coalesce((select jsonb_agg(to_jsonb(i)||jsonb_build_object('name',s.name,'active',s.active,
        'week_count',coalesce(b.amount,0),'class_count',coalesce(c.amount,0),
        'available',s.active and case when sh.id is not null then sh.start_time is not null else
          extract(isodow from day_now)::smallint=any(i.available_days) end) order by s.name,s.id)
        from edu_instructors i join staff s on s.id=i.staff_id
        left join booked b on b.trainer=edu_schedule_key(i.schedule_name)
        left join classes c on c.trainer=edu_schedule_key(i.schedule_name)
        left join staff_shifts sh on sh.staff_id=s.id and sh.kos_id=p_kos and sh.work_date=day_now
        where i.kos_id=p_kos),'[]'),
      'staff',coalesce((select jsonb_agg(jsonb_build_object('id',st.id,'name',st.name,'position',st.position,'active',st.active) order by st.name)
        from staff st where st.kos_id=p_kos and not exists(select from edu_instructors i where i.staff_id=st.id)),'[]'),
      'programs',coalesce((select jsonb_agg(jsonb_build_object('id',id,'name',title) order by title) from edu_objects(p_kos,'program')),'[]'),
      'classes',coalesce((select jsonb_agg(jsonb_build_object('id',c.id,'name',c.title) order by c.title) from edu_objects(p_kos,'kelas') c
        where edu_schedule_key(c.data->>'pelatih')='' and not exists(select from edu_schedule_rows(p_kos) s where s.class_id=c.id)),'[]')));
  end if;
  select * into profile from edu_instructors where staff_id=p_staff and kos_id=p_kos;
  if not found then raise exception 'Pengajar tidak ditemukan'; end if;
  return (
    with classes as materialized (select id,title name from edu_objects(p_kos,'kelas') where edu_schedule_key(data->>'pelatih')=edu_schedule_key(profile.schedule_name)),
    own_sessions as materialized (select s.* from edu_schedule_rows(p_kos) s
      where edu_schedule_key(s.trainer)=edu_schedule_key(profile.schedule_name)),
    month_sessions as materialized (select * from own_sessions where start_at >= p_period::timestamp at time zone 'Asia/Jakarta'
      and start_at < (p_period+interval '1 month') at time zone 'Asia/Jakarta'),
    people as (select distinct a.* from classes c cross join lateral edu_schedule_people(p_kos,c.id,null) a
      union select distinct a.* from month_sessions s cross join lateral edu_schedule_people(p_kos,s.class_id,s.participants) a where s.status<>'Dibatalkan')
    select jsonb_build_object(
      'person',to_jsonb(profile)||jsonb_build_object('name',st.name,'active',st.active,'phone',st.phone,'join_date',st.join_date),
      'classes',coalesce((select jsonb_agg(to_jsonb(c) order by c.name) from classes c),'[]'),
      'people',coalesce((select jsonb_agg(to_jsonb(a) order by a.name) from people a),'[]'),
      'sessions',coalesce((select jsonb_agg(to_jsonb(s)-'participants' order by s.start_at) from month_sessions s),'[]'),
      'shifts',coalesce((select jsonb_agg(to_jsonb(sh) order by sh.work_date) from staff_shifts sh where sh.staff_id=p_staff and sh.kos_id=p_kos
        and sh.work_date between week_start and week_start+6),'[]'),
      'work',to_jsonb(w),'review',to_jsonb(rev),
      'honor_estimate',round(profile.monthly+profile.hourly*w.minutes/60+profile.per_session*w.sessions+profile.commission*coalesce(rev.commission_basis,0)/100),
      'payroll',(select jsonb_build_object('status',r.status,'paid_date',r.paid_date,'honor',l.education_honor)
        from payroll_runs r left join payroll_lines l on l.run_id=r.id and l.staff_id=p_staff
        where r.kos_id=p_kos and r.period=p_period and r.status<>'batal')
    )
    from staff st cross join edu_instructor_work(p_kos,p_staff,p_period) w
    left join edu_instructor_reviews rev on rev.staff_id=p_staff and rev.period=p_period where st.id=p_staff);
end $$;

create function public.edu_instructor_review(p_kos uuid,p_staff uuid,p_period date,p jsonb) returns void
language plpgsql security definer set search_path=public as $$
begin
  perform edu_instructor_guard(p_kos);
  if p_period is null or extract(day from p_period)<>1 or not exists(select from edu_instructors where kos_id=p_kos and staff_id=p_staff) then
    raise exception 'Pengajar atau periode tidak valid';
  end if;
  insert into edu_instructor_reviews(staff_id,period,rating,note,commission_basis)
  values(p_staff,p_period,nullif(p->>'rating','')::numeric,coalesce(p->>'note',''),coalesce(nullif(p->>'commission_basis','')::numeric,0))
  on conflict(staff_id,period) do update set rating=excluded.rating,note=excluded.note,commission_basis=excluded.commission_basis;
end $$;

create function public.edu_instructor_post_honor(p_kos uuid,p_staff uuid,p_period date,p_expected numeric) returns numeric
language plpgsql security definer set search_path=public as $$
declare r payroll_runs; l payroll_lines; amount numeric;
begin
  perform edu_instructor_guard(p_kos);
  -- Lock the existing draft against payment. NOWAIT avoids inversions with existing draft line editing.
  select * into r from payroll_runs where kos_id=p_kos and period=p_period and status<>'batal' for update;
  if r.id is null or r.status<>'draf' then raise exception 'Buka SDM & Gaji untuk menyiapkan draf periode ini.'; end if;
  select * into l from payroll_lines where run_id=r.id and staff_id=p_staff for update nowait;
  if l.id is null then raise exception 'Pengajar belum masuk draf gaji periode ini.'; end if;
  amount:=(edu_instructor_directory(p_kos,p_period,p_staff)->>'honor_estimate')::numeric;
  if amount is distinct from p_expected then raise exception 'Estimasi honor berubah. Muat ulang sebelum mengirim.'; end if;
  if amount=l.education_honor then return amount; end if;
  -- Keep the bonus independent of existing salary and unrelated bonuses.
  if amount<l.education_honor then
    update payroll_lines set education_honor=amount where id=l.id;
  end if;
  perform payroll_line_set(l.id,jsonb_build_object('bonus',l.bonus-l.education_honor+amount));
  update payroll_lines set education_honor=amount where id=l.id;
  return amount;
exception when lock_not_available then raise exception 'Draf sedang diedit. Coba lagi.';
end $$;

revoke all on function public.edu_instructor_guard(uuid),public.edu_instructor_work(uuid,uuid,date),
  public.edu_instructor_options(uuid),public.edu_instructor_save(uuid,jsonb),public.edu_instructor_directory(uuid,date,uuid),
  public.edu_instructor_review(uuid,uuid,date,jsonb),public.edu_instructor_post_honor(uuid,uuid,date,numeric)
  from public,anon,authenticated;
grant execute on function public.edu_instructor_options(uuid),public.edu_instructor_save(uuid,jsonb),
  public.edu_instructor_directory(uuid,date,uuid),public.edu_instructor_review(uuid,uuid,date,jsonb),
  public.edu_instructor_post_honor(uuid,uuid,date,numeric) to authenticated;
