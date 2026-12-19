// Uses unchanged source SELECTs from the repo in a synthetic disposable database.
// Never queries Supabase and does not load a production backup.
const {PGlite}=require(process.env.PGLITE_MODULE||'@electric-sql/pglite');
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync,readdirSync}=require('node:fs');
const {join}=require('node:path');
const base=join(__dirname,'..','supabase');
function migration(suffix) {
 const path=join(base,'migrations');
 const [name]=readdirSync(path).filter(s=>s.endsWith(suffix));
 assert.ok(name,suffix);
 return readFileSync(join(path,name),'utf8');
}
function block(source,start,end) {
 const a=source.indexOf(start),b=source.indexOf(end,a+start.length);
 assert.ok(a>=0&&b>a,'journal source projection changed: '+start);
 return source.slice(a,b);
}
const ledgerSql=migration('_pembukuan.sql');
const assetsSql=migration('_aset_tetap.sql');
const eduSql=migration('_education_billing.sql');
const hardened=readFileSync(join(base,'proposals','accounting_posting_integrity.sql'),'utf8');
const assetFns=block(assetsSql,'create or replace function public.asset_dep_rows','-- ---------- Akun & jurnal');
const assetProjection=block(assetsSql,"select 'asset_open'",';$x$);');
const eduProjection=block(eduSql,"select 'edu_invoice'","  union all\n  select 'bb_record'");
const capexProjection=block(ledgerSql,"select 'expense'","  union all\n  select 'cash_entry'");
const k='00000000-0000-0000-0000-000000000001',other='00000000-0000-0000-0000-000000000002';
const own='00000000-0000-0000-0000-000000000010',bought='00000000-0000-0000-0000-000000000011',capex='00000000-0000-0000-0000-000000000012';
const bill='00000000-0000-0000-0000-000000000013',pmt='00000000-0000-0000-0000-000000000014',future='00000000-0000-0000-0000-000000000015',outsider='00000000-0000-0000-0000-000000000016';
const june='2025-06-01';
const financeJournalReads=block(migration('_finance_workspace.sql'),'create function prasara_private.finance_journal_rows','create function prasara_private.finance_period');
const financePeriod=block(migration('_finance_overview_ranges.sql'),'create or replace function prasara_private.finance_period','create function public.finance_workspace_overview');
const accountClassifier=block(migration('_pinjaman_bunga.sql'),'create or replace function public.biz_fin_class',"select public._prasara_patch('public.biz_financials");
const main=block(ledgerSql,'create or replace function public.acct_period_closed','-- Posting engine:');
async function setup(t) {
 const db=new PGlite();
 t.after(()=>db.close());
 await db.exec(`
  create role anon; create role authenticated; create schema prasara_private;
  create table sale_lines(sale_id uuid,kos_id uuid,cost numeric,line_total numeric);
  create function acct_line_branch(text,uuid) returns uuid language sql stable as $$select null::uuid$$;
  create table kos(id uuid primary key,closed_at timestamptz);
  insert into kos(id) values('${k}'),('${other}');
  create table fixed_assets(id uuid primary key,kos_id uuid,name text,source text,start_date date,cost numeric,salvage numeric,
    life_months int,status text,disposed_date date,disposal_kind text,disposal_amount numeric,disposal_account text,expense_id uuid,branch_id uuid);
  create table expenses(id uuid primary key,kos_id uuid,date date,description text,kind text,amount numeric,account text,category_id uuid);
  create table expense_categories(id uuid primary key,name text);
  create table bb_records(id uuid primary key,number text,archived_at timestamptz);
  create table edu_bill_profiles(bill_id uuid primary key,kos_id uuid,issue_on date,amount numeric);
  create table cash_entries(id uuid primary key,kos_id uuid,date date,description text,amount numeric,account text);
  create table edu_bill_payments(cash_id uuid primary key);
  create function member_can(uuid,text) returns boolean language sql stable as $$select true$$;
  create function actor_email() returns text language sql stable as $$select 'fixture@example.invalid'::text$$;
  `);
 await db.exec(block(ledgerSql,'-- Pembukuan','create or replace function public.acct_desired'));
 await db.exec(assetFns+main);
 await db.exec(`create function public.acct_desired(p_kos uuid)
  returns table(source_type text,source_id uuid,src_date date,descr text,sys_key text,amount numeric)
  language sql stable as $$${assetProjection} union all ${eduProjection} union all ${capexProjection}$$;`);
 await db.exec(hardened+accountClassifier+financeJournalReads+financePeriod);
 await db.query('select acct_ensure($1)',[k]);
 await db.exec(`insert into acct_accounts(kos_id,code,name,type,sys_key) values
  ('${k}','1-2900','Akumulasi penyusutan aset','aset','akum_penyusutan'),
  ('${k}','6-2000','Beban penyusutan','beban','beban_penyusutan'),
  ('${k}','1-1310','Piutang pelanggan jasa','aset','piutang_jasa'),
  ('${k}','4-3000','Pendapatan jasa','pendapatan','pendapatan_jasa');`);
 return db;
}
const report=async(db,from,to)=>(await db.query(
 'select prasara_private.finance_period($1,$2,$3,null,true,true) as data',[k,from,to]
)).rows[0].data;
const sync=async db=>(await db.query('select acct_sync_internal($1) n',[k])).rows[0].n;
async function amounts(db,source,id=null) {
 return Object.fromEntries((await db.query(`select a.sys_key,sum(l.debit-l.credit)::text as amount from acct_entries e
  join acct_lines l on l.entry_id=e.id join acct_accounts a on a.id=l.account_id
  where e.source_type=$1 and ($2::uuid is null or e.source_id=$2) group by a.sys_key`,[source,id])).rows.map(({sys_key,amount})=>[sys_key,Number(amount)]));
}
async function balanced(db){
 const x=await db.query(`select e.id from acct_entries e left join acct_lines l on l.entry_id=e.id group by e.id
  having count(l.id)<2 or sum(l.debit) is distinct from sum(l.credit)`);
 assert.deepEqual(x.rows,[]);
}
test('actual asset source legs: initial asset, capex once, depreciation rounding, and disposal',async t=>{
 const db=await setup(t);
 await db.exec(`insert into fixed_assets values
 ('${own}','${k}','Rak lama','awal','${june}',1000,0,3,'dilepas','2025-09-15','dijual',350,'bank'),
 ('${bought}','${k}','Aset dibeli','beli','${june}',750,0,null,'aktif',null,null,null,null),
 ('${outsider}','${other}','Aset lain','awal','${june}',900,0,null,'aktif',null,null,null,null);
 insert into expenses values ('${capex}','${k}','${june}','Aset dibeli','modal',750,'kas');
 update fixed_assets set expense_id='${capex}' where id='${bought}';`);
 const dr=(await db.query('select amount::text from asset_dep_rows($1) order by period',[k])).rows;
 assert.deepEqual(dr.map(x=>x.amount),['333.33','333.34','333.33']);
 assert.equal(await sync(db),6);
 assert.equal(await sync(db),0);
 assert.deepEqual(await amounts(db,'asset_open'),{aset_tetap:1000,saldo_awal:-1000});
 assert.deepEqual(await amounts(db,'expense',capex),{aset_tetap:750,kas:-750});
 assert.deepEqual(await amounts(db,'asset_dep'),{akum_penyusutan:-1000,beban_penyusutan:1000});
 assert.deepEqual(await amounts(db,'asset_disposal',own),{bank:350,akum_penyusutan:1000,aset_tetap:-1000,pendapatan_lain:-350});
 const r=await report(db,'2025-06-01','2025-09-30');
 assert.equal(r.depreciation,1000);
 assert.equal(r.net_income,-650);
 assert.equal(r.capex,750);
 assert.equal(r.investing_cash,-400);
 assert.equal(r.operating_cash,0);
 assert.equal(r.assets,r.liabilities+r.equity);
 assert.equal(r.statements.income.find(x=>x.sys_key==='beban_penyusutan').amount,1000);
 await balanced(db);
});

