-- Finance Risk Register extends the existing record and history rather than creating duplicate risks.
alter table public.risks
  add column branch_id uuid references public.branches(id) on delete restrict,
  add column effectiveness text not null default 'belum_dinilai'
    check(effectiveness in ('belum_dinilai','efektif','sebagian','tidak_efektif')),
  add column followup_code text
    check(followup_code in ('piutang_jatuh_tempo','utang_jatuh_tempo','rekonsiliasi_bank','offline_cek'));
create index risks_kos_branch on public.risks(kos_id,branch_id,status);

create function prasara_private.finance_risk_locked_branch(p_kos uuid)
returns uuid language sql stable set search_path=pg_catalog,public as $$
  select m.branch_id from public.member_locations m where m.kos_id=p_kos and m.user_id=auth.uid() and m.locked
  and not coalesce(public.member_can(p_kos,'team'),false)
$$;
revoke all on function prasara_private.finance_risk_locked_branch(uuid) from public,anon,authenticated;

create function prasara_private.finance_risk_scope(p_kos uuid,p_requested uuid)
returns uuid language plpgsql stable set search_path=pg_catalog,public as $$
declare locked uuid:=prasara_private.finance_risk_locked_branch(p_kos);
begin
  if not coalesce(public.member_can(p_kos,''),false) then
    raise exception 'Risiko tidak tersedia untuk bisnis ini' using errcode='42501';
  end if;
  if locked is not null and p_requested is not null and p_requested<>locked then
    raise exception 'Tidak punya akses ke lokasi ini' using errcode='42501';
  end if;
  if coalesce(p_requested,locked) is not null and not exists (
    select 1 from public.branches where id=coalesce(p_requested,locked) and kos_id=p_kos
  ) then raise exception 'Lokasi tidak tersedia untuk bisnis ini' using errcode='42501'; end if;
  return coalesce(p_requested,locked);
end $$;
revoke all on function prasara_private.finance_risk_scope(uuid,uuid) from public,anon,authenticated;

-- Backstop for both new and native mutation RPCs. Existing history is an immutable prefix.
create function prasara_private.finance_risk_write_guard()
returns trigger language plpgsql set search_path=pg_catalog,public as $$
declare locked uuid:=prasara_private.finance_risk_locked_branch(new.kos_id);
begin
  if tg_op='INSERT' and new.branch_id is null then
    new.branch_id:=locked;
  end if;
  if locked is not null and new.branch_id is distinct from locked then
    raise exception 'Risiko di luar lokasi kerja' using errcode='42501';
  end if;
  if new.branch_id is not null and not exists (
     select 1 from public.branches where kos_id=new.kos_id and id=new.branch_id
  ) then raise exception 'Cabang bukan milik bisnis aktif' using errcode='42501'; end if;
  if new.branch_id is not null and new.owner_user is not null
    and (tg_op='INSERT' or new.owner_user is distinct from old.owner_user)
    and exists(select 1 from public.member_locations ml
      where ml.kos_id=new.kos_id and ml.user_id=new.owner_user and ml.locked and ml.branch_id<>new.branch_id)
  then raise exception 'Penanggung jawab terkunci ke cabang lain' using errcode='42501'; end if;
  if tg_op='UPDATE' then
    if old.kos_id is distinct from new.kos_id or old.branch_id is distinct from new.branch_id then
      raise exception 'Bisnis dan lokasi risiko tidak dapat dipindah' using errcode='42501';
    end if;
    if jsonb_typeof(new.log)<>'array' or jsonb_array_length(new.log)<jsonb_array_length(old.log) or exists (
      select 1 from generate_series(0,jsonb_array_length(old.log)-1) i where new.log->i is distinct from old.log->i
    ) then raise exception 'Riwayat risiko hanya dapat ditambah' using errcode='42501'; end if;
  end if;
  return new;
end $$;
revoke all on function prasara_private.finance_risk_write_guard() from public,anon,authenticated;
create trigger finance_risk_scope_guard before insert or update on public.risks
for each row execute function prasara_private.finance_risk_write_guard();

