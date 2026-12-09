// Uses a disposable PostgreSQL-compatible PGlite database; never connects to Supabase.
const {PGlite}=require(process.env.PGLITE_MODULE||'@electric-sql/pglite');
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync,readdirSync}=require('node:fs');
const {join}=require('node:path');
const migrations=join(__dirname,'..','supabase','migrations');
const readMigration=suffix=>readFileSync(join(migrations,readdirSync(migrations).find(n=>n.endsWith(suffix))),'utf8');
const legacy=readMigration('_pembukuan.sql');
const hardened=readFileSync(join(__dirname,'..','supabase','proposals','accounting_posting_integrity.sql'),'utf8');
const k='00000000-0000-0000-0000-000000000001';
const source='00000000-0000-0000-0000-000000000011';

async function setup(t) {
  const db=new PGlite();
  t.after(()=>db.close());
  await db.exec(`
    create role anon;
    create role authenticated;
    create table kos (id uuid primary key,closed_at timestamptz);
    insert into kos(id) values ('${k}');
    create function member_can(uuid,text) returns boolean language sql stable as
      $$select current_setting('test.role',true) is distinct from 'denied'$$;
    create function plan_has(uuid,text) returns boolean language sql stable as
      $$select current_setting('test.plan',true) is distinct from 'denied'$$;
    create function actor_email() returns text language sql stable as $$ select 'fixture@example.invalid'::text $$;
    create table config_log_calls(action text);
    create function config_log(uuid,text,text,jsonb,jsonb,text,text,text) returns void language sql as
      $$insert into config_log_calls values($2)$$;
    create table desired_fixture(kos_id uuid,source_type text,source_id uuid,src_date date,descr text,sys_key text,amount numeric);
    create function acct_desired(uuid) returns table(source_type text,source_id uuid,src_date date,descr text,sys_key text,amount numeric)
      language sql stable as $$select source_type,source_id,src_date,descr,sys_key,amount from desired_fixture where kos_id=$1$$;
  `);
  await db.exec(legacy.slice(0,legacy.indexOf('create or replace function public.acct_desired')));
  const baseStart=legacy.indexOf('create or replace function public.acct_period_closed');
  const baseEnd=legacy.indexOf('-- Posting engine:',baseStart);
  await db.exec(legacy.slice(baseStart,baseEnd));
  await db.exec(hardened);
  return db;
}

const ledger=db=>db.query(`select e.kind,e.entry_date::text,l.debit::text,l.credit::text
  from acct_entries e join acct_lines l on l.entry_id=e.id order by e.created_at,e.number,l.id`).then(r=>r.rows);
const todaySql="(now() at time zone 'Asia/Jakarta')::date";
const past='2025-01-18';
const sourceLeg=(db,key,value,date=past)=>db.query("insert into desired_fixture values($1,'sale',$2,$3,'POS fixture',$4,$5)",[k,source,date,key,value]);
const sync=db=>db.query('select acct_sync_internal($1) as inserted',[k]).then(r=>r.rows[0].inserted);

test('manual exact-cent, role/plan, locked period, existing audit and legacy zero-row behavior',async t=>{
  const db=await setup(t);
  const manual=(lines,date='2025-01-18')=>db.query('select acct_manual($1,$2,$3,$4::jsonb) as number',[k,date,'Manual fixture',JSON.stringify(lines)]);
  await db.query('select acct_ensure($1)',[k]);
  const cash=(await db.query("select code from acct_accounts where sys_key='kas'")).rows[0].code;
  const sales=(await db.query("select code from acct_accounts where sys_key='penjualan'")).rows[0].code;
  const valid=[{code:cash,debit:100.01},{code:sales,credit:'100.010'}, {code:cash,debit:0}];
  await assert.rejects(manual([{code:cash,debit:'1.005'},{code:sales,credit:'1.004'},{code:sales,credit:'0.001'}]),/dua desimal/);
  await assert.rejects(manual([{code:cash,debit:'NaN'},{code:sales,credit:'NaN'}]),/dua desimal/);
  await assert.rejects(manual([{code:cash,debit:'1000000000000'},{code:sales,credit:'1000000000000'}]),/dua desimal/);
  assert.equal((await ledger(db)).length,0);
  await db.exec("select set_config('test.role','denied',false)");
  await assert.rejects(manual(valid),/hanya oleh pemilik/);
  await db.exec("select set_config('test.role','allowed',false),set_config('test.plan','denied',false)");
  await assert.rejects(manual(valid),/BATAS_PAKET/);
  await db.exec("select set_config('test.plan','allowed',false)");
  await db.query("select acct_period_set($1,'2025-02-01',true,'Close fixture')",[k]);
  await assert.rejects(manual(valid,'2025-02-01'),/sudah ditutup/);
  await assert.rejects(db.query("select acct_period_set($1,'2025-02-01',null,'Ambiguous action')",[k]),/tidak valid/);
  await db.query("select acct_period_set($1,'2025-02-01',false,'Reopen fixture')",[k]);
  const receipt=await manual(valid,'2025-02-01');
  assert.match(receipt.rows[0].number,/^JRN-2502-/);
  assert.deepEqual((await ledger(db)).map(x=>[x.debit,x.credit]),[['100.01','0.00'],['0.00','100.01']]);
  assert.deepEqual((await db.query('select action from config_log_calls')).rows.map(x=>x.action),['tutup_periode','buka_periode','jurnal_manual']);
});

