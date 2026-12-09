const {PGlite}=require(process.env.PGLITE_MODULE||'@electric-sql/pglite');
const {test}=require('node:test');
const {readFileSync,readdirSync}=require('node:fs');
const {join}=require('node:path');
const assert=require('node:assert/strict');
const base=join(__dirname,'..','supabase','migrations');
const sql=n=>readFileSync(join(base,readdirSync(base).find(x=>x.endsWith(n))??n),'utf8');
const uid=n=>'00000000-0000-0000-0000-'+String(n).padStart(12,'0');
const retail=uid(1),prop=uid(2),foreign=uid(3),other=uid(4),branch=uid(5);

test('operational aging uses exact native FIFO and verified property balances, restricted by scope and dates',async t=>{
  const db=new PGlite();
  t.after(()=>db.close());
  await db.exec(`
    create schema auth;create schema prasara_private;create role anon;create role authenticated;
    create function auth.uid() returns uuid language sql stable as $$select case when current_setting('test.auth',true)='no' then null else '${uid(900)}'::uuid end$$;
    create table kos(id uuid primary key,business_type text,suspended_at timestamp);
    create table branches(id uuid,kos_id uuid);
    create table member_locations(kos_id uuid,user_id uuid,branch_id uuid,locked boolean);
    create table contacts(id uuid,kos_id uuid,kind text,name text);
    create table sales(id uuid,kos_id uuid,contact_id uuid,sale_date date,sold_at timestamptz,due_date date,number text,status text,amt_kasbon numeric);
    create table debt_payments(contact_id uuid,kind text,status text,amount numeric);
    create table sale_returns(contact_id uuid,refund_method text,total numeric);
    create table purchases(id uuid,kos_id uuid,contact_id uuid,pay_method text,status text,number text,purchase_date date,due_date date,total numeric);
    create table supplier_invoices(id uuid,kos_id uuid,contact_id uuid,status text,number text,supplier_no text,invoice_date date,due_date date,variance numeric,tax_amount numeric);
    create table purchase_returns(contact_id uuid,total numeric,refund_method text);
    create table products(id uuid,consign_contact_id uuid);
    create table stock_moves(product_id uuid,created_at timestamptz,value numeric,kind text);
    create table invoices(id uuid primary key,kos_id uuid,created_at timestamptz,due_date date,amount numeric,status text,occupant_id uuid,description text);
    create table payments(invoice_id uuid,amount numeric,status text);
    create function member_in(text,uuid) returns boolean language sql stable as $$
      select $2<>'${foreign}'::uuid and ($1<>'rent' or current_setting('test.rent',true) is distinct from 'no') $$;
    create function member_can(uuid,text) returns boolean language sql stable as $$select false$$;
    create function module_on(uuid,text) returns boolean language sql stable as $$select current_setting('test.module',true) is distinct from 'no'$$;
    insert into kos values ('${retail}','retail',null),('${prop}','properti',null),('${foreign}','retail',null),('${other}','jasa',null);
    insert into branches values ('${branch}','${retail}');
    insert into contacts values
      ('${uid(10)}','${retail}','pelanggan','hidden customer'),
      ('${uid(11)}','${retail}','supplier','hidden supplier'),
      ('${uid(12)}','${foreign}','supplier','wrong business');
  `);
  await db.exec(sql('20261209124003_finance_workspace.sql').split('create function prasara_private.finance_journal_rows')[0]);
  await db.exec('create or replace function public.receivable_open_core'+sql('20261125120000_portal_b2b.sql').split('create or replace function public.receivable_open_core')[1].split('create or replace function public.receivable_open(')[0]);
  await db.exec('create or replace function public.payable_open'+sql('20261121170000_akuntansi_dagang.sql').split('create or replace function public.payable_open')[1].split('-- 3. Umur piutang')[0]);
  await db.exec('create or replace view public.invoice_summary'+sql('20261103160000_init.sql').split('create or replace view public.invoice_summary')[1].split('-- ---------- Membuat kos')[0]);
  await db.exec(sql('_finance_cash_commitments.sql'));
  const today=(await db.query("select ((now() at time zone 'Asia/Jakarta')::date)::text today")).rows[0].today;
  const day=n=>new Date(Date.parse(today+'T00:00:00Z')+n*86400000).toISOString().slice(0,10);
  const read=async(k=retail,d=today,b=null)=>(await db.query('select finance_cash_commitments($1,$2,$3) r',[k,d,b])).rows[0].r;
  const sale=async(n,at,due,value,status='selesai')=>
    db.query("insert into sales values ($1,$2,$3,$4,$4::date,$5,$6,$7,$8)",[uid(n),retail,uid(10),day(at),due===null?null:day(due),'S'+n,status,value]);
  const purchase=async(n,at,due,value,status='sebagian')=>
    db.query("insert into purchases values ($1,$2,$3,'utang',$4,$5,$6,$7,$8)",
      [uid(n),retail,uid(11),status,'P'+n,day(at),due===null?null:day(due),value]);
  const bucket=(r,key)=>r.buckets.find(b=>b.key===key);

  // Empty eligible source is a verified zero, not missing source coverage.
  assert.equal((await read()).receivables.total,0);
  assert.equal((await read(other)).payables.total,null);
  await sale(100,-40,-31,100);
  await sale(101,-39,-30,90);
  await sale(102,-38,-8,80);
  await sale(103,-37,-7,70);
  await sale(104,-36,-1,60);
  await sale(105,-35,0,50);
  await sale(106,-34,7,40);
  await sale(107,-33,null,30);
  await sale(108,-32,31,20);
  await sale(109,-31,-1,900,'batal');
  await db.query("insert into debt_payments values ($1,'piutang','selesai',60),($1,'piutang','batal',900)",[uid(10)]);
  await db.query("insert into sale_returns values ($1,'kasbon',10)",[uid(10)]);

  await purchase(200,-25,-1,130);
  await purchase(201,-24,0,40);
  await purchase(202,-23,7,50);
  await purchase(203,-22,8,60);
  await purchase(204,-21,30,70);
  await purchase(205,-20,31,80);
  await purchase(206,-19,null,20);
  await purchase(207,-18,6,900,'draf');
  await db.query("insert into supplier_invoices values ($1,$2,$3,'diposting','FP','', $4,$5,10,5)",
    [uid(220),retail,uid(11),day(-15),day(7)]);
  await db.query("insert into debt_payments values ($1,'utang','selesai',35)",[uid(11)]);
  await db.query("insert into purchase_returns values ($1,5,'potong_utang')",[uid(11)]);
  await db.query('insert into products values ($1,$2)',[uid(300),uid(11)]);
  await db.query("insert into stock_moves values ($1,$2::date,-25,'jual')",[uid(300),day(-12)]);

  const r=await read();
  assert.equal(r.receivables.source,'kasbon_fifo');
  assert.equal(bucket(r.receivables,'overdue_1_7').amount,130);
  assert.equal(bucket(r.receivables,'overdue_8_30').amount,170);
  assert.equal(bucket(r.receivables,'overdue_over_30').amount,60); // FIFO 100-70 plus 30 with native doc-date age.
  assert.equal(bucket(r.receivables,'not_due').amount,110);
  assert.equal(bucket(r.payables,'overdue').amount,110);
  assert.equal(bucket(r.payables,'next_7').amount,105);
  assert.equal(bucket(r.payables,'next_8_30').amount,130);
  assert.equal(bucket(r.payables,'over_30').amount,80);
  assert.equal(bucket(r.payables,'undated').amount,25);
  assert.equal(r.schedule.ar_without_due_date,30);
  assert.equal(r.schedule.ap_without_due_date,45);
  assert.equal(r.schedule.ar_overdue_excluded,330);
  assert.equal(r.schedule.ap_overdue_excluded,90);
  assert.deepEqual(r.schedule.days,[
    {date:day(0),receivable:50,payable:40,net:10},
    {date:day(7),receivable:40,payable:65,net:-25},
    {date:day(8),receivable:0,payable:60,net:-60},
    {date:day(30),receivable:0,payable:70,net:-70}
  ]);
  assert.ok(!JSON.stringify(r).includes('hidden'));

  for(const [n,due,value,status] of [[400,-7,100,'terbit'],[401,7,60,'terbit'],[402,7,500,'batal'],[403,7,900,'draf']]) {
    await db.query('insert into invoices values($1,$2,now(),$3,$4,$5,$6,$7)',[uid(n),prop,day(due),value,status,uid(500),'hidden tenant']);
  }
  await db.query("insert into payments values ($1,30,'terverifikasi'),($1,50,'menunggu')",[uid(400)]);
  const p=await read(prop);
  assert.equal(p.receivables.href,'/tagihan');
  assert.equal(bucket(p.receivables,'overdue_1_7').amount,70);
  assert.equal(p.receivables.total,130);
  assert.equal(p.payables.buckets,null);
  assert.equal(p.schedule.status,'partial');
  assert.deepEqual(p.schedule.days,[{date:day(7),receivable:60,payable:null,net:null}]);
  assert.ok(!JSON.stringify(p).includes('hidden'));

  for(const requested of [day(-1),day(1)]) {
    const x=await read(retail,requested);
    assert.equal(x.receivables.reason,'current_snapshot_only');
    assert.equal(x.receivables.buckets,null);
    assert.equal(x.source_date,null);
  }
  assert.equal((await read(retail,today,branch)).payables.reason,'branch_allocation_unavailable');
  await db.query('insert into member_locations values ($1,$2,$3,true)',[retail,uid(900),branch]);
  assert.equal((await read()).branch_id,branch);
  await assert.rejects(read(retail,today,uid(600)),{code:'42501'});
  await assert.rejects(read(foreign),{code:'42501'});
  await db.exec("delete from member_locations; set test.rent='no'");
  assert.equal((await read(prop)).receivables.reason,'source_unavailable');
  await db.exec("set test.module='no'; set role authenticated");
  assert.equal((await read()).schedule.days,null);
  await db.exec("set test.auth='no'");
  await assert.rejects(read(),{code:'42501'});
  await db.exec('reset role; set role anon');
  await assert.rejects(read(),{code:'42501'});
});
