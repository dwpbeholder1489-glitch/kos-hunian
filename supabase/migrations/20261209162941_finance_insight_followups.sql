-- Explicitly accepted insight tasks. Separate from detector-only followup_states so a
-- disappearing detector cannot silently close a delegated action.
create table prasara_private.finance_insight_followups (
 id uuid primary key default gen_random_uuid(),
 kos_id uuid not null references public.kos(id) on delete cascade,
 branch_id uuid references public.branches(id) on delete restrict,
 metric text not null, unit text not null check(unit in ('IDR','percent')),
 title text not null check(length(title) between 3 and 120),
 goal text not null check(length(goal) between 3 and 500),
 pic_user uuid not null references auth.users(id) on delete restrict,
 due_date date not null,
 status text not null default 'baru' check(status in ('baru','proses','selesai','dibatalkan')),
 baseline_from date not null, baseline_to date not null, baseline_value numeric not null,
 post_from date, post_to date, post_value numeric, notified_at timestamptz,
 history jsonb not null default '[]',
 created_by uuid, created_at timestamptz not null default clock_timestamp(),
 updated_at timestamptz not null default clock_timestamp()
);
alter table prasara_private.finance_insight_followups enable row level security;
revoke all on table prasara_private.finance_insight_followups from public,anon,authenticated;
create unique index finance_insight_followups_active_unique
  on prasara_private.finance_insight_followups(kos_id,branch_id,metric,baseline_from,baseline_to,title)
  nulls not distinct where status in ('baru','proses');
create index finance_insight_followups_due on prasara_private.finance_insight_followups(due_date,pic_user) where status in ('baru','proses');
create trigger zz_kos_open_guard before insert or update or delete on prasara_private.finance_insight_followups
 for each row execute function public.kos_open_guard();

create function prasara_private.finance_insight_pic_ok(k uuid,u uuid,b uuid)
returns boolean language sql stable set search_path=pg_catalog,public as $$
 select coalesce(public.notif_member_ok(k,u,'finance'),false)
 and not exists(select 1 from public.member_locations ml join public.kos_members m
   on m.kos_id=ml.kos_id and m.user_id=ml.user_id
   where ml.kos_id=k and ml.user_id=u and ml.locked and m.role<>'pemilik' and ml.branch_id is distinct from b)
$$;
revoke all on function prasara_private.finance_insight_pic_ok(uuid,uuid,uuid) from public,anon,authenticated;

