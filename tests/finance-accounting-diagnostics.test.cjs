// Run with PGLITE_MODULE set to the standalone PGlite CJS entry if needed.
const {PGlite}=require(process.env.PGLITE_MODULE||'@electric-sql/pglite');
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync,readdirSync}=require('node:fs');
const {join}=require('node:path');
const migrations=join(__dirname,'..','supabase','migrations');
const migration=n=>readFileSync(join(migrations,readdirSync(migrations).find(x=>x.endsWith(n))??n),'utf8');
const uid=n=>'00000000-0000-0000-0000-'+String(n).padStart(12,'0');
const k=uid(1),out=uid(2),a=uid(3),b=uid(4);

test('accounting diagnostics find only evidence source rows, never post and isolate branches',async t=>{
  const db=new PGlite();
  t.after(()=>db.close());
  await db.exec(`
    create role anon;create role authenticated;
    create schema auth;create schema prasara_private;
    create function auth.uid() returns uuid language sql stable as $$select case when current_setting('test.auth',true)='no' then null else '${uid(900)}'::uuid end$$;
    create table kos(id uuid primary key,suspended_at timestamp);
    create table branches(id uuid,kos_id uuid);
    create table member_locations(kos_id uuid,user_id uuid,branch_id uuid,locked boolean);
    create table acct_accounts(id uuid,kos_id uuid,code text,name text,type text,sys_key text);
    create table prasara_private.journal_requests(kos_id uuid,kind text,posted_id uuid,status text,original_id uuid);
    create table acct_entries(id uuid,kos_id uuid,entry_date date,number text,kind text,source_type text,source_id uuid,description text);
    create table acct_lines(id bigint,entry_id uuid,kos_id uuid,account_id uuid,debit numeric,credit numeric);
    create table acct_periods(kos_id uuid,month date,closed_at timestamptz);
    create table sales(id uuid,kos_id uuid,sale_date date,number text,status text,branch_id uuid,total numeric,cost_total numeric);
    create table sale_lines(sale_id uuid,kos_id uuid,cost numeric,line_total numeric);
    create table fixed_assets(id uuid,kos_id uuid,source text,expense_id uuid,branch_id uuid);
    create table payments(id uuid,kos_id uuid,status text,paid_at date);
    create table bank_recons(id uuid,kos_id uuid,month date,status text,statement_balance numeric);
    create table bank_recon_marks(line_id bigint,recon_id uuid,kos_id uuid);
    create function member_in(text,uuid) returns boolean language sql stable as $$select $2='${k}'::uuid$$;
    create function member_can(uuid,text) returns boolean language sql stable as $$select false$$;
    create function asset_dep_rows(uuid) returns table(dep_id uuid,asset_id uuid) language sql stable as $$select null::uuid,null::uuid where false$$;
    create function acct_line_branch(text,uuid) returns uuid language sql stable as $$select case when $1='sale' then (select branch_id from sales where id=$2) else $2 end$$;
    create function biz_fin_class(text,text) returns text language sql immutable as $$select case when $2 in ('bank','kas') then 'kas' else $2 end$$;
    create function plan_has(uuid,text) returns boolean language sql stable as $$select current_setting('test.plan',true) is distinct from 'no'$$;
    create function acct_sync_internal(uuid) returns int language plpgsql as $$begin raise exception 'MUST NOT POST'; end$$;
    create function bank_recon_get(uuid,date) returns jsonb language plpgsql as $$begin raise exception 'MUST NOT USE WRITING READ'; end$$;
    insert into kos values ('${k}',null),('${out}',null);
    insert into branches values ('${a}','${k}'),('${b}','${k}');
    insert into acct_accounts values
      ('${uid(10)}','${k}','1001','Kas','aset','kas'),
      ('${uid(11)}','${k}','1002','Bank','aset','bank'),
      ('${uid(12)}','${k}','4001','Penjualan','pendapatan','penjualan');
  `);
  await db.exec(migration('20261209124003_finance_workspace.sql').split('create function prasara_private.finance_period(')[0]);
  await db.exec(migration('20261209135229_finance_statement_validation.sql'));
  await db.exec(migration('_finance_accounting_diagnostics.sql'));
  await db.exec('alter table acct_accounts add column active boolean default true; alter table acct_lines add column memo text');
  await db.exec(migration('_finance_accounting_center_read.sql'));
  const read=async(branch=null,tenant=k,from='2025-01-01',to='2025-01-31')=>
    (await db.query('select finance_accounting_diagnostics($1,$2,$3,$4) d',[tenant,from,to,branch])).rows[0].d;
  const item=(d,key)=>d.items.find(i=>i.key===key);
  const sale=async(n,branch,status,total,cost=0,business=k)=>
    db.query("insert into sales values ($1,$2,'2025-01-07',$3,$4,$5,$6,$7)",[uid(n),business,'S'+n,status,branch,total,cost]);
  const entry=async(n,sid,kind,date,lines,source='sale')=>{
    await db.query("insert into acct_entries values ($1,$2,$3,$4,$5,$6,$7,'DO NOT DISCLOSE')",
      [uid(n),k,date,'J'+n,kind,source,sid]);
    for(const [line,acct,dr,cr] of lines)
      await db.query('insert into acct_lines(id,entry_id,kos_id,account_id,debit,credit) values ($1,$2,$3,$4,$5,$6)',[line,uid(n),k,uid(acct),dr,cr]);
  };
  assert.equal((await read()).coverage.bank_status,'no_evidence');
  for (let n=100;n<111;n++) await sale(n,a,'selesai',50);
  await sale(111,a,'batal',1000);
  await sale(112,a,'selesai',0);
  await sale(113,a,'selesai',40);
  await sale(114,b,'selesai',40);
  await sale(115,a,'selesai',40,0,out);
  await sale(116,a,'selesai',40);
  await sale(117,a,'selesai',0,25);
  await sale(118,a,'selesai',500);
  await sale(119,a,'selesai',500);
  await db.query('insert into sale_lines values ($1,$2,0,10),($1,$2,0,40)',[uid(100),k]);
  // An existing posting, booked later because the original month was closed, is not missing.
  await entry(301,uid(113),'posting','2025-02-01',[[1,10,40,0],[2,12,0,40]]);
  await entry(302,uid(116),'posting','2025-01-04',[[3,11,40,0],[4,12,0,40]]);
  await entry(303,uid(116),'koreksi','2025-01-06',[[5,11,10,0],[6,12,0,10]]);
  await entry(304,uid(117),'posting','2025-01-06',[[7,10,40,0],[8,12,0,39]]);
  await entry(305,uid(117),'posting','2025-01-08',[[9,10,40,0],[10,12,0,41]]);
  await entry(306,null,'manual','2025-01-08',[],'manual');
  // Neither a finalized sale with only an empty posting nor an unposted cost-only sale is silently skipped.
  await entry(307,uid(118),'posting','2025-01-08',[]);
  await db.query("insert into bank_recons values ($1,$2,'2025-01-01','selesai',44)",[uid(800),k]);
  await db.query('insert into bank_recon_marks values (3,$1,$2)',[uid(800),k]);
  const all=await read();
  assert.equal(item(all,'unbalanced_journal').count,4);
  assert.equal(item(all,'duplicate_posting').count,1);
  assert.equal(item(all,'missing_cost').count,1); // Two lines, one affected transaction.
  assert.equal(item(all,'missing_cost').anchors[0].lines,2);
  assert.equal(item(all,'missing_pos_journal').count,14);
  assert.equal(item(all,'missing_pos_journal').anchors.length,10);
  assert.equal(item(all,'bank_reconciliation').anchors[0].difference,4);
  assert.equal(item(all,'bank_reconciliation').href,'/pembukuan?tab=bank&bulan=2025-01');
  assert.equal(all.coverage.validation_status,'review_needed');
  assert.ok(!JSON.stringify(all).includes('DO NOT DISCLOSE'));
  const loc=await read(b);
  assert.equal(loc.coverage.bank_status,'business_only');
  assert.equal(item(loc,'missing_pos_journal').count,1);
  assert.equal(item(loc,'missing_pos_journal').anchors[0].href,'/struk/'+uid(114));
  assert.equal(item(loc,'location_coverage').count,null);
  assert.ok(!item(loc,'bank_reconciliation'));
  assert.ok(!item(loc,'unbalanced_journal'));
  assert.ok(!item(loc,'missing_cost'));
  const trailing=await read(null,k,'2025-01-01','2025-01-15');
  assert.equal(trailing.coverage.bank_status,'no_evidence');
  await db.query('update bank_recons set statement_balance=40 where id=$1',[uid(800)]);
  assert.ok(!item(await read(),'bank_reconciliation'));
  await db.exec('delete from bank_recon_marks; delete from bank_recons');
  assert.equal(item(await read(),'bank_reconciliation').anchors[0].reconciliation_status,'belum_dicatat');
  await db.query('insert into member_locations values ($1,$2,$3,true)',[k,uid(900),b]);
  assert.equal((await read()).branch_id,b);
  await assert.rejects(read(a),{code:'42501'});
  await assert.rejects(read(null,out),{code:'42501'});
  await db.exec("set test.plan='no'; set role authenticated");
  assert.equal((await read()).coverage.validation_status,'not_entitled');
  await db.exec("set test.auth='no'");
  await assert.rejects(read(),{code:'42501'});
  await db.exec("reset role; set role anon");
  await assert.rejects(read(),{code:'42501'});
  await db.exec('reset role; reset test.auth; reset test.plan; delete from member_locations;');
  const lookup=async(view,filter=null,code=null,branch=null,tenant=k)=>
    (await db.query("select finance_accounting_read($1,'2025-01-01','2025-01-31',$2,$3,$4,$5,0) r",[tenant,branch,view,filter,code])).rows[0].r;
  await entry(901,null,'manual','2025-01-20',[[901,10,12,0],[902,12,0,12]],'manual');
  await db.query("insert into prasara_private.journal_requests values ($1,'adjustment',$2,'posted',null)",[k,uid(901)]);
  const adjustment=await lookup('journal','adjustment');
  assert.equal(adjustment.rows.length,1); assert.equal(adjustment.rows[0].number,'J901');
  assert.equal(adjustment.rows[0].debit,12);
  const details=await lookup('entry',null,uid(901));
  assert.equal(details.rows.length,2); assert.equal(details.entry.category,'adjustment');
  assert.equal((await lookup('entry',null,uid(901),b)).entry,null);
  const ledger=await lookup('ledger',null,'1001');
  assert.equal((await lookup('ledger')).account.code,'1001');
  assert.equal(ledger.opening,0); assert.equal(ledger.rows.at(-1).balance,92); assert.equal(ledger.closing,92);
  const after=await lookup('trial','after'), before=await lookup('trial','before');
  assert.equal(after.totals.debit-before.totals.debit,12);
  assert.equal(after.totals.credit-before.totals.credit,12);
  assert.equal(after.totals.difference,0);
  assert.equal((await lookup('trial','after',null,b)).totals,null);
  await assert.rejects(lookup('journal',null,null,null,out),{code:'42501'});
});