test('actual education source legs: invoice, partial settlement, no repeat revenue, future and other tenant excluded',async t=>{
 const db=await setup(t);
 await db.exec(`insert into bb_records values ('${bill}','EDU-001',null),('${future}','EDU-FUTURE',null),('${outsider}','EDU-OUT',null);
 insert into edu_bill_profiles values ('${bill}','${k}','2025-06-02',550.25),('${future}','${k}','2099-06-01',250),('${outsider}','${other}','2025-06-04',27);
 insert into cash_entries values ('${pmt}','${k}','2025-06-08','SPP sebagian',300.10,'bank');
 insert into edu_bill_payments values ('${pmt}');`);
 assert.equal(await sync(db),2);
 assert.equal(await sync(db),0);
 assert.deepEqual(await amounts(db,'edu_invoice'),{piutang_jasa:550.25,pendapatan_jasa:-550.25});
 assert.deepEqual(await amounts(db,'cash_entry',pmt),{bank:300.10,piutang_jasa:-300.10});
 const r=await report(db,'2025-06-01','2025-06-30');
 assert.equal(r.revenue,550.25);
 assert.equal(r.operating_cash,300.10);
 assert.equal(r.assets,550.25);
 assert.equal(r.statements.income.find(x=>x.sys_key==='pendapatan_jasa').amount,550.25);
 assert.equal(r.statements.balance.find(x=>x.sys_key==='piutang_jasa').amount,250.15);
 await db.exec(`update cash_entries set amount=350.10 where id='${pmt}';`);
 assert.equal(await sync(db),1);
 assert.equal(await sync(db),0);
 assert.deepEqual(await amounts(db,'cash_entry',pmt),{bank:350.10,piutang_jasa:-350.10});
 assert.deepEqual(await amounts(db,'edu_invoice'),{piutang_jasa:550.25,pendapatan_jasa:-550.25});
 await balanced(db);
});
