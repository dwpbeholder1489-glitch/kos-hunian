-- Education reuses Customer Chat conversations, messages, read receipts and Realtime.
alter table public.customer_conversations drop constraint customer_conversations_channel_check,
  drop constraint customer_conversations_reference_type_check;
alter table public.customer_conversations add constraint customer_conversations_channel_check check(channel in ('toko','grosir','jasa','pendidikan')),
  add constraint customer_conversations_reference_type_check check(reference_type in ('so_order','svc_order','edu_participant')),
  add constraint customer_conversations_edu_scope check((channel='pendidikan')=coalesce(reference_type='edu_participant',false));
alter table public.customer_messages drop constraint customer_messages_reference_check;
alter table public.customer_messages add constraint customer_messages_reference_check
  check(reference_type is null or reference_type in ('so_order','svc_order','edu_participant'));

create function public.edu_comm_manager(p_kos uuid) returns boolean
language sql stable security definer set search_path=public as $$
  select auth.uid() is not null and member_in('settings',p_kos) and edu_ready(p_kos)
$$;
create function public.edu_comm_staff(c customer_conversations) returns boolean
language sql stable security definer set search_path=public as $$
  select case when c.channel='pendidikan' then auth.uid() is not null and edu_ready(c.kos_id) and (
    member_in('settings',c.kos_id) or (c.assigned_to is not null and c.assigned_to=auth.uid() and member_in('ops',c.kos_id))
  ) else member_in(cx_area(c),c.kos_id) end
$$;
create function public.edu_comm_assignee(p_kos uuid,p_person uuid) returns uuid
language sql stable security definer set search_path=public as $$
  select st.member_user_id from edu_eval_people(p_kos) p join bb_records c on c.id=p.class_id and c.kos_id=p_kos
    join edu_instructors i on i.kos_id=p_kos and edu_schedule_key(i.schedule_name)=edu_schedule_key(c.data->>'pelatih')
    join staff st on st.id=i.staff_id and st.kos_id=p_kos and st.active
    where p.id=p_person and st.member_user_id is not null and notif_member_ok(p_kos,st.member_user_id,'ops')
    order by st.id limit 1
$$;

create function public.edu_comm_room(p_kos uuid,p_person uuid) returns customer_conversations
language plpgsql security definer set search_path=public as $$
declare c customer_conversations; name text;
begin
  if not edu_ready(p_kos) then raise exception 'Ruang kerja pendidikan belum aktif';end if;
  select left(p.name,80) into name from edu_eval_people(p_kos) p where id=p_person;
  if not found then raise exception 'Peserta tidak tersedia';end if;
  select * into c from customer_conversations where kos_id=p_kos and reference_type='edu_participant' and reference_id=p_person and kind='transaksi';
  if found then return c;end if;
  insert into customer_conversations(kos_id,kind,channel,reference_type,reference_id,customer_name,assigned_to)
  values(p_kos,'transaksi','pendidikan','edu_participant',p_person,name,edu_comm_assignee(p_kos,p_person))
  on conflict(kos_id,reference_type,reference_id) where kind='transaksi' do nothing
  returning * into c;
  if c.id is null then
    select * into c from customer_conversations where kos_id=p_kos and reference_type='edu_participant' and reference_id=p_person and kind='transaksi';
  end if;
  return c;
end $$;

create function public.edu_comm_open(p_kos uuid,p_person uuid) returns uuid
language plpgsql security definer set search_path=public as $$
declare c customer_conversations;
begin
  if not edu_comm_manager(p_kos) and (not member_in('ops',p_kos) or edu_comm_assignee(p_kos,p_person) is distinct from auth.uid() or auth.uid() is null) then
    raise exception 'Peserta tidak tersedia';end if;
  c:=edu_comm_room(p_kos,p_person);
  if not edu_comm_staff(c) then raise exception 'Percakapan tidak ditemukan';end if;
  return c.id;
end $$;

create or replace function public.cx_area(c customer_conversations) returns text language sql immutable as $$
  select case c.channel when 'pendidikan' then 'ops' when 'jasa' then 'sell,ops' else 'sell' end;
$$;
create or replace function public.cx_can_watch(p_conv uuid) returns boolean
language sql stable security definer set search_path=public as $$
  select exists (select from customer_conversations c where c.id=p_conv and edu_comm_staff(c));
$$;

