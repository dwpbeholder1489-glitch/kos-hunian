const {PGlite}=require(process.env.PGLITE_MODULE||'@electric-sql/pglite');
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const file=(...p)=>readFileSync(join(__dirname,'..',...p),'utf8');
const uid=n=>'00000000-0000-0000-0000-'+String(n).padStart(12,'0');
const k=uid(1), other=uid(2), edu=uid(3), branch=uid(7), ar=uid(10), ap=uid(11);
const sale=uid(30), buy=uid(31), pay=uid(32), offset=uid(33), invalid=uid(34);
const today="(now() at time zone 'Asia/Jakarta')::date";

test('AR/AP current-only evidence is read-only, scoped, and does not call financial sync',async t=>{
  const db=new PGlite();
  t.after(()=>db.close());
  await db.exec(`
    create role anon; create role authenticated;
    create schema auth; create schema prasara_private;
    create function auth.uid() returns uuid language sql stable as
      $$select case when current_setting('test.auth',true) is distinct from 'off' then '${uid(90)}'::uuid end$$;
    create table kos(id uuid primary key,suspended_at timestamptz,business_type text);
    create table branches(id uuid primary key,kos_id uuid);
    create table member_locations(kos_id uuid,user_id uuid,branch_id uuid,locked boolean);
    create function member_in(text,uuid) returns boolean language sql stable as
      $$select $2 in ('${k}'::uuid,'${edu}'::uuid)$$;
    create function member_can(uuid,text) returns boolean language sql stable as $$select false$$;
    create table acct_accounts(id uuid primary key,kos_id uuid,sys_key text);
    create table acct_entries(id uuid primary key,kos_id uuid,entry_date date,source_type text,source_id uuid,kind text);
    create table acct_lines(id bigint generated always as identity,entry_id uuid,kos_id uuid,account_id uuid,debit numeric,credit numeric);
    create table contacts(id uuid primary key,kos_id uuid,kind text,balance numeric);
    create table sales(id uuid primary key,kos_id uuid,contact_id uuid);
    create table purchases(id uuid primary key,kos_id uuid,contact_id uuid);
    create table sale_returns(id uuid primary key,kos_id uuid,contact_id uuid);
    create table purchase_returns(id uuid primary key,kos_id uuid,contact_id uuid);
    create table supplier_invoices(id uuid primary key,kos_id uuid,contact_id uuid);
    create table debt_payments(id uuid primary key,kos_id uuid,contact_id uuid);
    create table stock_moves(id uuid primary key,kos_id uuid,product_id uuid);
    create table products(id uuid primary key,kos_id uuid,consign_contact_id uuid);
    create table projection(kos_id uuid,source_type text,source_id uuid,src_date date,sys_key text,amount numeric);
    create table open_docs(kos_id uuid,sys_key text,contact_id uuid,document_date date,open_amount numeric);
    create function acct_desired(uuid) returns table(source_type text,source_id uuid,src_date date,sys_key text,amount numeric)
      language sql stable as $$select source_type,source_id,src_date,sys_key,amount from public.projection where kos_id=$1$$;
    create function contact_balance(uuid) returns numeric language sql stable
      as $$select balance from public.contacts where id=$1$$;
    create function receivable_open(uuid) returns table(contact_id uuid,sale_date date,open_amount numeric)
      language sql stable as $$select contact_id,document_date,open_amount from public.open_docs where kos_id=$1 and sys_key='piutang'$$;
    create function payable_open(uuid) returns table(contact_id uuid,doc_date date,open_amount numeric)
      language sql stable as $$select contact_id,document_date,open_amount from public.open_docs where kos_id=$1 and sys_key='utang'$$;
    create function acct_sync_internal(uuid) returns int language plpgsql
      as $$begin raise exception 'MUST NOT POST'; end$$;
    create function aging_report(uuid,text,int[]) returns jsonb language plpgsql
      as $$begin raise exception 'MUST NOT FETCH PRIVATE PARTY RECORDS'; end$$;
    insert into kos values ('${k}',null,'retail'),('${other}',null,'retail'),('${edu}',null,'kustom');
    insert into branches values ('${branch}','${k}');
    insert into acct_accounts values ('${uid(100)}','${k}','piutang'),('${uid(101)}','${k}','utang');
  `);
  const scopes=file('supabase','migrations','20261209124003_finance_workspace.sql');
  await db.exec(scopes.slice(0,scopes.indexOf('create function prasara_private.finance_journal_rows')));
  await db.exec(file('supabase','proposals','accounting_core_subledger.sql'));
  const read=async(tenant=k,date=null,location=null)=>
    (await db.query('select finance_accounting_subledger($1,$2,$3) v',[tenant,date,location])).rows[0].v;
  const initial=await read();
  assert.equal(initial.ar.status,'no_evidence');
  assert.equal(initial.ar.gl_balance,null);
  assert.equal(initial.ap.subledger_balance,null);
  assert.equal((await read(k,'2025-03-01')).ar.status,'historical_unavailable');
  assert.equal((await read(k,null,branch)).ap.status,'branch_unavailable');
  assert.equal((await read(edu)).ar.status,'scope_unavailable');
  await assert.rejects(read(other),/Tidak punya akses/);
  await assert.rejects(read(k,null,uid(71)),/Lokasi tidak tersedia/);
  await db.exec("select set_config('test.auth','off',false)");
  await assert.rejects(read(),/Tidak punya akses/);
  await db.exec("select set_config('test.auth','on',false)");
  await db.exec(`
    insert into contacts values ('${ar}','${k}','pelanggan',80),('${ap}','${k}','supplier',150);
    insert into sales values ('${sale}','${k}','${ar}');
    insert into purchases values ('${buy}','${k}','${ap}');
    insert into debt_payments values ('${pay}','${k}','${ar}');
    insert into purchase_returns values ('${offset}','${k}','${ap}');
    insert into open_docs values ('${k}','piutang','${ar}',${today},80),('${k}','utang','${ap}',${today},150),
      ('${other}','piutang','${ar}',${today},5000);
    insert into projection values
      ('${k}','sale','${sale}',${today},'piutang',100),
      ('${k}','debt_payment','${pay}',${today},'piutang',-20),
      ('${k}','purchase','${buy}',${today},'utang',-200),
      ('${k}','purchase_return','${offset}',${today},'utang',50);
  `);
  const withoutPosting=await read();
  assert.equal(withoutPosting.ar.status,'incomplete');
  assert.equal(withoutPosting.ar.source_gaps,2);
  assert.equal(withoutPosting.ar.gl_balance,null);
  assert.equal(withoutPosting.ap.subledger_balance,150);
  const seedPosting=`insert into acct_entries(id,kos_id,entry_date,source_type,source_id,kind)
    select gen_random_uuid(),kos_id,src_date,source_type,source_id,'posting' from projection where kos_id='${k}';
    insert into acct_lines(entry_id,kos_id,account_id,debit,credit)
    select e.id,e.kos_id,a.id,greatest(p.amount,0),greatest(-p.amount,0)
    from projection p join acct_entries e on p.source_type=e.source_type and p.source_id=e.source_id and p.kos_id=e.kos_id
    join acct_accounts a on p.sys_key=a.sys_key and p.kos_id=a.kos_id;`;
  await db.exec(seedPosting);
  await db.exec('begin read only');
  const result=await read();
  await db.exec('rollback');
  assert.equal(result.ar.status,'matched_total');
  assert.equal(result.ar.subledger_balance,80);
  assert.equal(result.ar.gl_balance,80);
  assert.equal(result.ar.difference,0);
  assert.equal(result.ap.status,'matched_total');
  assert.equal(result.ap.gl_balance,150);
  assert.equal(result.ap.documents,1);
  assert.equal(result.ap.source_gaps,0);
  assert.equal(JSON.stringify(result).includes(ar),false);
  assert.equal((await db.query('select count(*)::int n from acct_entries')).rows[0].n,4);
  // Even when total matches, wrong per-source values cannot be passed as matched.
  await db.exec(`update acct_lines l set debit=l.debit+1
    from acct_entries e where e.id=l.entry_id and e.source_id='${sale}';
    update acct_lines l set credit=l.credit+1
    from acct_entries e where e.id=l.entry_id and e.source_id='${pay}';`);
  const masked=await read();
  assert.equal(masked.ar.difference,0);
  assert.equal(masked.ar.source_gaps,2);
  assert.equal(masked.ar.status,'incomplete');
  await db.exec(`update acct_lines l set debit=l.debit-1
    from acct_entries e where e.id=l.entry_id and e.source_id='${sale}';
    update acct_lines l set credit=l.credit-1
    from acct_entries e where e.id=l.entry_id and e.source_id='${pay}';`);
  await db.exec(`update projection set src_date=${today}+1 where source_id='${pay}'`);
  const future=await read();
  assert.equal(future.ar.status,'incomplete');
  assert.equal(future.ar.unsafe_dates,1);
  assert.equal(future.ar.open_amount,null);
  assert.equal(future.ar.subledger_balance,null);
  assert.equal(future.ar.difference,null);
  await db.exec(`update projection set src_date=${today} where source_id='${pay}'`);
  // Historical/branch scoping can't be bypassed by omitting p_branch.
  await db.exec(`insert into member_locations values ('${k}','${uid(90)}','${branch}',true)`);
  assert.equal((await read()).ar.status,'branch_unavailable');
  await db.exec('delete from member_locations');
  // A current FIFO row belonging to the wrong tenant is excluded, never returned as data.
  await db.exec(`insert into contacts values ('${invalid}','${other}','pelanggan',2000);
    insert into open_docs values ('${k}','piutang','${invalid}',${today},2000);`);
  const unsafe=await read();
  assert.equal(unsafe.ar.open_amount,80);
  assert.equal(unsafe.ar.subledger_balance,null);
  assert.equal(unsafe.ar.difference,null);
  assert.equal(unsafe.ar.unsafe_docs,1);
  assert.equal(unsafe.ar.status,'incomplete');
  await db.exec(`delete from open_docs where contact_id='${invalid}'`);
  // Credits exceeding open documents remain a separate, signed counter-balance.
  await db.exec(`update contacts set balance=-10 where id='${ar}';
    delete from open_docs where kos_id='${k}' and contact_id='${ar}';
    update projection set amount=-110 where source_id='${pay}';
    update acct_lines l set credit=110 from acct_entries e
    where e.id=l.entry_id and e.source_id='${pay}';`);
  const credit=await read();
  assert.equal(credit.ar.open_amount,0);
  assert.equal(credit.ar.overpayment,10);
  assert.equal(credit.ar.gl_balance,-10);
  assert.equal(credit.ar.status,'matched_total');
  const acl=(await db.query(`select has_function_privilege('anon','finance_accounting_subledger(uuid,date,uuid)','EXECUTE') as anon,
    has_function_privilege('authenticated','finance_accounting_subledger(uuid,date,uuid)','EXECUTE') as authed`)).rows[0];
  assert.deepEqual(acl,{anon:false,authed:true});
});
