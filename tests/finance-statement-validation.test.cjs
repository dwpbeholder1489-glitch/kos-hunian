// Run with PGLITE_MODULE pointing to the standalone PGlite CJS module if needed.
const { PGlite } = require(process.env.PGLITE_MODULE || '@electric-sql/pglite');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');

const migrations = join(__dirname,'..','supabase','migrations');
const K = '00000000-0000-0000-0000-000000000001';
const OTHER = '00000000-0000-0000-0000-000000000002';
const BR = '00000000-0000-0000-0000-000000000003';
const BR2 = '00000000-0000-0000-0000-000000000004';
const uid = n => '00000000-0000-0000-0000-' + String(n).padStart(12,'0');
const by = (r,k) => r.checks.find(x=>x.key===k).status;

test('posted statements reconcile and cannot pass with missing, corrupt, unsafe or denied coverage', async t => {
  const db = new PGlite();
  t.after(()=>db.close());
  await db.exec(`
    create role authenticated; create role anon;
    create schema auth; create schema prasara_private;
    create function auth.uid() returns uuid language sql stable as $$ select '${uid(999)}'::uuid $$;
    create table kos(id uuid primary key,suspended_at timestamp);
    create table branches(id uuid,kos_id uuid);
    create table member_locations(kos_id uuid,user_id uuid,branch_id uuid,locked boolean);
    create table fixed_assets(id uuid,kos_id uuid,expense_id uuid,source text,branch_id uuid);
    create table acct_entries(id uuid,kos_id uuid,entry_date date,number text,kind text,source_type text,source_id uuid,description text);
    create table acct_lines(id bigserial,entry_id uuid,kos_id uuid,account_id uuid,debit numeric,credit numeric);
    create table acct_accounts(id uuid,kos_id uuid,code text,name text,type text,sys_key text);
    create table acct_periods(kos_id uuid,month date,closed_at timestamptz);
    create table sales(id uuid,kos_id uuid,status text,sale_date date,branch_id uuid);
    create table sale_lines(sale_id uuid,kos_id uuid,cost numeric,line_total numeric);
    create table payments(id uuid,kos_id uuid,status text,paid_at date);
    create function member_in(text,uuid) returns boolean language sql stable as $$select $2='${K}'::uuid$$;
    create function member_can(uuid,text) returns boolean language sql stable as $$select false$$;
    create function asset_dep_rows(uuid) returns table(dep_id uuid,asset_id uuid) language sql stable as $$select null::uuid,null::uuid where false$$;
    create function acct_line_branch(text,uuid) returns uuid language sql stable as $$select $2$$;
    create function biz_fin_class(text,text) returns text language sql immutable as $$select case when $2 in ('bank','kas') then 'kas' else $2 end$$;
    create function plan_has(uuid,text) returns boolean language sql stable as $$select coalesce(nullif(current_setting('test.plan',true),''),'yes')='yes'$$;
    insert into kos values ('${K}',null),('${OTHER}',null);
    insert into branches values ('${BR}','${K}'),('${BR2}','${K}');
    insert into acct_accounts values
      ('${uid(101)}','${K}','101','Kas','aset','kas'),
      ('${uid(102)}','${K}','102','Pembukaan','ekuitas','saldo_awal'),
      ('${uid(103)}','${K}','103','Modal','ekuitas','modal'),
      ('${uid(104)}','${K}','104','Prive','ekuitas','prive'),
      ('${uid(105)}','${K}','105','Penjualan','pendapatan','pendapatan'),
      ('${uid(106)}','${K}','106','Beban','beban','beban'),
      ('${uid(107)}','${K}','107','Aset lainnya','aset','custom'),
      ('${uid(108)}','${K}','108','Bank','aset','bank');
  `);
  const existing=readFileSync(join(migrations,'20261209124003_finance_workspace.sql'),'utf8');
  await db.exec(existing.split('create function prasara_private.finance_period(')[0]);
  await db.exec(readFileSync(join(migrations,'20261209134425_finance_statement_validation.sql'),'utf8'));
  await db.exec(readFileSync(join(migrations,'20261209134431_finance_statement_account_sources.sql'),'utf8'));
  const evidence = async (scope,account=null,from='2026-01-01',to='2026-01-31',branch=null,business=K) =>
    (await db.query('select public.finance_statement_account_rows($1,$2,$3,$4,$5,$6,25,0) r',[business,from,to,branch,scope,account])).rows[0].r;
  const report = async (from='2026-01-01',to='2026-01-31',branch=null,business=K) =>
    (await db.query('select public.finance_statement_validation($1,$2,$3,$4) r',[business,from,to,branch])).rows[0].r;
  const record = async (i,date,lines,branch=BR) => {
    await db.query("insert into acct_entries values ($1,$2,$3,$4,'posting','fixture',$5,null)",[uid(i),K,date,'J'+i,branch]);
    for(const [account,debit,credit] of lines) {
      await db.query('insert into acct_lines(entry_id,kos_id,account_id,debit,credit) values ($1,$2,$3,$4,$5)',
        [uid(i),K,uid(account),debit,credit]);
    }
  };
  const empty=await report();
  assert.equal(empty.ready,false);
  assert.equal(by(empty,'journal_balance'),'unavailable');
  assert.equal(empty.reconciliation.cash,null);
  await db.exec('set role authenticated');
  await assert.rejects(report(undefined,undefined,null,OTHER),{code:'42501'});
  await assert.rejects(report('2026-02-01','2026-01-31'),{code:'22023'});
  await db.exec("set test.plan='no'");
  await assert.rejects(report(),{code:'42501'});
  await db.exec("reset test.plan; reset role; set role anon");
  await assert.rejects(report(),{code:'42501'});
  await db.exec('reset role');

  await record(10,'2026-01-01',[[101,100,0],[102,0,100]]);
  await record(11,'2026-01-12',[[101,40,0],[105,0,40]]);
  await record(12,'2026-01-12',[[106,20,0],[101,0,20]]);
  await record(13,'2026-01-12',[[101,10,0],[103,0,10]]);
  await record(14,'2026-01-12',[[104,5,0],[101,0,5]]);
  await record(15,'2026-01-12',[[108,25,0],[101,0,25]]);
  const incomeSources=await evidence('income','105');
  assert.equal(incomeSources.rows.length,1);
  assert.equal(incomeSources.rows[0].amount,40);
  assert.equal(incomeSources.rows[0].number,'J11');
  assert.equal((await evidence('flow_equity','103')).rows[0].amount,10);
  assert.equal((await evidence('opening_cash_entries')).rows[0].amount,100);
  const opening=await evidence('opening_cash',null,'2026-02-01','2026-02-28');
  assert.equal(opening.rows.reduce((a,x)=>a+x.amount,0),125);
  assert.equal((await evidence('income','105',undefined,undefined,BR2)).rows.length,0);
  await db.exec('set role authenticated');
  await assert.rejects(evidence('balance','101',undefined,undefined,null,OTHER),{code:'42501'});
  await db.exec('reset role; set role anon');
  await assert.rejects(evidence('balance','101'),{code:'42501'});
  await db.exec('reset role');
  const open=await report();
  assert.equal(open.ready,true);
  assert.equal(open.closed,false);
  assert.equal(by(open,'close_status'),'unavailable');
  assert.deepEqual(open.reconciliation.cash,{
    opening:0,opening_entries:100,operating:20,investing:0,financing:5,unclassified:0,
    unclassified_absolute:0,closing:125,expected:125,difference:0
  });
  assert.deepEqual(open.reconciliation.equity,{
    opening:0,opening_entries:100,contributions:10,withdrawals:5,other:0,net_income:20,closing:125,expected:125,difference:0
  });
  assert.equal((await report('2026-01-02')).ready,false);
  await db.query("insert into acct_periods values ($1,'2026-01-01',now())",[K]);
  assert.equal((await report()).closed,true);
  await db.query("insert into payments values ($1,$2,'menunggu','2026-01-20')",[BR2,K]);
  const blocked=await report();
  assert.equal(blocked.closed,true); // Actual lock remains independent of report readiness.
  assert.equal(blocked.ready,false);
  assert.equal(by(blocked,'close_status'),'fail');
  assert.equal((await report(undefined,undefined,BR)).ready,true);
  await db.exec('delete from payments');
  await db.query("insert into sales values ($1,$2,'selesai','2026-01-20',$3)",[uid(801),K,BR]);
  await db.query("insert into sale_lines values ($1,$2,0,500)",[uid(801),K]);
  const noCost=await report();
  assert.equal(noCost.ready,false);
  assert.equal(by(noCost,'equity_rollforward'),'fail');
  await db.exec('delete from sale_lines');
  await db.query('insert into member_locations values ($1,$2,$3,true)',[K,uid(999),BR]);
  assert.equal((await report()).branch_id,BR);
  await assert.rejects(report(undefined,undefined,BR2),{code:'42501'});
  await db.exec('delete from member_locations');
  assert.equal((await report(undefined,undefined,BR2)).ready,false);
  await record(16,'2026-02-10',[[107,10,0],[101,0,10]]);
  await record(17,'2026-02-12',[[101,8,0],[107,0,8]]);
  const unknown=await report('2026-02-01','2026-02-28');
  assert.equal(by(unknown,'cash_rollforward'),'fail');
  assert.equal(by(unknown,'opening_continuity'),'pass');
  assert.equal(unknown.reconciliation.cash.unclassified_absolute,18);
  assert.equal(unknown.reconciliation.cash.opening,125);
  await record(18,'2026-02-15',[[101,20,0],[102,0,20]]);
  assert.equal(by(await report('2026-02-01','2026-02-28'),'opening_continuity'),'fail');
  await record(19,'2026-02-20',[[101,30,0],[105,0,29]]);
  await record(20,'2026-02-21',[[101,9,0],[105,0,10]]);
  await record(21,'2026-02-22',[]);
  const broken=await report('2026-02-01','2026-02-28');
  assert.equal(broken.reconciliation.balance.difference,0);
  assert.equal(broken.ready,false);
  const bad=broken.checks.find(c=>c.key==='journal_balance');
  assert.equal(bad.status,'fail');
  assert.equal(bad.difference,2);
  assert.equal(bad.audit.length,3);
  await record(22,'2026-01-20',[[101,2,0],[105,0,2]],null);
  const scoped=await report(undefined,undefined,BR);
  assert.equal(scoped.ready,false);
  assert.equal(scoped.reconciliation.cash,null);
});
