// Checks actual source-to-journal projection SQL in a disposable PGlite database.
// Fixtures represent committed operational rows, not actual mutations via POS UI/RPC.
const {PGlite}=require(process.env.PGLITE_MODULE||'@electric-sql/pglite');
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync,readdirSync}=require('node:fs');
const {join}=require('node:path');
const migrations=join(__dirname,'..','supabase','migrations');
const migration=suffix=>readFileSync(join(migrations,readdirSync(migrations).find(n=>n.endsWith(suffix))),'utf8');
const proposal=readFileSync(join(__dirname,'..','supabase','proposals','accounting_posting_integrity.sql'),'utf8');
const uuid=n=>'00000000-0000-0000-0000-'+String(n).padStart(12,'0');
const k=uuid(1), other=uuid(2);
const date='2025-01-17';

function patches(suffix, targets) {
  const sql=migration(suffix);
  const calls=[...sql.matchAll(/^select public\._prasara_patch\('public\.(acct_desired|acct_ensure)\(uuid\)',[\s\S]*?\);(?=\s*\n|$)/gm)];
  const result=calls.filter(x=>targets.includes(x[1])).map(x=>x[0]);
  assert.ok(result.length,`No production projection patches found in ${suffix}`);
  return result;
}

async function fixture(t) {
  const db=new PGlite();
  t.after(()=>db.close());
  await db.exec(`
    create role anon; create role authenticated;
    create table kos(id uuid primary key,closed_at timestamptz,name text default 'Test Business',legal_entity_id uuid,created_at timestamptz default now(),suspended_at timestamptz);
    insert into kos(id) values ('${k}'),('${other}');
    create function member_can(uuid,text) returns boolean language sql stable as $$select true$$;
    create function member_in(text,uuid) returns boolean language sql stable as $$select $2='${k}'::uuid$$;
    create function plan_has(uuid,text) returns boolean language sql stable as $$select true$$;
    create function actor_email() returns text language sql stable as $$select 'fixture@example.invalid'::text$$;
    create function config_log(uuid,text,text,jsonb,jsonb,text,text,text) returns void language sql as $$select$$;
    create table contacts(id uuid primary key,name text);
    create table occupants(id uuid primary key,name text);
    create table invoices(id uuid primary key,occupant_id uuid);
    create table payments(id uuid primary key,kos_id uuid,invoice_id uuid,paid_at date,amount numeric,method text,status text);
    create table sales(id uuid primary key,kos_id uuid,sale_date date,number text,pay_method text,status text,total numeric,cost_total numeric,pay_split jsonb,tax_amount numeric);
    create table sale_returns(id uuid primary key,kos_id uuid,return_date date,number text,refund_method text,total numeric,cost_total numeric,tax_amount numeric);
    create table purchases(id uuid primary key,kos_id uuid,purchase_date date,number text,pay_method text,status text,total numeric);
    create table purchase_returns(id uuid primary key,kos_id uuid,return_date date,number text,refund_method text,total numeric);
    create table debt_payments(id uuid primary key,kos_id uuid,date date,kind text,contact_id uuid,account text,amount numeric,status text);
    create table products(id uuid primary key,name text);
    create table stock_moves(id uuid primary key,kos_id uuid,created_at timestamptz,kind text,product_id uuid,value numeric);
    create table expense_categories(id uuid primary key,name text);
    create table expenses(id uuid primary key,kos_id uuid,date date,description text,category_id uuid,kind text,amount numeric,account text);
    create table cash_entries(id uuid primary key,kos_id uuid,date date,kind text,description text,amount numeric,account text);
  `);
  const base=migration('_pembukuan.sql');
  await db.exec(base.slice(0,base.indexOf('create or replace function public.acct_sync(p_kos')));
  await db.exec(base.slice(base.indexOf('create or replace function public.acct_scope'),base.indexOf('-- Laporan: laba rugi')));
  await db.exec(base.slice(base.indexOf('create or replace function public.acct_ledger'),base.indexOf('-- Jurnal manual')));
  const trade=migration('_akuntansi_dagang.sql');
  await db.exec(trade.slice(trade.indexOf('create or replace function public.acct_trial_balance'),trade.indexOf('-- 2. Utang pemasok')));
  const helper=migration('_ppn_bayar_campuran.sql');
  await db.exec(helper.slice(helper.indexOf('create or replace function public._prasara_patch'),helper.indexOf('-- ---------- 1) Kolom')));
  // Use the actual generated payment split, not fixture-authored projected postings.
  await db.exec(helper.slice(helper.indexOf('alter table public.sales add column if not exists amt_tunai'),helper.indexOf('alter table public.sale_returns add column')));
  for(const step of patches('_retur_supplier_stok_lokasi.sql',['acct_desired'])) await db.exec(step);
  for(const step of patches('_mesin_jasa_laundry.sql',['acct_ensure'])) await db.exec(step);
  for(const step of patches('_properti_lengkap.sql',['acct_ensure'])) await db.exec(step);
  for(const step of patches('_ppn_bayar_campuran.sql',['acct_ensure','acct_desired'])) await db.exec(step);
  return db;
}