create function prasara_private.finance_insight_metric(k uuid,f date,t date,b uuid,m text)
returns numeric language plpgsql stable set search_path=pg_catalog,public as $$
declare x jsonb; r numeric; n numeric;
begin
 if m is null or m not in ('revenue','gross_profit','net_income','operating_profit','operating_expense','cogs',
   'cash','working_capital','fcf','operating_cash','capex','ebit','ebitda','gross_margin','operating_margin','net_margin')
 then raise exception 'Metrik tidak didukung untuk tindak lanjut' using errcode='22023'; end if;
 if m='working_capital' then
   return (public.finance_working_capital(k,f,t,b)#>>'{metrics,working_capital}')::numeric;
 end if;
 x:=prasara_private.finance_period(k,f,t,b,coalesce(public.plan_has(k,'laporan_lanjutan'),false),false);
 if m in ('gross_profit','net_income','operating_profit','cogs','ebit','ebitda',
   'gross_margin','operating_margin','net_margin')
   and (x#>>'{coverage,no_cost_sales}')::bigint is distinct from 0 then return null; end if;
 if m in ('gross_margin','operating_margin','net_margin') then
   r:=(x->>'revenue')::numeric;
   n:=(x->>(case m when 'gross_margin' then 'gross_profit' when 'operating_margin' then 'operating_profit' else 'net_income' end))::numeric;
   if r>0 and n is not null then return 100*n/r; end if;
   return null;
 end if;
 return (x->>m)::numeric;
end $$;
revoke all on function prasara_private.finance_insight_metric(uuid,date,date,uuid,text) from public,anon,authenticated;

create function prasara_private.finance_insight_task_json(r prasara_private.finance_insight_followups)
returns jsonb language sql stable set search_path=pg_catalog,public as $$
 select to_jsonb(r)-'kos_id'-'notified_at'||jsonb_build_object('href','/tindak-lanjut/keuangan?id='||r.id::text,
   'pic_label',public.prj_user_label(r.pic_user),'overdue',r.status in ('baru','proses') and r.due_date<(now() at time zone 'Asia/Jakarta')::date,
   'delta',r.post_value-r.baseline_value)
$$;
revoke all on function prasara_private.finance_insight_task_json(prasara_private.finance_insight_followups) from public,anon,authenticated;

create function public.finance_insight_followup_create(
 p_kos uuid,p_branch uuid,p_from date,p_to date,p_metric text,p_title text,p_goal text,p_pic uuid,p_due date
) returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare b uuid; m text:=case when p_metric='opex' then 'operating_expense' else p_metric end;
 r prasara_private.finance_insight_followups; v numeric; today date:=(now() at time zone 'Asia/Jakarta')::date;
begin
 b:=prasara_private.finance_scope(p_kos,p_from,p_to,p_branch);
 if not coalesce(public.plan_has(p_kos,'laporan_lanjutan'),false) then
   raise exception 'Tindak lanjut insight memerlukan Laporan Lanjutan' using errcode='42501'; end if;
 if p_to>today or p_due is null or not isfinite(p_due) or p_due<today or p_due>today+365
    or length(coalesce(trim(p_title),'')) not between 3 and 120
    or length(coalesce(trim(p_goal),'')) not between 3 and 500 then
   raise exception 'Lengkapi judul, sasaran, tenggat, dan periode dasar yang sudah berjalan' using errcode='22023'; end if;
 if not prasara_private.finance_insight_pic_ok(p_kos,p_pic,b) then
   raise exception 'PIC harus memiliki akses keuangan aktif pada lingkup yang sama' using errcode='42501'; end if;
 v:=prasara_private.finance_insight_metric(p_kos,p_from,p_to,b,m);
 if v is null then raise exception 'Nilai dasar tidak cukup terverifikasi untuk membuat tugas' using errcode='22023'; end if;
 insert into prasara_private.finance_insight_followups(kos_id,branch_id,metric,unit,title,goal,pic_user,due_date,
  baseline_from,baseline_to,baseline_value,created_by,history)
 values(p_kos,b,m,case when m in ('gross_margin','operating_margin','net_margin') then 'percent' else 'IDR' end,
  trim(p_title),trim(p_goal),p_pic,p_due,p_from,p_to,v,auth.uid(),jsonb_build_array(jsonb_build_object(
   'event','dibuat','at',clock_timestamp(),'by',auth.uid(),'status','baru')))
 on conflict do nothing returning * into r;
 if r.id is null then
  raise exception 'Tugas aktif untuk insight dan periode ini sudah ada' using errcode='23505';
 end if;
 return prasara_private.finance_insight_task_json(r);
end $$;
revoke all on function public.finance_insight_followup_create(uuid,uuid,date,date,text,text,text,uuid,date) from public,anon,authenticated;
grant execute on function public.finance_insight_followup_create(uuid,uuid,date,date,text,text,text,uuid,date) to authenticated;

create function public.finance_insight_followup_list(p_kos uuid,p_branch uuid default null)
returns jsonb language plpgsql stable security definer set search_path=pg_catalog,public as $$
declare today date:=(now() at time zone 'Asia/Jakarta')::date; b uuid;
begin
 b:=prasara_private.finance_scope(p_kos,today,today,p_branch);
 if not coalesce(public.plan_has(p_kos,'laporan_lanjutan'),false) then
  return jsonb_build_object('advanced',false,'can_create',false,'branch_id',b,'items','[]'::jsonb,'members','[]'::jsonb); end if;
 return jsonb_build_object('advanced',true,'can_create',true,'branch_id',b,
  'items',coalesce((select jsonb_agg(prasara_private.finance_insight_task_json(q) order by q.status not in ('baru','proses'),q.due_date,q.created_at desc)
    from (select * from prasara_private.finance_insight_followups where kos_id=p_kos and (b is null or branch_id=b)
      order by status not in ('baru','proses'),due_date,created_at desc limit 100) q),'[]'::jsonb),
  'members',coalesce((select jsonb_agg(jsonb_build_object('user_id',m.user_id,'label',public.prj_user_label(m.user_id),'role',m.role))
    from public.kos_members m where m.kos_id=p_kos and m.active and prasara_private.finance_insight_pic_ok(p_kos,m.user_id,b)),'[]'::jsonb));
end $$;
revoke all on function public.finance_insight_followup_list(uuid,uuid) from public,anon,authenticated;
grant execute on function public.finance_insight_followup_list(uuid,uuid) to authenticated;

create function public.finance_insight_followup_update(
 p_kos uuid,p_id uuid,p_status text,p_note text,p_from date default null,p_to date default null
) returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare today date:=(now() at time zone 'Asia/Jakarta')::date; b uuid; r prasara_private.finance_insight_followups; v numeric;
begin
 b:=prasara_private.finance_scope(p_kos,today,today,null);
 if not coalesce(public.plan_has(p_kos,'laporan_lanjutan'),false) then
  raise exception 'Tindak lanjut insight memerlukan Laporan Lanjutan' using errcode='42501'; end if;
 select * into r from prasara_private.finance_insight_followups where kos_id=p_kos and id=p_id and (b is null or branch_id=b) for update;
 if r.id is null or (r.pic_user is distinct from auth.uid() and not coalesce(public.member_can(p_kos,'team'),false)) then
  raise exception 'Hanya PIC atau pemilik yang dapat mengubah tugas' using errcode='42501'; end if;
 if r.status in ('selesai','dibatalkan') and p_status is distinct from r.status then
  raise exception 'Tugas ini telah ditutup' using errcode='22023'; end if;
 if p_status is null or p_status not in ('baru','proses','selesai','dibatalkan') or length(coalesce(trim(p_note),'')) not between 3 and 500 then
  raise exception 'Pilih status dan isi catatan tindakan' using errcode='22023'; end if;
 if p_from is not null or p_to is not null then
  perform prasara_private.finance_scope(p_kos,p_from,p_to,r.branch_id);
  if p_from<=r.baseline_to or p_to>today or p_to-p_from<>r.baseline_to-r.baseline_from or p_status<>'selesai' then
   raise exception 'Pembanding harus sesudah periode dasar, berdurasi sama, dan tidak melewati hari ini' using errcode='22023'; end if;
  v:=prasara_private.finance_insight_metric(p_kos,p_from,p_to,r.branch_id,r.metric);
  if v is null then raise exception 'Data pembanding belum cukup terverifikasi' using errcode='22023'; end if;
 end if;
 update prasara_private.finance_insight_followups set status=p_status,
   post_from=coalesce(p_from,post_from),post_to=coalesce(p_to,post_to),post_value=coalesce(v,post_value),updated_at=clock_timestamp(),
   history=history||jsonb_build_array(jsonb_build_object('event','perkembangan','at',clock_timestamp(),'by',auth.uid(),
     'status',p_status,'note',trim(p_note),'post_from',p_from,'post_to',p_to,'post_value',v))
 where id=r.id returning * into r;
 return prasara_private.finance_insight_task_json(r);
end $$;
revoke all on function public.finance_insight_followup_update(uuid,uuid,text,text,date,date) from public,anon,authenticated;
grant execute on function public.finance_insight_followup_update(uuid,uuid,text,text,date,date) to authenticated;

-- In-app only: use the native inbox, honor its finance preference, no push/WA/email.
create function prasara_private.finance_insight_due_notices()
returns integer language plpgsql security definer set search_path=pg_catalog,public as $$
declare n integer;
begin
 with eligible as (
  select f.id from prasara_private.finance_insight_followups f join public.kos k on k.id=f.kos_id
   left join public.notif_prefs p on p.user_id=f.pic_user and p.kos_id=f.kos_id
   where f.status in ('baru','proses') and f.notified_at is null and f.due_date<=(now() at time zone 'Asia/Jakarta')::date
   and k.closed_at is null and k.suspended_at is null and coalesce(k.setup_status,'active')='active'
   and public.plan_has(k.id,'laporan_lanjutan') and prasara_private.finance_insight_pic_ok(f.kos_id,f.pic_user,f.branch_id)
   and coalesce((p.cats->'keuangan'->>'app')::boolean,true)
   order by f.due_date,f.id limit 500 for update of f skip locked
  ), claimed as (
    update prasara_private.finance_insight_followups f set notified_at=clock_timestamp()
    from eligible e where f.id=e.id returning f.*
  )
 insert into public.notif_items(user_id,kos_id,event_type,event_key,category,priority,title,body,module,source_type,source_id,link)
 select f.pic_user,f.kos_id,'FinanceInsightFollowupDue','FinanceInsightFollowupDue:'||f.id::text,
   'keuangan','normal','Tindak lanjut keuangan jatuh tempo','Buka PRASARA untuk meninjau tugas dan mencatat perkembangannya.',
   'PRASARA Finance','finance_insight_followup',f.id,'/tindak-lanjut/keuangan?id='||f.id::text
 from claimed f
 on conflict(user_id,event_key) do nothing;
 get diagnostics n=row_count;
 return n;
end $$;
revoke all on function prasara_private.finance_insight_due_notices() from public,anon,authenticated;
do $$
begin
 if to_regprocedure('cron.schedule(text,text,text)') is not null then
   perform cron.schedule('prasara-finance-insight-due','10 * * * *','select prasara_private.finance_insight_due_notices()');
 end if;
end $$;

create function public.finance_insight_followup_get(p_kos uuid,p_id uuid)
returns jsonb language plpgsql stable security definer set search_path=pg_catalog,public as $$
declare today date:=(now() at time zone 'Asia/Jakarta')::date; b uuid; r prasara_private.finance_insight_followups;
begin
 b:=prasara_private.finance_scope(p_kos,today,today,null);
 if not coalesce(public.plan_has(p_kos,'laporan_lanjutan'),false) then
  raise exception 'Tindak lanjut insight memerlukan Laporan Lanjutan' using errcode='42501'; end if;
 select * into r from prasara_private.finance_insight_followups where kos_id=p_kos and id=p_id and (b is null or branch_id=b);
 if r.id is null then raise exception 'Tugas tidak ditemukan pada lingkup ini' using errcode='42501'; end if;
 return prasara_private.finance_insight_task_json(r);
end $$;
revoke all on function public.finance_insight_followup_get(uuid,uuid) from public,anon,authenticated;
grant execute on function public.finance_insight_followup_get(uuid,uuid) to authenticated;
