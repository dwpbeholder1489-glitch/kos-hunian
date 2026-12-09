-- Keep native budget plans as the editable source; capture immutable review snapshots.
create table prasara_private.budget_review_versions (
  id bigint generated always as identity primary key,
  kos_id uuid not null references public.kos(id) on delete cascade,
  month date not null,
  revision integer not null,
  status text not null check(status in ('diajukan','disetujui','ditolak')),
  captured_at timestamptz not null default clock_timestamp(),
  actor text,
  review_note text,
  plan_note text,
  revenue_target numeric(14,2),
  expense_total numeric not null,
  categories jsonb not null
);
create index budget_review_versions_scope on prasara_private.budget_review_versions(kos_id,month,id desc);
alter table prasara_private.budget_review_versions enable row level security;
revoke all on table prasara_private.budget_review_versions from public,anon,authenticated;

create function prasara_private.capture_budget_review()
returns trigger language plpgsql set search_path=pg_catalog,public as $$
begin
  insert into prasara_private.budget_review_versions(
    kos_id,month,revision,status,actor,review_note,plan_note,revenue_target,expense_total,categories
  )
  select new.kos_id,new.month,new.revision,new.status,
    case when new.status='diajukan' then new.submitted_by else new.decided_by end,
    case when new.status='diajukan' then new.log->(-1)->>'catatan' else new.decision_note end,
    new.note,new.revenue_target,coalesce(sum(b.amount),0),
    coalesce(jsonb_agg(jsonb_build_object('id',b.category_id,'name',c.name,'kind',c.kind,'amount',b.amount)
      order by c.name,b.category_id),'[]'::jsonb)
  from public.budgets b join public.expense_categories c on c.kos_id=b.kos_id and c.id=b.category_id
  where b.kos_id=new.kos_id and b.month=new.month;
  return new;
end $$;
revoke all on function prasara_private.capture_budget_review() from public,anon,authenticated;
create trigger finance_capture_budget_review
after update of status on public.budget_plans for each row
when (old.status is distinct from new.status and new.status in ('diajukan','disetujui','ditolak'))
execute function prasara_private.capture_budget_review();

-- Finance plans have no branch dimension. Never broaden a locked workspace.
create function prasara_private.finance_budget_workflow_scope(p_kos uuid,p_month date)
returns date language plpgsql stable set search_path=pg_catalog,public as $$
declare m date;
begin
  if p_month is null or not isfinite(p_month) then raise exception 'Periode anggaran tidak valid' using errcode='22023'; end if;
  m:=date_trunc('month',p_month)::date;
  if prasara_private.finance_scope(p_kos,m,(m+interval '1 month - 1 day')::date,null) is not null then
    raise exception 'Persetujuan anggaran hanya tersedia pada tingkat bisnis' using errcode='42501';
  end if;
  if not coalesce(public.plan_has(p_kos,'anggaran'),false) then
    raise exception 'Anggaran memerlukan paket yang mendukung fitur ini' using errcode='42501';
  end if;
  return m;
end $$;
revoke all on function prasara_private.finance_budget_workflow_scope(uuid,date) from public,anon,authenticated;

create function public.finance_budget_workflow(p_kos uuid,p_month date)
returns jsonb language plpgsql stable security definer set search_path=pg_catalog,public as $$
declare m date; p public.budget_plans;
begin
  m:=prasara_private.finance_budget_workflow_scope(p_kos,p_month);
  select * into p from public.budget_plans where kos_id=p_kos and month=m;
  return jsonb_build_object('month',m,'scope','business','status',coalesce(p.status,'draf'),
    'revision',coalesce(p.revision,0),'updated_at',p.updated_at,
    'can_decide',coalesce(public.member_can(p_kos,'team'),false),
    'closed',exists(select 1 from public.acct_periods where kos_id=p_kos and month=m and closed_at is not null),
    'versions',coalesce((select jsonb_agg(to_jsonb(v)-'kos_id' order by v.id desc) from (
      select * from prasara_private.budget_review_versions s where s.kos_id=p_kos and s.month=m order by s.id desc limit 50
    ) v),'[]'::jsonb));
end $$;
revoke all on function public.finance_budget_workflow(uuid,date) from public,anon,authenticated;
grant execute on function public.finance_budget_workflow(uuid,date) to authenticated;

-- Reject stale reviewers; keep permissions/state validation and native logging in existing RPCs.
create function public.finance_budget_review_action(
  p_kos uuid,p_month date,p_action text,p_note text,p_expected_updated_at timestamptz
) returns void language plpgsql security definer set search_path=pg_catalog,public as $$
declare m date; version_at timestamptz;
begin
  m:=prasara_private.finance_budget_workflow_scope(p_kos,p_month);
  if p_action not in ('ajukan','setujui','tolak') or p_action is null
     or length(coalesce(p_note,''))>500 then
    raise exception 'Tindakan persetujuan tidak valid' using errcode='22023';
  end if;
  if p_action in ('setujui','tolak') and not coalesce(public.member_can(p_kos,'team'),false) then
    raise exception 'Hanya pemilik yang dapat memutuskan anggaran' using errcode='42501';
  end if;
  select updated_at into version_at from public.budget_plans where kos_id=p_kos and month=m for update;
  if p_expected_updated_at is null or version_at is distinct from p_expected_updated_at then
    raise exception 'Rencana anggaran sudah berubah. Muat ulang dan periksa nilai terbaru.' using errcode='40001';
  end if;
  if p_action='ajukan' then perform public.budget_submit(p_kos,m,p_note);
  else perform public.budget_decide(p_kos,m,p_action,p_note); end if;
end $$;
revoke all on function public.finance_budget_review_action(uuid,date,text,text,timestamptz) from public,anon,authenticated;
grant execute on function public.finance_budget_review_action(uuid,date,text,text,timestamptz) to authenticated;

-- All native budget content/decision mutations already pass through this guard.
create or replace function public.budget_editable(p_kos uuid,p_month date)
returns void language plpgsql stable security definer set search_path=pg_catalog,public as $$
begin
  if not coalesce(public.member_can(p_kos,'team'),false) and exists (
    select 1 from public.member_locations where kos_id=p_kos and user_id=auth.uid() and locked
  ) then
    raise exception 'Anggaran tingkat bisnis tidak dapat diubah melalui akses cabang terkunci' using errcode='42501';
  end if;
  if exists (select 1 from public.acct_periods where kos_id=p_kos and month=date_trunc('month',p_month)::date and closed_at is not null) then
    raise exception 'Bulan ini sudah tutup buku, jadi anggarannya terkunci. Buka periode di Pembukuan bila memang perlu diubah.';
  end if;
end $$;