const legs=async(db,id)=>Object.fromEntries((await db.query(
  `select a.sys_key,round(sum(l.debit-l.credit),2)::text n from acct_lines l
  join acct_accounts a on a.id=l.account_id and a.kos_id=l.kos_id
  where l.kos_id=$1 and l.source_id=$2 group by a.sys_key order by a.sys_key`,[k,id],
)).rows.map(x=>[x.sys_key,x.n]));
const sync=async(db)=> (await db.query('select acct_sync_internal($1) as n',[k])).rows[0].n;

test('actual POS/supplier patches post mixed payment, COGS, tax, returns, debt, stock, expenses and cash consistently in both writers',async t=>{
  const db=await fixture(t);
  const row=(n)=>`'${uuid(n)}','${k}','${date}'`;
  await db.exec(`
    insert into sales(id,kos_id,sale_date,number,pay_method,status,total,cost_total,pay_split,tax_amount) values
      (${row(11)},'POS-MIX','campuran','selesai',111.00,60.00,'{"tunai":41,"transfer":40,"kasbon":30}',11.00),
      (${row(12)},'POS-CANCEL','tunai','selesai',5.00,3.00,null,0),
      (${row(13)},'POS-DRAFT','tunai','draft',50.00,30.00,null,0),
      ('${uuid(14)}','${other}','${date}','POS-OTHER','tunai','selesai',6.00,3.00,null,0);
    insert into sale_returns values (${row(15)},'RETURN','transfer',22.20,12.00,2.20);
    insert into purchases values
      (${row(20)},'PURCHASE-CREDIT','utang','selesai',80.00),
      (${row(21)},'PURCHASE-CASH','tunai','sebagian',10.50),
      (${row(22)},'PURCHASE-PO','utang','dipesan',40.00);
    insert into purchase_returns values
      (${row(23)},'SUP-RETURN-AP','potong_utang',12.00),
      (${row(24)},'SUP-RETURN-CASH','tunai',2.50),
      (${row(25)},'SUP-RETURN-BANK','transfer',3.50);
    insert into debt_payments values
      (${row(30)},'piutang',null,'bank',10.00,'selesai'),
      (${row(31)},'utang',null,'kas',8.00,'selesai'),
      (${row(32)},'piutang',null,'bank',3.00,'batal');
    insert into expenses values (${row(40)},'Biaya listrik',null,'operasional',3.33,'bank');
    insert into cash_entries values
      (${row(41)},'setoran_modal','Modal',9.00,'kas'),
      (${row(42)},'setor_bank','Transfer internal',5.25,'kas'),
      (${row(43)},'prive','Ambil modal',1.75,'kas');
    insert into stock_moves values
      ('${uuid(50)}','${k}','2025-01-17 06:00:00+00','awal',null,13.00),
      ('${uuid(51)}','${k}','2025-01-17 06:00:00+00','opname',null,-2.40),
      ('${uuid(52)}','${k}','2025-01-17 06:00:00+00','transfer',null,0);
    insert into payments values
      ('${uuid(53)}','${k}',null,'${date}',10.25,'transfer','terverifikasi'),
      ('${uuid(54)}','${k}',null,'${date}',20,'transfer','menunggu');
  `);
  const expected={
    11:{kas:'41.00',bank:'40.00',piutang:'30.00',penjualan:'-100.00',ppn_keluaran:'-11.00',hpp:'60.00',persediaan:'-60.00'},
    12:{kas:'5.00',penjualan:'-5.00',hpp:'3.00',persediaan:'-3.00'},
    15:{bank:'-22.20',retur_penjualan:'20.00',ppn_keluaran:'2.20',persediaan:'12.00',hpp:'-12.00'},
    20:{persediaan:'80.00',utang:'-80.00'},
    21:{persediaan:'10.50',kas:'-10.50'},
    23:{persediaan:'-12.00',utang:'12.00'},
    24:{persediaan:'-2.50',kas:'2.50'},
    25:{persediaan:'-3.50',bank:'3.50'},
    30:{bank:'10.00',piutang:'-10.00'},
    31:{utang:'8.00',kas:'-8.00'},
    40:{beban_operasional:'3.33',bank:'-3.33'},
    41:{kas:'9.00',modal:'-9.00'},
    42:{bank:'5.25',kas:'-5.25'},
    43:{prive:'1.75',kas:'-1.75'},
    50:{persediaan:'13.00',saldo_awal:'-13.00'},
    51:{persediaan:'-2.40',selisih_persediaan:'2.40'},
    53:{bank:'10.25',pendapatan_sewa:'-10.25'},
  };
  for(const writer of ['legacy','proposed']){
    if(writer==='proposed'){
      await db.exec('truncate acct_lines,acct_entries');
      await db.exec(proposal);
    }
    assert.equal(await sync(db),17,`${writer} source count`);
    assert.equal(await sync(db),0,`${writer} retry writes nothing`);
    for(const [id,want] of Object.entries(expected)){
      assert.deepEqual(await legs(db,uuid(id)),want,`${writer}, source ${id}`);
    }
    for(const id of [13,14,22,32,52,54])assert.deepEqual(await legs(db,uuid(id)),{},`${writer} excluded source ${id}`);
    const {rows:[checks]}=await db.query(`
      select count(*) filter (where n<2 or difference<>0)::int as invalid,
             count(*) filter (where entry_date<>$2)::int as wrong_date
      from (select e.id,e.entry_date,count(l.id) as n,coalesce(sum(l.debit-l.credit),0) as difference
        from acct_entries e left join acct_lines l on l.entry_id=e.id where e.kos_id=$1 group by e.id) q`,[k,date]);
    assert.deepEqual(checks,{invalid:0,wrong_date:0},writer);
    const [{value:journal},{value:ledger},{value:trial}]=(await db.query(`
      select acct_journal($1,$2,$2) as value
      union all select acct_ledger($1,false,'1-1100',$2,$2)
      union all select acct_trial_balance($1,$2,$2)`,[k,date])).rows;
    assert.equal(journal.length,17);
    assert.equal(ledger.opening,0);
    const netCash=ledger.lines.reduce((sum,line)=>sum+Math.round((line.debit-line.credit)*100),0)/100;
    assert.equal(netCash,32);
    assert.equal(trial.seimbang,true);
    assert.equal(trial.total.debit,trial.total.kredit);
    assert.equal(trial.rows.find(r=>r.sys_key==='kas').akhir,netCash);
    assert.equal(trial.rows.find(r=>r.sys_key==='piutang').akhir,20);
    assert.equal(trial.rows.find(r=>r.sys_key==='utang').akhir,-60);
    assert.equal(trial.rows.find(r=>r.sys_key==='persediaan').akhir,32.1);
    await assert.rejects(db.query('select acct_journal($1,$2,$2)',[other,date]),/Tidak punya akses/);
  }
  // Late source cancellation is a compensating posting, not an edit to the original.
  await db.query("select acct_period_set($1,$2,true,'Fixture closed')",[k,date]);
  await db.query("update sales set status='batal' where id=$1",[uuid(12)]);
  assert.equal(await sync(db),1);
  assert.equal(await sync(db),0);
  assert.deepEqual(await legs(db,uuid(12)),{kas:'0.00',penjualan:'0.00',hpp:'0.00',persediaan:'0.00'});
  const {rows:journal}=await db.query(`
    select kind,entry_date::text as day,entry_date=(now() at time zone 'Asia/Jakarta')::date as today
    from acct_entries where kos_id=$1 and source_id=$2 order by entry_date`,[k,uuid(12)]);
  assert.deepEqual(journal,[{kind:'posting',day:date,today:false},{kind:'koreksi',day:journal[1].day,today:true}]);
});
