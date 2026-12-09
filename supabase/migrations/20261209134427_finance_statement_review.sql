-- Statement review metadata only. Journals and native accounting-period state are never written.
create table prasara_private.statement_reviews (
  kos_id uuid not null references public.kos(id) on delete cascade,
  date_from date not null,
  date_to date not null,
  scope text not null,
  state text not null default 'draft' check (state in ('draft','needs_adjustment','verified')),
  verified_fingerprint text,
  profile text check (profile in ('sak_emkm','sak_ep','sak_indonesia')),
  notes jsonb not null default '{}'::jsonb,
  primary key (kos_id,date_from,date_to,scope)
);
create table prasara_private.statement_review_history (
  id bigint generated always as identity primary key,
  kos_id uuid not null,
  date_from date not null,
  date_to date not null,
  scope text not null,
  action text not null,
  state text not null,
  actor_id uuid not null,
  note text,
  created_at timestamptz not null default clock_timestamp(),
  foreign key (kos_id,date_from,date_to,scope)
    references prasara_private.statement_reviews(kos_id,date_from,date_to,scope) on delete cascade
);
create index statement_review_history_scope
  on prasara_private.statement_review_history(kos_id,date_from,date_to,scope,created_at desc,id desc);
alter table prasara_private.statement_reviews enable row level security;
alter table prasara_private.statement_review_history enable row level security;
revoke all on prasara_private.statement_reviews,prasara_private.statement_review_history from public,anon,authenticated;

create function public.finance_statement_review(p_kos uuid,p_from date,p_to date,p_branch uuid default null)
returns jsonb
language plpgsql stable security definer set search_path=pg_catalog,public as $$
declare
  b uuid;
  sk text;
  r prasara_private.statement_reviews%rowtype;
  validation jsonb;
  notes jsonb;
  digest text;
  ledger_digest text;
  closed_period boolean;
  latest_reopen_event bigint;
  editor boolean;
  valid boolean;
  failed boolean;
  stale boolean;
  effective_status text;
  history jsonb;
  basis text;
