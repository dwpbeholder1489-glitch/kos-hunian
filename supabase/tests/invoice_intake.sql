\set ON_ERROR_STOP on
begin;
insert into auth.users(id, email) values
 ('0be00000-0000-0000-0000-000000000001', 'nota-owner@example.test'),
 ('0be00000-0000-0000-0000-000000000002', 'nota-other@example.test');
insert into public.kos(id, name, owner_id, plan, paid_until, setup_status, business_type) values
 ('0be00000-0000-0000-0000-000000000010', 'Simulasi nota', '0be00000-0000-0000-0000-000000000001', 'pro', current_date + 30, 'active', 'retail'),
 ('0be00000-0000-0000-0000-000000000020', 'Simulasi lain', '0be00000-0000-0000-0000-000000000002', 'pro', current_date + 30, 'active', 'retail');
insert into public.kos_members(kos_id, user_id, role) values
 ('0be00000-0000-0000-0000-000000000010','0be00000-0000-0000-0000-000000000001','pemilik'),
 ('0be00000-0000-0000-0000-000000000020','0be00000-0000-0000-0000-000000000002','pemilik')
 on conflict do nothing;
insert into public.business_modules(kos_id, module_code, active)
values ('0be00000-0000-0000-0000-000000000010', 'r_belanja', true), ('0be00000-0000-0000-0000-000000000010', 'u_akuntansi', true)
on conflict (kos_id,module_code) do update set active = true;
insert into public.expense_categories(id, kos_id, name)
values ('0be00000-0000-0000-0000-000000000031','0be00000-0000-0000-0000-000000000010','Listrik simulasi');
insert into public.contacts(id, kos_id, name, kind)
values ('0be00000-0000-0000-0000-000000000032','0be00000-0000-0000-0000-000000000010','Distributor Simulasi','supplier');
insert into public.products(id, kos_id, name, base_unit, cost)
values ('0be00000-0000-0000-0000-000000000033','0be00000-0000-0000-0000-000000000010','Barang Simulasi','pcs',10000);

insert into public.product_units(product_id,kos_id,name,qty) values ('0be00000-0000-0000-0000-000000000033','0be00000-0000-0000-0000-000000000010','pcs',1);

set local role authenticated;
set local request.jwt.claim.sub = '0be00000-0000-0000-0000-000000000001';
set local request.jwt.claims = '{"sub":"0be00000-0000-0000-0000-000000000001","role":"authenticated"}';

do $$
declare
  k constant uuid := '0be00000-0000-0000-0000-000000000010';
  other_k constant uuid := '0be00000-0000-0000-0000-000000000020';
  category constant uuid := '0be00000-0000-0000-0000-000000000031';
  supplier constant uuid := '0be00000-0000-0000-0000-000000000032';
  product constant uuid := '0be00000-0000-0000-0000-000000000033';
  draft constant uuid := '0be00000-0000-0000-0000-000000000041';
  retry constant uuid := '0be00000-0000-0000-0000-000000000042';
  expense uuid;
  before jsonb;
  revised jsonb;
  purchase jsonb;
  rev integer;
begin
  begin
    perform public.expense_from_invoice(other_k,current_date,200000,category,'kas','PLN','N-42',null);
    raise exception 'Nota lintas bisnis diterima';
  exception when insufficient_privilege then null;
  end;
  expense := (public.expense_from_invoice(k,current_date,200000,category,'kas','PLN','N-42',null)->>'id')::uuid;
  begin
    perform public.expense_from_invoice(k,current_date,200000,category,'kas','pln',' n-42 ',null);
    raise exception 'Nota pengeluaran ganda diterima';
  exception when unique_violation then null;
  end;
  assert (select count(*) from public.expenses where kos_id=k) = 1;

  before := jsonb_build_object('date',current_date,'amount',200000,'account','kas','description',null);
  revised := jsonb_build_object('date',current_date,'amount',190000,'account','bank','description','Koreksi simulasi');
  perform public.expense_correct_invoice(k,expense,before,revised);
  begin
    perform public.expense_correct_invoice(k,expense,before,revised);
    raise exception 'Koreksi dengan versi lama diterima';
  exception when serialization_failure then null;
  end;
  assert (select amount from public.expenses where id=expense) = 190000;
  assert (public.biz_financials(k,current_date,current_date)#>>'{laba_rugi,cur,beban_operasional}')::numeric = 190000;

  purchase := jsonb_build_object('date',current_date,'contact',supplier,'mode','terima','method','utang','note','Faktur ujicoba',
    'lines',jsonb_build_array(jsonb_build_object('product_id',product,'unit','pcs','qty',2,'price',15000)));
  rev := (public.purchase_draft_save(k,draft,0,'{"resume":{"lines":[]}}')->>'revision')::integer;
  assert (public.purchase_draft_finish_invoice(k,draft,rev,purchase,'FA-12')->>'total')::numeric = 30000;
  assert (public.purchase_draft_finish_invoice(k,draft,rev,purchase,'FA-12')->>'duplicate')::boolean;
  rev := (public.purchase_draft_save(k,retry,0,'{"resume":{"lines":[]}}')->>'revision')::integer;
  begin
    perform public.purchase_draft_finish_invoice(k,retry,rev,purchase,'fa-12');
    raise exception 'Faktur pembelian ganda diterima';
  exception when unique_violation then null;
  end;
  assert (select count(*) from public.purchases where kos_id=k) = 1;
  assert (select stock from public.products where id=product) = 2;
  assert (select cost from public.products where id=product) = 15000;
  assert exists (select 1 from public.purchase_drafts where id=retry and closed_at is null);
end $$;

reset role;
do $$
declare k constant uuid := '0be00000-0000-0000-0000-000000000010';
begin
  assert (select count(*) from prasara_private.invoice_intake_receipts where business_id=k) = 2;
  assert (select count(*) from prasara_private.invoice_intake_corrections where business_id=k) = 1;
  assert (select sum(debit)=sum(credit) from public.acct_lines where kos_id=k);
  assert (select sum(l.credit-l.debit) from public.acct_lines l join public.acct_accounts a on a.id=l.account_id where l.kos_id=k and a.sys_key='utang') = 30000;
end $$;
rollback;