do $$
declare src text; old text:='not member_in(cx_area(c), c.kos_id)';
begin
  src:=pg_get_functiondef('public.cx_thread(uuid,text,jsonb)'::regprocedure);
  if position(old in src)=0 or position('  if p_op = ''list'' then' in src)=0 then raise exception 'Chat thread access changed';end if;
  src:=replace(src,old,'not edu_comm_staff(c)');
  src:=replace(src,'  if p_op = ''list'' then',$patch$  if c.channel='pendidikan' then
    if p_op='assign' and not edu_comm_manager(c.kos_id) then raise exception 'Hanya pengelola yang dapat mengubah penugasan';end if;
    if p_op='send' and v_kind not in ('teks','catatan') then raise exception 'Lampiran pendidikan dikirim melalui unggahan chat';end if;
    if p_op='list' then
      return jsonb_build_object(
        'conversation',jsonb_build_object('id',c.id,'kind',c.kind,'channel',c.channel,'status',c.status,'priority',c.priority,
          'assigned_to',c.assigned_to,'ref_id',c.reference_id,'customer',coalesce((select name from edu_eval_people(c.kos_id) where id=c.reference_id),c.customer_name),
          'created_at',c.created_at),
        'education',jsonb_build_object(
          'program',(select pr.title from edu_eval_people(c.kos_id) p join bb_records pr on pr.id=p.programs[1] and pr.kos_id=c.kos_id where p.id=c.reference_id),
          'class',(select pr.title from edu_eval_people(c.kos_id) p join bb_records pr on pr.id=p.class_id and pr.kos_id=c.kos_id where p.id=c.reference_id),
          'object_key',(select object_key from edu_eval_people(c.kos_id) where id=c.reference_id),
          'can_assign',edu_comm_manager(c.kos_id)),
        'business',cx_business_info(c.kos_id),'replies',coalesce(k.profile#>'{chat,balasan}','[]'),'enabled',cx_chat_on(c.kos_id),
        'members',case when edu_comm_manager(c.kos_id) then (select coalesce(jsonb_agg(jsonb_build_object('id',km.user_id,'name',prj_user_label(km.user_id))), '[]')
          from kos_members km where km.kos_id=c.kos_id and km.active and notif_member_ok(c.kos_id,km.user_id,'ops')) else '[]' end,
        'messages',cx_messages(c.id,true,v_before));
    end if;
  end if;
  if p_op = 'list' then$patch$);
  -- Keep generic assignment notifications from exposing a student's name.
  src:=replace(src,'''Ditugaskan: '' || coalesce(nullif(c.customer_name, ''''), ''Pelanggan'') || coalesce('' · '' || cx_ref_number(c), '''')',
    'case when c.channel=''pendidikan'' then ''Percakapan pendidikan ditugaskan kepada Anda'' else ''Ditugaskan: '' || coalesce(nullif(c.customer_name, ''''), ''Pelanggan'') || coalesce('' · '' || cx_ref_number(c), '''') end');
  execute src;

  src:=pg_get_functiondef('public.cx_file_staff(uuid)'::regprocedure);
  if position(old in src)=0 then raise exception 'Chat file access changed';end if;
  execute replace(src,old,'not edu_comm_staff(c)');

  src:=pg_get_functiondef('public.cx_inbox(uuid,text,text)'::regprocedure);
  if position('v.kos_id = p_kos and v.last_at is not null' in src)=0 then raise exception 'Chat inbox access changed';end if;
  execute replace(src,'v.kos_id = p_kos and v.last_at is not null','v.kos_id = p_kos and v.channel<>''pendidikan'' and v.last_at is not null');

  src:=pg_get_functiondef('public.cx_unread_count(uuid)'::regprocedure);
  if position('m.kos_id = p_kos' in src)=0 then raise exception 'Chat unread access changed';end if;
  execute replace(src,'m.kos_id = p_kos','m.kos_id = p_kos and exists(select from customer_conversations c where c.id=m.conversation_id and edu_comm_staff(c))');

  src:=pg_get_functiondef('public.cx_post(public.customer_conversations,text,uuid,text,text,jsonb,jsonb)'::regprocedure);
  if position('  if p_side = ''customer'' then' in src)=0 then raise exception 'Chat notification changed';end if;
  execute replace(src,'  if p_side = ''customer'' then',$patch$  if p_side='customer' and c.channel='pendidikan' then
    perform notif_emit_safe(c.kos_id,case when c.assigned_to is null then 'EducationChatMessage' else 'EducationChatAssigned' end,
      m.id::text,'settings','Ada pesan baru di Komunikasi.',null,
      case when c.assigned_to is null then '{}'::jsonb else jsonb_build_object('user_id',c.assigned_to) end,null,'conversation',c.id);
  elsif p_side = 'customer' then$patch$);
end $$;

insert into public.notif_event_types(code,category,priority,audience,area,title,push_default,link,module) values
 ('EducationChatMessage','pelanggan','normal','area','settings','Pesan pendidikan baru',true,'/chat?c={id}','Komunikasi'),
 ('EducationChatAssigned','pelanggan','normal','self',null,'Pesan pendidikan untuk Anda',true,'/chat?c={id}','Komunikasi'),
 ('EducationAnnouncement','sistem','normal','area','ops','Pengumuman pendidikan',false,'/chat?a={id}','Komunikasi'),
 ('EducationAnnouncementTarget','sistem','normal','self',null,'Pengumuman pendidikan',false,'/chat?a={id}','Komunikasi')
on conflict(code) do nothing;

create function public.edu_comm_staff_file(p_user uuid,p_kos uuid,p_conv uuid,p_id uuid,p_file jsonb)
returns jsonb language plpgsql security definer set search_path=public as $$
declare c customer_conversations;
begin
  select * into c from customer_conversations where id=p_conv and kos_id=p_kos and channel='pendidikan';
  if not found or not edu_ready(p_kos) or not (
    notif_member_ok(p_kos,p_user,'settings') or (c.assigned_to is not null and c.assigned_to=p_user and notif_member_ok(p_kos,p_user,'ops'))
  ) then raise exception 'Percakapan tidak ditemukan';end if;
  if not cx_chat_on(p_kos) or not coalesce(p_file->>'path','')~('^'||p_kos||'/[a-f0-9]{64}$') then raise exception 'Lampiran tidak tersedia';end if;
  return cx_post(c,'business',p_id,case when p_file->>'mime'='application/pdf' then 'dokumen' else 'gambar' end,'',null,p_file);
end $$;

create function public.edu_comm_portal(p_token uuid,p_op text default 'list',p jsonb default '{}')
returns jsonb language plpgsql security definer set search_path=public as $$
declare pass edu_attendance_passes:=edu_material_pass(p_token); c customer_conversations; message_id uuid:=nullif(p->>'id','')::uuid;
  m customer_messages; f jsonb:=p->'file'; before_id uuid:=nullif(p->>'before','')::uuid;
begin
  if not exists(select from edu_eval_people(pass.kos_id) where edu_eval_people.id=pass.participant_id) then raise exception 'Peserta tidak tersedia';end if;
  if p_op in ('send','read') and not exists(select from edu_attendance_passes pa where pa.participant_id=pass.participant_id
    and pa.token_hash=pass.token_hash and pa.expires_at>now() for share) then raise exception 'Tautan peserta tidak berlaku';end if;
  select * into c from customer_conversations where kos_id=pass.kos_id and reference_type='edu_participant' and reference_id=pass.participant_id;
  if p_op='list' then
    return jsonb_build_object('messages',case when c.id is null then '[]'::jsonb else cx_messages(c.id,false,before_id) end,
      'enabled',cx_chat_on(pass.kos_id),'unread',(select count(*) from customer_messages where conversation_id=c.id and sender='business' and kind<>'catatan' and read_at is null));
  elsif p_op='read' then
    select * into m from customer_messages where customer_messages.id=message_id and conversation_id=c.id and sender='business' and kind<>'catatan';
    if found then update customer_messages set read_at=now() where conversation_id=c.id and sender='business' and kind<>'catatan'
      and read_at is null and created_at<=m.created_at;end if;
    return jsonb_build_object('ok',true);
  elsif p_op='send' then
    if not cx_chat_on(pass.kos_id) then raise exception 'Chat portal dimatikan';end if;
    if f is not null then raise exception 'Unggah lampiran melalui chat';end if;
    if c.id is null then c:=edu_comm_room(pass.kos_id,pass.participant_id);end if;
    return cx_post(c,'customer',message_id,'teks',p->>'body',null,null);
  end if;
  raise exception 'Operasi chat tidak dikenal';
end $$;

-- Storage signing and uploads stay behind the service role. The same portal pass is checked on every request.
create function public.edu_comm_portal_file(p_token uuid,p_op text,p_id uuid default null,p_file jsonb default null)
returns jsonb language plpgsql security definer set search_path=public as $$
declare pass edu_attendance_passes:=edu_material_pass(p_token); c customer_conversations; m customer_messages;
begin
  if not exists(select from edu_eval_people(pass.kos_id) where id=pass.participant_id) then raise exception 'Peserta tidak tersedia';end if;
  if p_op='check' and cx_chat_on(pass.kos_id) then return jsonb_build_object('kos',pass.kos_id);end if;
  if p_op='send' then
    if not exists(select from edu_attendance_passes pa where pa.participant_id=pass.participant_id and pa.token_hash=pass.token_hash
      and pa.expires_at>now() for share) then raise exception 'Tautan peserta tidak berlaku';end if;
    if not cx_chat_on(pass.kos_id) or not coalesce(p_file->>'path','')~('^'||pass.kos_id||'/[a-f0-9]{64}$') then raise exception 'Lampiran tidak tersedia';end if;
    c:=edu_comm_room(pass.kos_id,pass.participant_id);
    return cx_post(c,'customer',p_id,case when p_file->>'mime'='application/pdf' then 'dokumen' else 'gambar' end,'',null,p_file);
  elsif p_op='file' then
    select x.* into m from customer_messages x join customer_conversations y on y.id=x.conversation_id and y.kos_id=pass.kos_id
    where x.id=p_id and y.channel='pendidikan' and y.reference_id=pass.participant_id and x.kind<>'catatan' and x.file_path is not null;
    if found then return jsonb_build_object('path',m.file_path,'name',m.file_name,'mime',m.file_mime);end if;
  end if;
  raise exception 'Lampiran tidak tersedia';
end $$;

create table public.edu_comm_announcements (
  id uuid primary key default gen_random_uuid(),
  kos_id uuid not null references public.kos(id) on delete cascade,
  title text not null check(length(title) between 1 and 120),
  body text not null check(length(body) between 1 and 1750),
  category text not null check(category in ('Umum','Perubahan Jadwal','Ujian','Pembayaran','Kelulusan','Internal')),
  program_id uuid references public.bb_records(id) on delete restrict,
  class_id uuid references public.bb_records(id) on delete restrict,
  person_id uuid references public.bb_records(id) on delete restrict,
  portal boolean not null default true,
  team boolean not null default false,
  announce_at timestamptz,
  team_sent_at timestamptz,
  team_delivered int not null default 0,
  created_by uuid not null,
  created_at timestamptz not null default now()
);
create table public.edu_comm_delivery (
  id uuid primary key default gen_random_uuid(),
  announcement_id uuid not null references public.edu_comm_announcements(id) on delete cascade,
  participant_id uuid not null references public.bb_records(id) on delete cascade,
  sent_at timestamptz,
  status text not null default 'antre' check(status in ('antre','terkirim','dilewati','gagal')),
  unique(announcement_id,participant_id)
);
create index edu_comm_announcement_due on public.edu_comm_announcements(announce_at) where announce_at is not null;
create index edu_comm_delivery_queue on public.edu_comm_delivery(announcement_id) where status='antre';
alter table public.edu_comm_announcements enable row level security;
alter table public.edu_comm_delivery enable row level security;
revoke all on public.edu_comm_announcements,public.edu_comm_delivery from public,anon,authenticated;

create function public.edu_comm_list(p_kos uuid) returns jsonb
language plpgsql stable security definer set search_path=public as $$
begin
  if not edu_ready(p_kos) or not (member_in('settings',p_kos) or member_in('ops',p_kos)) then raise exception 'Tidak punya akses Komunikasi';end if;
  return jsonb_build_object(
    'manager',edu_comm_manager(p_kos),'enabled',cx_chat_on(p_kos),
    'people',coalesce((select jsonb_agg(to_jsonb(p)-'object_key' order by p.name) from edu_eval_people(p_kos) p
      where edu_comm_manager(p_kos) or edu_comm_assignee(p_kos,p.id)=auth.uid()),'[]'),
    'programs',coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'name',p.title) order by p.title) from edu_objects(p_kos,'program') p),'[]'),
    'classes',coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'name',p.title,'program_id',p.data->>'program') order by p.title) from edu_objects(p_kos,'kelas') p),'[]'),
    'rooms',coalesce((select jsonb_agg(to_jsonb(r) order by r.last_at desc nulls last) from (
      select c.id,c.reference_id participant_id,coalesce(p.name,c.customer_name) name,p.class_id,p.programs,c.assigned_to,c.last_at,c.last_sender,c.status,
        (select count(*) from customer_messages x where x.conversation_id=c.id and x.sender='customer' and x.read_at is null) unread,
        (select case x.kind when 'dokumen' then 'Dokumen' when 'gambar' then 'Foto' else left(x.body,120) end
          from customer_messages x where x.conversation_id=c.id and x.kind<>'catatan' order by x.created_at desc,x.id desc limit 1) preview
      from customer_conversations c left join edu_eval_people(p_kos) p on p.id=c.reference_id
      where c.kos_id=p_kos and c.channel='pendidikan' and edu_comm_staff(c) order by c.last_at desc nulls last limit 200) r),'[]'),
    'announcements',coalesce((select jsonb_agg(jsonb_build_object('id',a.id,'title',a.title,'category',a.category,'body',a.body,'announce_at',a.announce_at,
      'program_id',a.program_id,'class_id',a.class_id,'person',a.person_id,'portal',a.portal,'team',a.team,'team_delivered',a.team_delivered,'team_sent_at',a.team_sent_at,
      'delivery',case when edu_comm_manager(p_kos) then (select jsonb_build_object('sent',count(*) filter(where d.status='terkirim'),
        'read',count(*) filter(where m.read_at is not null),'queued',count(*) filter(where d.status='antre'),
        'skipped',count(*) filter(where d.status in ('dilewati','gagal'))) from edu_comm_delivery d left join customer_messages m on m.id=d.id
        where d.announcement_id=a.id) end)
      order by a.created_at desc) from (select * from edu_comm_announcements where kos_id=p_kos and (
        edu_comm_manager(p_kos) or (team and team_sent_at is not null and (
          (program_id is null and class_id is null and person_id is null) or exists(
            select from notif_items n where n.kos_id=p_kos and n.user_id=auth.uid() and n.source_id=edu_comm_announcements.id
              and n.event_type='EducationAnnouncementTarget')))) order by created_at desc limit 100) a),'[]'));
end $$;

create function public.edu_comm_save(p_kos uuid,p_id uuid,p jsonb) returns uuid
language plpgsql security definer set search_path=public as $$
declare a edu_comm_announcements; id uuid:=coalesce(p_id,gen_random_uuid()); program uuid:=nullif(p->>'program_id','')::uuid;
  class uuid:=nullif(p->>'class_id','')::uuid; selected uuid:=nullif(p->>'person','')::uuid;
  at timestamptz:=nullif(p->>'announce_at','')::timestamptz; portal boolean:=coalesce((p->>'portal')::boolean,false);
  team boolean:=coalesce((p->>'team')::boolean,false); ids uuid[];
begin
  if not edu_comm_manager(p_kos) then raise exception 'Hanya pengelola dapat membuat pengumuman';end if;
  if not portal and not team then raise exception 'Pilih saluran pengiriman';end if;
  if p->>'category'='Internal' and portal then raise exception 'Pengumuman internal hanya untuk tim';end if;
  if program is not null and not exists(select from edu_objects(p_kos,'program',program)) then raise exception 'Program tidak tersedia';end if;
  if class is not null and not exists(select from edu_objects(p_kos,'kelas',class) where program is null or data->>'program'=program::text) then raise exception 'Kelas tidak tersedia';end if;
  if p_id is not null then
    select * into a from edu_comm_announcements where kos_id=p_kos and edu_comm_announcements.id=p_id for update;
    if not found or a.announce_at is not null then raise exception 'Hanya draf yang dapat diubah';end if;
  end if;
  if at is not null and (portal or program is not null or class is not null or selected is not null) then
    ids:=array(select q.id from edu_eval_people(p_kos) q where (selected is null or q.id=selected)
      and (class is null or q.class_id=class) and (program is null or program=any(q.programs)) order by q.id limit 1001);
    if cardinality(ids) not between 1 and 1000 then raise exception 'Pilih lingkup dengan 1–1.000 peserta';end if;
  end if;
  insert into edu_comm_announcements(id,kos_id,title,body,category,program_id,class_id,person_id,portal,team,announce_at,created_by)
  values(id,p_kos,trim(p->>'title'),trim(p->>'body'),p->>'category',program,class,selected,portal,team,at,auth.uid())
  on conflict on constraint edu_comm_announcements_pkey do update set title=excluded.title,body=excluded.body,category=excluded.category,
    program_id=excluded.program_id,class_id=excluded.class_id,person_id=excluded.person_id,portal=excluded.portal,team=excluded.team,announce_at=excluded.announce_at;
  if ids is not null and portal then insert into edu_comm_delivery(announcement_id,participant_id) select id,x from unnest(ids) x;end if;
  return id;
end $$;

create function public.edu_comm_dispatch() returns integer
language plpgsql security definer set search_path=public as $$
declare item record; a edu_comm_announcements; c customer_conversations; posted jsonb; processed int:=0; delivered int; recipient uuid;
begin
  if not pg_try_advisory_xact_lock(hashtext('edu-communication-dispatch')) then return 0;end if;
  for a in select * from edu_comm_announcements where team and team_sent_at is null and announce_at<=now() and edu_ready(kos_id)
    order by announce_at,id limit 20 for update skip locked loop
    if a.program_id is null and a.class_id is null and a.person_id is null then
      delivered:=notif_emit(a.kos_id,'EducationAnnouncement',a.id::text,'ops','Buka Komunikasi untuk membaca pengumuman tim.',null,'{}',a.created_by,'edu_announcement',a.id);
    else
      delivered:=0;
      for recipient in select distinct coalesce(c.assigned_to,edu_comm_assignee(a.kos_id,p.id))
        from edu_eval_people(a.kos_id) p left join customer_conversations c on c.kos_id=a.kos_id and c.channel='pendidikan' and c.reference_id=p.id
        where (a.person_id is null or p.id=a.person_id) and (a.program_id is null or a.program_id=any(p.programs)) and (a.class_id is null or a.class_id=p.class_id)
      loop
        if recipient is not null and notif_member_ok(a.kos_id,recipient,'ops') then
          delivered:=delivered+notif_emit(a.kos_id,'EducationAnnouncementTarget',a.id::text,'ops','Buka Komunikasi untuk membaca pengumuman tim.',
            null,jsonb_build_object('user_id',recipient),a.created_by,'edu_announcement',a.id);
        end if;
      end loop;
    end if;
    update edu_comm_announcements set team_sent_at=now(),team_delivered=delivered where id=a.id;
    processed:=processed+1;
  end loop;
  for item in select d.id delivery_id,d.participant_id,e.* from edu_comm_delivery d join edu_comm_announcements e on e.id=d.announcement_id
    where d.status='antre' and e.announce_at<=now() and edu_ready(e.kos_id) and cx_chat_on(e.kos_id)
    order by e.announce_at,d.id limit 150 for update of d skip locked loop
    begin
      if not exists(select from edu_eval_people(item.kos_id) q where q.id=item.participant_id
        and (item.class_id is null or item.class_id=q.class_id) and (item.program_id is null or item.program_id=any(q.programs)))
      then update edu_comm_delivery set status='dilewati' where id=item.delivery_id;
      else
        c:=edu_comm_room(item.kos_id,item.participant_id);
        posted:=cx_post(c,'business',item.delivery_id,'teks',item.title||E'\n\n'||item.body,null,null);
        if coalesce((posted->>'ok')::boolean,false) then
          update edu_comm_delivery set status='terkirim',sent_at=now() where id=item.delivery_id;
        elsif posted->>'error' not like 'Tunggu sebentar%' then update edu_comm_delivery set status='gagal' where id=item.delivery_id;end if;
      end if;
      processed:=processed+1;
    exception when others then
      update edu_comm_delivery set status='gagal' where id=item.delivery_id;
      raise warning 'Education announcement delivery failed: %',sqlstate;
    end;
  end loop;
  return processed;
end $$;

do $$
declare src text:=pg_get_functiondef('public.automation_tick()'::regprocedure);
  marker text:='  return jsonb_build_object(''ok'', n_ok';
begin
  if position(marker in src)=0 then raise exception 'Automation engine entry changed';end if;
  execute replace(src,marker,'  perform edu_comm_dispatch();'||chr(10)||marker);
  if to_regprocedure('cron.schedule(text,text,text)') is not null then
    perform cron.schedule('prasara-education-communication','* * * * *','select public.edu_comm_dispatch()');
  end if;
end $$;

create function public.edu_comm_portal_announcements(p_token uuid) returns jsonb
language plpgsql stable security definer set search_path=public as $$
declare pass edu_attendance_passes:=edu_material_pass(p_token);
begin
  return coalesce((select jsonb_agg(jsonb_build_object('id',a.id,'title',a.title,'category',a.category,'body',a.body,'at',d.sent_at,
    'files',exists(select from attachments f where f.kos_id=a.kos_id and f.entity='edu_announcement' and f.entity_id=a.id
      and f.uploaded_at is not null and f.deleted_at is null))
    order by d.sent_at desc) from edu_comm_delivery d join edu_comm_announcements a on a.id=d.announcement_id and a.kos_id=pass.kos_id
    where d.participant_id=pass.participant_id and d.status='terkirim'
      and exists(select from edu_eval_people(pass.kos_id) p where p.id=pass.participant_id)), '[]');
end $$;

create function public.edu_comm_announcement_files(p_token uuid,p_id uuid) returns table(name text,mime text,path text)
language plpgsql stable security definer set search_path=public as $$
declare pass edu_attendance_passes:=edu_material_pass(p_token);
begin
  if not exists(select from edu_comm_delivery d join edu_comm_announcements a on a.id=d.announcement_id and a.kos_id=pass.kos_id
    where a.id=p_id and d.participant_id=pass.participant_id and d.status='terkirim')
    or not exists(select from edu_eval_people(pass.kos_id) where id=pass.participant_id) then raise exception 'Lampiran tidak tersedia';end if;
  return query select f.name,f.mime,f.path from attachments f where f.kos_id=pass.kos_id and f.entity='edu_announcement' and f.entity_id=p_id
    and f.uploaded_at is not null and f.deleted_at is null;
end $$;

alter table public.attachments drop constraint attachments_entity_check;
alter table public.attachments add constraint attachments_entity_check check(entity in (
  'bb_record','svc_order','maint_ticket','occupant','expense','project','room_item','room_inspection','contract','edu_admission','edu_instructor','edu_lesson','edu_bill_payment','edu_announcement'));
do $$
declare src text:=pg_get_functiondef('public.att_target(text,uuid)'::regprocedure);
  marker text:='  if p_entity = ''edu_bill_payment'' then';
begin
  if position(marker in src)=0 then raise exception 'Attachment access changed';end if;
  execute replace(src,marker,$patch$  if p_entity='edu_announcement' then
    select a.kos_id,case when a.team and a.team_sent_at is not null then 'settings,ops' else 'settings' end,'settings'
      into kos_id,read_area,write_area from edu_comm_announcements a where a.id=p_id and edu_ready(a.kos_id) and (
        edu_comm_manager(a.kos_id) or (a.team and a.team_sent_at is not null and (
          (a.program_id is null and a.class_id is null and a.person_id is null) or exists(
            select from notif_items n where n.kos_id=a.kos_id and n.source_id=a.id and n.user_id=auth.uid() and n.event_type='EducationAnnouncementTarget'))));
    if kos_id is null then raise exception 'Pengumuman tidak tersedia';end if;
  elsif p_entity = 'edu_bill_payment' then$patch$);
end $$;

revoke all on function public.edu_comm_manager(uuid),public.edu_comm_staff(customer_conversations),public.edu_comm_assignee(uuid,uuid),public.edu_comm_room(uuid,uuid),
  public.edu_comm_open(uuid,uuid),public.edu_comm_staff_file(uuid,uuid,uuid,uuid,jsonb),public.edu_comm_portal(uuid,text,jsonb),
  public.edu_comm_portal_file(uuid,text,uuid,jsonb),public.edu_comm_list(uuid),public.edu_comm_save(uuid,uuid,jsonb),public.edu_comm_dispatch(),
  public.edu_comm_portal_announcements(uuid),public.edu_comm_announcement_files(uuid,uuid) from public,anon,authenticated;
grant execute on function public.edu_comm_list(uuid),public.edu_comm_open(uuid,uuid),public.edu_comm_save(uuid,uuid,jsonb) to authenticated;
grant execute on function public.edu_comm_portal(uuid,text,jsonb),public.edu_comm_portal_announcements(uuid) to anon,authenticated;
grant execute on function public.edu_comm_staff_file(uuid,uuid,uuid,uuid,jsonb),public.edu_comm_portal_file(uuid,text,uuid,jsonb),
  public.edu_comm_announcement_files(uuid,uuid) to service_role;