begin
  if auth.uid() is null then raise exception 'Tidak punya akses keuangan' using errcode='42501'; end if;
  b := prasara_private.finance_scope(p_kos,p_from,p_to,p_branch);
  sk := coalesce(b::text,'all');
  editor := coalesce(public.member_can(p_kos,'team'),false);
  select * into r from prasara_private.statement_reviews
    where kos_id=p_kos and date_from=p_from and date_to=p_to and scope=sk;
  notes := jsonb_build_object('general','','accounting_policy','','disclosures','') || coalesce(r.notes,'{}'::jsonb);
  validation := public.finance_statement_validation(p_kos,p_from,p_to,b);
  select case when business_type='retail' then 'akrual_sederhana' else 'kas' end into basis
    from public.kos where id=p_kos;
  valid := coalesce((validation->>'ready')::boolean,false) and not exists (
    select 1 from jsonb_array_elements(validation->'checks') c
    where c->>'key'='close_status' and c->>'status'='fail'
  );
  -- Cross-check native accounting locks directly and require whole calendar months.
  closed_period := p_from=date_trunc('month',p_from::timestamp)::date
    and p_to=(date_trunc('month',p_to::timestamp)+interval '1 month - 1 day')::date
    and not exists (
      select 1 from generate_series(p_from::timestamp,date_trunc('month',p_to::timestamp),interval '1 month') g(month)
      where not exists(select 1 from public.acct_periods a
        where a.kos_id=p_kos and a.month=g.month::date and a.closed_at is not null)
    );
  select max(h.id) into latest_reopen_event from public.config_history h
    where h.kos_id=p_kos and h.action='buka_periode'
      and h.target between to_char(p_from,'YYYY-MM') and to_char(p_to,'YYYY-MM');
  -- Prior posted balances feed the opening position. Include account/classification and scoped source fields,
  -- as well as statement validation (e.g. bank status), selected profile/notes and native reopen history.
  select encode(sha256(convert_to(coalesce(string_agg(
      encode(sha256(convert_to(to_jsonb(j)::text,'UTF8')),'hex'),'' order by j.journal_id,j.line_id
    ),''),'UTF8')),'hex')
    into ledger_digest
    from prasara_private.finance_journal_rows(p_kos,null,p_to,b is not null) j
    where b is null or j.branch_id=b;
  digest := encode(sha256(convert_to(jsonb_build_array(
      'finance-statement-review-v1',p_kos,p_from,p_to,sk,basis,ledger_digest,r.profile,notes,latest_reopen_event,
      (validation - array['checked_at','generated_at','closed','checks']::text[]) || jsonb_build_object('checks',
        (select jsonb_agg(c order by ord) from jsonb_array_elements(validation->'checks') with ordinality q(c,ord)
          where c->>'key'<>'close_status'))
    )::text,'UTF8')),'hex');
  stale := coalesce(r.state='verified',false) and (r.verified_fingerprint is distinct from digest or not valid);
  failed := exists(select 1 from jsonb_array_elements(coalesce(validation->'checks','[]'::jsonb)) c
    where c->>'status'='fail' and (c->>'key' not in ('close_status','period_alignment')
      or (c->>'key'='close_status' and exists(select 1 from jsonb_array_elements(validation->'checks') alignment
          where alignment->>'key'='period_alignment' and alignment->>'status'='pass'))));
  effective_status := case when closed_period then 'closed'
    when stale or failed or r.state='needs_adjustment' then 'needs_adjustment'
    when r.state='verified' then 'verified'
    else 'draft' end;
  select coalesce(jsonb_agg(to_jsonb(q) order by q.created_at desc,q.seq desc),'[]'::jsonb) into history
  from (
    select * from (
      select h.id as seq,h.action,h.state as status,h.note,h.created_at,h.actor_id,
        null::text as period_month
      from prasara_private.statement_review_history h
      where h.kos_id=p_kos and h.date_from=p_from and h.date_to=p_to and h.scope=sk
      union all
      select h.id,case h.action when 'tutup_periode' then 'native_close' else 'native_reopen' end,
        case h.action when 'tutup_periode' then 'closed' else 'draft' end,
        -- Native close reasons may contain business-wide information not intended for branch staff.
        case when editor then h.reason end,h.created_at,null::uuid,h.target
      from public.config_history h
      where h.kos_id=p_kos and h.action in ('tutup_periode','buka_periode')
        and h.target between to_char(p_from,'YYYY-MM') and to_char(p_to,'YYYY-MM')
    ) events order by created_at desc,seq desc limit 40
  ) q;
  return jsonb_build_object('status',effective_status,'stale',stale,'can_edit',editor and not closed_period,
    'can_verify',editor and not closed_period and valid,'history',history,'profile',r.profile,'notes',notes,
    'finance_closed',closed_period,'fingerprint',digest,'validation',validation,
    'basis_notice','Draf Catatan atas Laporan Keuangan. Pilihan kerangka bukan pernyataan kepatuhan atau opini audit.');
end $$;

create function public.finance_statement_review_save(
  p_kos uuid,p_from date,p_to date,p_branch uuid,p_action text,
  p_note text default null,p_profile text default null,p_notes jsonb default null,p_expected_fingerprint text default null
) returns jsonb
language plpgsql volatile security definer set search_path=pg_catalog,public as $$
declare
  b uuid;
  sk text;
  actor uuid := auth.uid();
  current_review jsonb;
  action_note text := nullif(btrim(p_note),'');
  next_state text;
  next_notes jsonb;
  next_profile text;
  next_fingerprint text;
