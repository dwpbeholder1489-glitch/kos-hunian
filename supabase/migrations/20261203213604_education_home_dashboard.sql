-- Existing and new education workspaces can mark a task as reviewed in the regular form.
insert into public.bb_fields(kos_id,object_id,key,label,type,in_list,filterable,sort)
select o.kos_id,o.id,'diperiksa','Sudah diperiksa','boolean',false,true,99
from public.bb_objects o join public.kos k on k.id=o.kos_id join public.bb_workspace w on w.kos_id=k.id
where o.key='materi_tugas' and o.active and k.business_type='kustom' and k.closed_at is null
  and (k.category_code='pendidikan' or ((k.category_code is null or k.category_code='lainnya')
    and (k.template_code='bb_pendidikan' or w.template='bb_pendidikan')))
on conflict (object_id,key) do nothing;

update public.biz_templates t
set spec=jsonb_set(t.spec,'{builder_spec,objects}',(
  select jsonb_agg(case when item->>'key'='materi_tugas'
    and not exists(select from jsonb_array_elements(item->'fields') as f(value) where value->>0='diperiksa')
    then jsonb_set(item,'{fields}',(item->'fields')||'[["diperiksa","Sudah diperiksa","boolean",false,null,null,false,true]]'::jsonb)
    else item end order by seq)
  from jsonb_array_elements(t.spec->'builder_spec'->'objects') with ordinality as o(item,seq)
))
where t.code='bb_pendidikan';

-- Education preferences are independent of the generic Business Builder dashboard.
do $$ declare
  source text := pg_get_functiondef('public.exp_clean(text,jsonb)'::regprocedure);
  old text := 'if d not in (''kos'', ''toko'', ''jasa'', ''kerja'')';
begin
  if position(old in source)=0 then raise exception 'Dashboard preference configuration changed';end if;
  execute replace(source,old,'if d not in (''kos'', ''toko'', ''jasa'', ''kerja'', ''pendidikan'')');
end $$;