-- Tighten existing native code without replacing its UI or established domain logic.
do $$
declare d text;
begin
  d:=pg_get_functiondef('public.risk_save(uuid,uuid,jsonb)'::regprocedure);
  if strpos(d,'select * into o from risks where id = p_id;')=0
    or strpos(d,'owner_user, due_date, review_days, next_review, status, source, log, created_by, closed_at)')=0
    or strpos(d,'actor_email(), case when v_status = ''ditutup'' then now() end)')=0
  then raise exception 'Native risk_save contract changed'; end if;
  d:=replace(d,'select * into o from risks where id = p_id;','select * into o from risks where id = p_id for update;');
  d:=replace(d,'o.id is not null and o.kos_id <> p_kos',
    'o.id is not null and (o.kos_id<>p_kos or (prasara_private.finance_risk_locked_branch(p_kos) is not null
      and o.branch_id is distinct from prasara_private.finance_risk_locked_branch(p_kos)))');
  d:=replace(d,'owner_user, due_date, review_days, next_review, status, source, log, created_by, closed_at)',
    'owner_user, due_date, review_days, next_review, status, source, log, created_by, closed_at, branch_id)');
  d:=replace(d,'actor_email(), case when v_status = ''ditutup'' then now() end)',
    'actor_email(), case when v_status = ''ditutup'' then now() end, nullif(p->>''branch_id'','''')::uuid)');
  execute d;

  d:=pg_get_functiondef('public.risk_list(uuid)'::regprocedure);
  if strpos(d,'r.kos_id = p_kos and (v_mgr or r.owner_user = auth.uid())')=0 then raise exception 'Native risk_list contract changed'; end if;
  d:=replace(d,'r.kos_id = p_kos and (v_mgr or r.owner_user = auth.uid())',
    'r.kos_id = p_kos and (v_mgr or r.owner_user = auth.uid()) and plan_has(p_kos,''laporan_lanjutan'')
    and (prasara_private.finance_risk_locked_branch(p_kos) is null or r.branch_id=prasara_private.finance_risk_locked_branch(p_kos))');
  d:=replace(d,'if not v_mgr and not exists (select 1 from kos_members where kos_id = p_kos and user_id = auth.uid() and active)',
    'if not coalesce(member_can(p_kos,''''),false)');
  d:=replace(d,'where m.kos_id = p_kos and m.active)',
    'where m.kos_id = p_kos and m.active and (prasara_private.finance_risk_locked_branch(p_kos) is null or not exists(
      select 1 from public.member_locations ml where ml.kos_id=p_kos and ml.user_id=m.user_id and ml.locked
      and ml.branch_id<>prasara_private.finance_risk_locked_branch(p_kos))))');
  d:=replace(d,'case when v_mgr then','case when v_mgr and plan_has(p_kos,''laporan_lanjutan'') then');
  execute d;

  d:=pg_get_functiondef('public.risk_progress(uuid,uuid,text,text)'::regprocedure);
  if strpos(d,'from risks where id = p_id and kos_id = p_kos for update;')=0 then raise exception 'Native risk_progress contract changed'; end if;
  execute replace(d,'from risks where id = p_id and kos_id = p_kos for update;',
    'from risks where id = p_id and kos_id = p_kos and (prasara_private.finance_risk_locked_branch(p_kos) is null
    or branch_id=prasara_private.finance_risk_locked_branch(p_kos)) for update;');

  d:=pg_get_functiondef('public.risk_review(uuid,uuid,int,int,text)'::regprocedure);
  if strpos(d,'from risks where id = p_id and kos_id = p_kos for update;')=0 then raise exception 'Native risk_review contract changed'; end if;
  execute replace(d,'from risks where id = p_id and kos_id = p_kos for update;',
    'from risks where id = p_id and kos_id = p_kos and (prasara_private.finance_risk_locked_branch(p_kos) is null
    or branch_id=prasara_private.finance_risk_locked_branch(p_kos)) for update;');

  d:=pg_get_functiondef('public.risk_signals(uuid)'::regprocedure);
  if strpos(d,'if not risk_manager(p_kos) then')=0 then raise exception 'Native risk_signals contract changed'; end if;
  d:=replace(d,'if not risk_manager(p_kos) then',
    'if prasara_private.finance_risk_locked_branch(p_kos) is not null then return null; end if; if not risk_manager(p_kos) then');
  execute d;