begin
  if actor is null or not coalesce(public.member_can(p_kos,'team'),false) then
    raise exception 'Hanya pemilik yang dapat mengubah review laporan' using errcode='42501';
  end if;
  b := prasara_private.finance_scope(p_kos,p_from,p_to,p_branch);
  sk := coalesce(b::text,'all');
  if p_action is null or p_action not in ('verify','needs_adjustment','draft','save_notes')
     or length(coalesce(action_note,''))>1000
     or (p_action='needs_adjustment' and coalesce(length(action_note),0)<5) then
    raise exception 'Tindakan atau catatan review tidak valid' using errcode='22023';
  end if;
  -- Serialize updates to this exact report scope; native accounting remains untouched.
  perform pg_advisory_xact_lock(hashtextextended(concat_ws(':','statement-review',p_kos,p_from,p_to,sk),0));
  current_review := public.finance_statement_review(p_kos,p_from,p_to,b);
  if (current_review->>'finance_closed')::boolean then
    raise exception 'Periode sudah ditutup lewat Pembukuan; review ini dikunci' using errcode='55000';
  end if;
  if (p_action='verify' or p_expected_fingerprint is not null) and
     p_expected_fingerprint is distinct from current_review->>'fingerprint' then
    raise exception 'Data laporan berubah. Muat ulang dan tinjau kembali.' using errcode='40001';
  end if;
  if p_action='verify' and not (current_review->>'can_verify')::boolean then
    raise exception 'Validasi laporan belum lengkap atau masih perlu penyesuaian' using errcode='55000';
  end if;
  if p_action='save_notes' then
    if p_profile is not null and p_profile not in ('sak_emkm','sak_ep','sak_indonesia') then
      raise exception 'Kerangka CaLK tidak valid' using errcode='22023';
    end if;
    if jsonb_typeof(p_notes) is distinct from 'object' then
      raise exception 'Isi CaLK tidak valid' using errcode='22023';
    end if;
    if (p_notes - array['general','accounting_policy','disclosures']::text[]) <> '{}'::jsonb
       or octet_length(p_notes::text)>32000
       or exists(select 1 from jsonb_each(p_notes) v where jsonb_typeof(v.value)<>'string'
           or length(v.value #>> '{}')>4000) then
      raise exception 'Isi CaLK tidak valid (maks. 4.000 karakter tiap bagian)' using errcode='22023';
    end if;
    next_notes := jsonb_build_object('general','','accounting_policy','','disclosures','') || p_notes;
    next_profile := p_profile;
    if current_review->'notes'=next_notes and current_review->>'profile' is not distinct from next_profile then
      return current_review;
    end if;
  else
    next_state := case p_action when 'verify' then 'verified' else p_action end;
    if p_action='verify' then next_fingerprint := current_review->>'fingerprint'; end if;
  end if;
  insert into prasara_private.statement_reviews as r(kos_id,date_from,date_to,scope,state,verified_fingerprint,profile,notes)
    values (p_kos,p_from,p_to,sk,coalesce(next_state,'draft'),next_fingerprint,next_profile,coalesce(next_notes,'{}'::jsonb))
  on conflict (kos_id,date_from,date_to,scope) do update set
    state=coalesce(next_state,r.state),
    verified_fingerprint=case when p_action='save_notes' then r.verified_fingerprint else next_fingerprint end,
    profile=case when p_action='save_notes' then next_profile else r.profile end,
    notes=coalesce(next_notes,r.notes);
  current_review := public.finance_statement_review(p_kos,p_from,p_to,b);
  insert into prasara_private.statement_review_history(kos_id,date_from,date_to,scope,action,state,actor_id,note)
    values (p_kos,p_from,p_to,sk,p_action,current_review->>'status',actor,action_note);
  return current_review || jsonb_build_object('history',(
    select coalesce(jsonb_agg(to_jsonb(h) order by (h->>'created_at')::timestamptz desc,(h->>'seq')::bigint desc),'[]'::jsonb)
    from (
      select h from jsonb_array_elements((current_review->'history') || jsonb_build_array((
        select jsonb_build_object('seq',e.id,'action',e.action,'status',e.state,'note',e.note,
          'created_at',e.created_at,'actor_id',e.actor_id,'period_month',null)
        from prasara_private.statement_review_history e
        where e.kos_id=p_kos and e.date_from=p_from and e.date_to=p_to and e.scope=sk
        order by e.id desc limit 1
      ))) h order by (h->>'created_at')::timestamptz desc,(h->>'seq')::bigint desc limit 40
    ) q
  ));
end $$;
revoke all on function public.finance_statement_review(uuid,date,date,uuid),
  public.finance_statement_review_save(uuid,date,date,uuid,text,text,text,jsonb,text) from public,anon,authenticated;
grant execute on function public.finance_statement_review(uuid,date,date,uuid),
  public.finance_statement_review_save(uuid,date,date,uuid,text,text,text,jsonb,text) to authenticated;