test('sync is idempotent, preserves closed dates, uses today for subsequent deltas and late source dates',async t=>{
  const db=await setup(t);
  await sourceLeg(db,'kas','100.05');
  await sourceLeg(db,'penjualan','-100.05');
  assert.equal(await sync(db),1);
  assert.equal(await sync(db),0);
  await db.query("select acct_period_set($1,'2025-01-01',true,'Close fixture')",[k]);
  await db.query("update desired_fixture set amount=amount*1.2");
  assert.equal(await sync(db),1);
  const now=(await db.query(`select (${todaySql})::text as today`)).rows[0].today;
  assert.deepEqual(
    (await ledger(db)).map(x=>[x.kind,x.entry_date]).sort(),
    [['koreksi',now],['koreksi',now],['posting',past],['posting',past]].sort(),
  );
  await db.query("update desired_fixture set source_id='00000000-0000-0000-0000-000000000012'");
  assert.equal(await sync(db),2);
  const late=(await db.query("select entry_date::text as d from acct_entries where source_id='00000000-0000-0000-0000-000000000012'")).rows[0].d;
  assert.equal(late,now);
  assert.equal(await sync(db),0);
});

test('sync never leaves orphan, partially mapped, unbalanced, or closed-destination entries',async t=>{
  const db=await setup(t);
  await sourceLeg(db,'wrong_1','10');
  await sourceLeg(db,'wrong_2','-10');
  await assert.rejects(sync(db),/Akun sumber tidak lengkap/);
  assert.equal((await db.query('select count(*)::int as n from acct_entries')).rows[0].n,0);
  await sourceLeg(db,'kas','100');
  await sourceLeg(db,'penjualan','-100');
  await assert.rejects(sync(db),/Akun sumber tidak lengkap/);
  await db.exec("delete from desired_fixture where sys_key like 'wrong%'");
  await db.exec("update desired_fixture set amount='-90' where sys_key='penjualan'");
  await assert.rejects(sync(db),/jurnal tidak seimbang/);
  await db.exec("update desired_fixture set amount='-100' where sys_key='penjualan'");
  await db.exec("insert into acct_periods(kos_id,month,closed_at) select id,'2025-01-01',now() from kos");
  await db.exec(`insert into acct_periods(kos_id,month,closed_at) select id,date_trunc('month',${todaySql}),now() from kos`);
  await assert.rejects(sync(db),/sinkronisasi jurnal .* tidak dilakukan/);
  assert.equal((await db.query('select count(*)::int as n from acct_entries')).rows[0].n,0);
  await db.exec("update kos set closed_at=now()");
  assert.equal(await sync(db),0);
});

test('posting and close keep a common transaction lock and restricted function grants',async t=>{
  const db=await setup(t);
  const lock="pg_advisory_xact_lock(hashtext('acct:' || p_kos::text))";
  assert.ok(hardened.indexOf(lock)<hardened.indexOf('if acct_period_closed(p_kos, p_date)'));
  for(const signature of ['acct_manual(uuid,date,text,jsonb)','acct_period_set(uuid,date,boolean,text)','acct_sync_internal(uuid)']){
    const res=await db.query("select pg_get_functiondef($1::regprocedure) as def,has_function_privilege('anon',$1,'EXECUTE') as anon,has_function_privilege('authenticated',$1,'EXECUTE') as authed",[signature]);
    assert.ok(res.rows[0].def.includes(lock));
    assert.equal(res.rows[0].anon,false);
    assert.equal(res.rows[0].authed,!signature.startsWith('acct_sync_internal'));
  }
});