end $$;

create function public.finance_risk_register(p_kos uuid,p_branch uuid default null)
returns jsonb language plpgsql stable security definer set search_path=pg_catalog,public as $$
declare b uuid:=prasara_private.finance_risk_scope(p_kos,p_branch); payload jsonb; rows jsonb; members jsonb;
begin
  payload:=public.risk_list(p_kos);
  select coalesce(jsonb_agg(row || jsonb_build_object('followup_href',
    case when b is null and coalesce(public.member_can(p_kos,'finance'),false) and row->>'followup_code'
      in ('piutang_jatuh_tempo','utang_jatuh_tempo','rekonsiliasi_bank','offline_cek')
      then '/tindak-lanjut/'||(row->>'followup_code') end) order by n),'[]'::jsonb)
  into rows from jsonb_array_elements(payload->'risks') with ordinality j(row,n)
  where b is null or row->>'branch_id'=b::text;
  members:=payload->'members';
  if b is not null and jsonb_typeof(members)='array' then
    select coalesce(jsonb_agg(m.member order by m.n),'[]'::jsonb) into members
    from jsonb_array_elements(members) with ordinality m(member,n)
    where not exists(select 1 from public.member_locations ml where ml.kos_id=p_kos
      and ml.user_id::text=m.member->>'user_id' and ml.locked and ml.branch_id<>b);
  end if;
  return (payload-'risks')||jsonb_build_object('members',members,'risk_count',jsonb_array_length(rows),'branch_id',b,'risks',rows);
end $$;
revoke all on function public.finance_risk_register(uuid,uuid) from public,anon,authenticated;
grant execute on function public.finance_risk_register(uuid,uuid) to authenticated;

create function public.finance_risk_save(p_kos uuid,p_branch uuid,p_id uuid,p jsonb)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare b uuid; item public.risks; r jsonb; eff text; link text; locked uuid;
begin
  b:=prasara_private.finance_risk_scope(p_kos,p_branch);
  perform public.risk_guard(p_kos);
  if jsonb_typeof(p) is distinct from 'object' then raise exception 'Data risiko tidak valid' using errcode='22023'; end if;
  if p_id is not null then
    select * into item from public.risks where kos_id=p_kos and id=p_id and (b is null or branch_id=b) for update;
    if item.id is null then raise exception 'Risiko tidak ditemukan' using errcode='42501'; end if;
    b:=item.branch_id;
  end if;
  eff:=case when p?'effectiveness' then p->>'effectiveness' else coalesce(item.effectiveness,'belum_dinilai') end;
  link:=case when p?'followup_code' then nullif(p->>'followup_code','') else item.followup_code end;
  if eff is null or eff not in ('belum_dinilai','efektif','sebagian','tidak_efektif')
      or (link is not null and link not in ('piutang_jatuh_tempo','utang_jatuh_tempo','rekonsiliasi_bank','offline_cek')) then
    raise exception 'Efektivitas atau referensi tindak lanjut tidak valid' using errcode='22023';
  end if;
  locked:=prasara_private.finance_risk_locked_branch(p_kos);
  if link is distinct from item.followup_code and link is not null and
    (locked is not null or b is not null or not coalesce(public.member_can(p_kos,'finance'),false)) then
    raise exception 'Referensi tindak lanjut keuangan hanya tersedia di lingkup bisnis' using errcode='42501';
  end if;
  r:=public.risk_save(p_kos,p_id,(p - 'branch_id')||jsonb_build_object('branch_id',b));
  update public.risks set effectiveness=eff,followup_code=link,updated_at=clock_timestamp(),
    log=log||jsonb_build_array(jsonb_build_object('at',clock_timestamp(),'by',public.actor_email(),
      'ev','mitigasi','effectiveness',eff,'followup_code',link))
  where kos_id=p_kos and id=(r->>'id')::uuid
    and (effectiveness is distinct from eff or followup_code is distinct from link)
  returning * into item;
  if found then return public.risk_row(item); end if;
  return r;
end $$;
revoke all on function public.finance_risk_save(uuid,uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.finance_risk_save(uuid,uuid,uuid,jsonb) to authenticated;