create function public.edu_dashboard(p_kos uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  local_now timestamp := now() at time zone 'Asia/Jakarta';
  local_day date := local_now::date;
  current_month date := date_trunc('month',local_now)::date;
  first_month date := (date_trunc('month',local_now)-interval '5 months')::date;
  has_finance boolean;
begin
  perform bb_kustom(p_kos,'ops');
  if not edu_ready(p_kos) then raise exception 'Ruang kerja pendidikan belum aktif';end if;
  has_finance := member_in('finance',p_kos);
  return (
    with months as (
      select value::date as period_start from generate_series(first_month::timestamp,current_month::timestamp,interval '1 month') value
    ), students as materialized (
      select r.id,r.created_at,r.archived_at,r.data->>'kelas_id' class_id,
        coalesce(r.data->>'status_peserta',s.label,'Aktif') status
      from bb_records r join bb_objects o on o.id=r.object_id and o.active
      left join bb_statuses s on s.id=r.status_id
      where r.kos_id=p_kos and o.key in ('siswa','peserta')
    ), current_students as materialized (
      select id,class_id from students where archived_at is null and status='Aktif'
    ), class_sizes as (
      select class_id,count(*) occupied from current_students where class_id is not null group by class_id
    ), classes as (
      select c.id,c.title,c.data->>'pelatih' trainer,coalesce(p.status,'Aktif') status,coalesce(z.occupied,0) occupied
      from edu_objects(p_kos,'kelas') c left join edu_class_profiles p on p.class_id=c.id
      left join class_sizes z on z.class_id=c.id::text
    ), sessions as materialized (
      select r.id,r.title,r.data->>'kelas_id' class_id,r.data->>'lokasi' location,
        (r.data->>'mulai')::timestamptz at time zone 'Asia/Jakarta' start_local
      from edu_objects(p_kos,'sesi') r where r.data->>'mulai' is not null
    ), today_sessions as materialized (
      select s.id,s.title,s.class_id,s.location,s.start_local,c.title class_name,c.trainer,c.occupied
      from sessions s left join classes c on c.id::text=s.class_id
      where s.start_local>=local_day and s.start_local<local_day+1
    ), attendance as materialized (
      select distinct on (a.data->>'sesi',a.data->>'peserta') s.id session_id,a.data->>'peserta' participant_id,
        a.data->>'kehadiran' status,date_trunc('month',s.start_local)::date as period_start
      from edu_objects(p_kos,'absensi') a join sessions s on s.id::text=a.data->>'sesi'
      where s.start_local>=first_month and s.start_local<=local_now and a.data->>'peserta' is not null
      order by a.data->>'sesi',a.data->>'peserta',a.updated_at desc,a.id
    ), attendance_by_month as (
      select period_start,count(*) checked,count(*) filter(where status='Hadir') present
      from attendance group by period_start
    ), needing_attendance as (
      select s.id,s.class_id,count(*) total
      from today_sessions s join current_students p on p.class_id=s.class_id
      left join attendance a on a.session_id=s.id and a.participant_id=p.id::text
      where s.start_local<=local_now and (a.session_id is null or a.status='Alpa')
      group by s.id,s.class_id
    ), bills as materialized (
      select b.id,b.title,b.money_at,b.data->>'jatuh_tempo' due,bb_money(b) recognized,
        case when jsonb_typeof(b.data->'jumlah')='number' then (b.data->>'jumlah')::numeric else 0 end amount,
        coalesce(st.is_final,false) final
      from edu_objects(p_kos,'tagihan') b left join bb_statuses st on st.id=b.status_id
      where has_finance
    ), open_bills as materialized (
      select id,title,due,amount from bills where money_at is null and not final
    ), dues as (
      select id,title,due,amount from open_bills where due ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' and due<=to_char(local_day+7,'YYYY-MM-DD')
      order by due,id limit 3
    ), revenue_by_month as (
      select date_trunc('month',b.money_at at time zone 'Asia/Jakarta')::date as period_start,sum(b.recognized) revenue
      from bills b where b.money_at >= first_month::timestamp at time zone 'Asia/Jakarta' and b.money_at<=now() group by 1
    ), pending_tasks as (
      select t.id,t.title,t.data->>'tenggat' due from edu_objects(p_kos,'materi_tugas') t
      where t.data->>'jenis'='Tugas' and t.data->'diperiksa' is distinct from 'true'::jsonb
    )
    select jsonb_build_object(
      'date',local_day,'finance',has_finance,
      'metrics',jsonb_build_object(
        'students',(select count(*) from current_students),
        'classes',(select count(*) from classes where status='Aktif'),
        'revenue',case when has_finance then coalesce((select revenue from revenue_by_month where period_start=current_month),0) end,
        'bill_count',case when has_finance then (select count(*) from open_bills) end,
        'bill_total',case when has_finance then coalesce((select sum(amount) from open_bills),0) end),
      'today_count',(select count(*) from today_sessions),
      'agenda',coalesce((select jsonb_agg(jsonb_build_object('id',s.id,'title',s.title,'class_id',s.class_id,'class_name',s.class_name,
        'trainer',s.trainer,'students',s.occupied,'time',to_char(s.start_local,'HH24:MI')) order by s.start_local,s.id)
        from (select * from today_sessions order by start_local,id limit 6) s),'[]'),
      'attention',jsonb_build_object(
        'due_count',case when has_finance then (select count(*) from open_bills where due ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' and due<=to_char(local_day+7,'YYYY-MM-DD')) end,
        'dues',coalesce((select jsonb_agg(to_jsonb(d) order by d.due,d.id) from dues d),'[]'),
        'attendance_total',(select coalesce(sum(total),0) from needing_attendance),
        'attendance_target',(select jsonb_build_object('id',id,'class_id',class_id) from needing_attendance order by total desc,id limit 1),
        'task_total',(select count(*) from pending_tasks),
        'task_id',(select id from pending_tasks order by due nulls last,id limit 1)),
      'trend',coalesce((select jsonb_agg(jsonb_build_object('month',m.period_start,
        'students',(select count(*) from students s where s.created_at<=now() and s.created_at<(m.period_start+interval '1 month') at time zone 'Asia/Jakarta'
          and (s.archived_at is null or s.archived_at>now() or s.archived_at>=(m.period_start+interval '1 month') at time zone 'Asia/Jakarta')),
        'attendance',case when a.checked>0 then round(100.0*a.present/a.checked) end,'attendance_sample',coalesce(a.checked,0),
        'revenue',case when has_finance then coalesce(r.revenue,0) end) order by m.period_start)
        from months m left join attendance_by_month a on a.period_start=m.period_start left join revenue_by_month r on r.period_start=m.period_start),'[]'))
  );
end $$;
revoke execute on function public.edu_dashboard(uuid) from public,anon,authenticated;
grant execute on function public.edu_dashboard(uuid) to authenticated;
