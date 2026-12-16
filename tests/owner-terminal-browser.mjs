import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {spawn} from 'node:child_process';
import { setTimeout as pause } from 'node:timers/promises';
const { chromium } = await import(process.env.OWNER_PLAYWRIGHT_MODULE || '/tmp/prasara-owner-qa/node_modules/playwright/index.mjs');

const endpoint='http://127.0.0.1:3005', fixture='http://127.0.0.1:55321';
const uid='aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
const staff='bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';
const guest='cccccccc-cccc-cccc-cccc-cccccccccccc';
const tenant='11111111-1111-1111-1111-111111111111';
const external='22222222-2222-2222-2222-222222222222';
const exp=Math.floor(Date.now()/1000)+3500;
const encoded=x=>Buffer.from(JSON.stringify(x)).toString('base64url');
const token=sub=>encoded({alg:'HS256',typ:'JWT'})+'.'+encoded({sub,exp,role:'authenticated'})+'.fixture';
const principal=id=>({id,aud:'authenticated',role:'authenticated',app_metadata:{},user_metadata:{},created_at:'2026-01-01T00:00:00.000Z'});
let saved=null,dashboardSaved=null,granted=true;
const overview={basis:'akrual_sederhana',prior_from:'2026-12-01',prior_to:'2026-12-15',current:{revenue:7398231,journal_count:4,coverage:{no_cost_sales:0},assets:50000000,liabilities:3000000,equity:47000000},prior:{revenue:5000000,coverage:{no_cost_sales:0}}};
const db=createServer(async(req,res)=>{
  const url=new URL(req.url,fixture);
  let chunks='';
  for await(const chunk of req)chunks+=chunk;
  const auth=[uid,staff,guest].find(id=>req.headers.authorization==='Bearer '+token(id));
  const cors={'Content-Type':'application/json','Access-Control-Allow-Origin':endpoint,
    'Access-Control-Allow-Headers':req.headers['access-control-request-headers']??'*',
    'Access-Control-Allow-Methods':'OPTIONS, GET, POST, PATCH, DELETE'};
  const send=(status,data)=>{res.writeHead(status,cors);res.end(data===undefined?'':JSON.stringify(data));};
  if(req.method==='OPTIONS')return send(204);
  if(url.pathname==='/auth/v1/user')return auth?send(200,principal(auth)):send(401,{message:'Unauthorized'});
  if(url.pathname==='/rest/v1/owner_terminal_access')return send(200,auth===uid&&granted?[{user_id:uid}]:[]);
  if(url.pathname==='/rest/v1/owner_terminal_access_audit')return auth===uid&&granted?send(201):send(403,{});
  if(url.pathname==='/rest/v1/owner_terminal_preferences') {
    if(auth!==uid||!granted)return send(403,{});
    if(req.method==='POST'){saved=JSON.parse(chunks).settings;return send(201,{settings:saved});}
    return send(200,saved||dashboardSaved?[{settings:saved,dashboard_settings:dashboardSaved}]:[]);
  }
  if(url.pathname==='/rest/v1/rpc/my_finance_businesses')return send(200,auth===uid?[{id:tenant}]:[]);
  if(url.pathname==='/rest/v1/rpc/owner_terminal_save_dashboard'){dashboardSaved=JSON.parse(chunks).p_dashboard;return send(200,dashboardSaved);}
  if(url.pathname==='/rest/v1/rpc/finance_workspace_overview')return send(200,overview);
  if(url.pathname==='/rest/v1/rpc/owner_terminal_series')return send(200,[{date:'2026-12-10',value:7398231,previous:5000000}]);
  if(url.pathname==='/rest/v1/rpc/my_module_access')return send(200,{modules:[{locked:false,paths:['/kasir','/barang','/finance','/penjualan']} ]});
  if(url.pathname==='/rest/v1/kos'&&url.searchParams.get('id')&&url.searchParams.get('id')!=='eq.'+(auth===uid?tenant:external))return send(200,[]);
  if(url.pathname==='/rest/v1/kos')return send(200,auth?[{id:auth===uid?tenant:external,name:auth===uid?'Usaha Uji A':'Usaha Uji B',owner_id:auth,business_type:'retail'}]:[]);
  if(url.pathname.startsWith('/rest/v1/rpc/'))return send(200,{});
  return send(200,[]);
});
const waitFor=(page,fn)=>page.waitForFunction(fn,undefined,{timeout:18000});
let next,browser;
try {
  await new Promise(resolve=>db.listen(55321,'127.0.0.1',resolve));
  next=spawn(process.execPath,['node_modules/next/dist/bin/next','start','-p','3005'],{stdio:'inherit'});
  let online=false;
  for(let i=0;i<80&&!online;i++){try{online=(await fetch(endpoint+'/owner-terminal')).ok;}catch{}if(!online)await pause(250);}
  assert(online,'production Next server did not start');
  const headers=id=>({Authorization:'Bearer '+token(id)});
  const api=(path='',options={})=>fetch(endpoint+'/api/owner-terminal'+path,options);
  assert.equal((await api()).status,401);
  assert.equal((await api('',{headers:headers(staff)})).status,403);
  assert.equal((await api('',{method:'POST',headers:headers(staff)})).status,403);
  const response=await api('',{headers:headers(uid)});
  assert.equal(response.status,200);
  assert.match(response.headers.get('cache-control'),/no-store/);
  const body=await response.json();
  const entry=await api('',{method:'POST',headers:headers(uid)});
  assert.equal(entry.status,200);
  assert.equal(entry.headers.get('set-cookie'),null,'Entry must not mint a new session cookie');
  assert.deepEqual((await entry.json()).businesses.map(b=>b.id),[tenant]);
  assert.deepEqual(body.businesses.map(b=>b.id),[tenant]);
  assert.equal((await api('',{method:'PATCH',headers:{...headers(uid),'Content-Type':'application/json'},
     body:JSON.stringify({...body.preferences,workspace:external})})).status,422);
  const cold=await fetch(endpoint+'/owner-terminal/capital');
  assert(!((await cold.text()).includes('Usaha Uji A')),'private data on cold URL');
  assert.equal((await fetch(endpoint+'/owner-terminal/not-a-module')).status,404);

  browser=await chromium.launch({headless:true,executablePath:process.env.OWNER_CHROMIUM || undefined});
  async function as(id,width) {
    const page=await browser.newPage({viewport:{width,height:840}});
    await page.addInitScript(({access,user,expires})=>localStorage.setItem('sb-127-auth-token',JSON.stringify({
      access_token:access,refresh_token:'test-refresh-token',token_type:'bearer',expires_at:expires,expires_in:3500,user
    })),{access:token(id),user:principal(id),expires:exp});
    return page;
  }
  const denied=await as(staff,390);
  await denied.goto(endpoint+'/owner-terminal/capital');
  await denied.getByRole('heading',{name:'Akses tidak tersedia'}).waitFor();
  assert.equal(await denied.getByRole('navigation',{name:'Navigasi cepat Owner Terminal'}).count(),0);
  await denied.close();

  const owner=await as(uid,390);
  assert.equal((await fetch(endpoint+'/api/owner-terminal/dashboard?workspace='+tenant+'&period=1W&metric=revenue',{headers:headers(staff)})).status,403);
  assert.equal((await fetch(endpoint+'/api/owner-terminal/dashboard?workspace='+external+'&period=1W&metric=revenue',{headers:headers(uid)})).status,403);
  const ownerApiCalls=[];
  owner.on('request',req=>{if(new URL(req.url()).pathname==='/api/owner-terminal')ownerApiCalls.push(req.method());});
  await owner.goto(endpoint+'/owner-terminal');
  await owner.getByRole('heading',{name:'Ringkasan',exact:true}).waitFor();
  assert.deepEqual(ownerApiCalls,['POST'],'open should need one authenticated bootstrap request');
  await owner.evaluate(()=>{
    const guardCheck=new MutationObserver(()=>{if(document.body.innerText.includes('Memeriksa akses…')) window.ownerAccessSplashSeen=true;});
    guardCheck.observe(document.body,{subtree:true,childList:true,characterData:true});
  });
  await owner.getByRole('combobox',{name:'Workspace aktif'}).selectOption(tenant);
  await owner.getByRole('navigation',{name:'Navigasi cepat Owner Terminal'}).getByRole('link',{name:'Monitor'}).click();
  await owner.getByRole('heading',{name:'Monitor',exact:true}).first().waitFor();
  for (const section of ['Portofolio','Capital','Intelligence','Pengaturan','Ringkasan']) {
    await owner.getByRole('navigation',{name:'Navigasi cepat Owner Terminal'}).getByRole('link',{name:section,exact:true}).click();
    await owner.getByRole('heading',{name:section,exact:true,level:1}).waitFor();
  }
  assert.deepEqual(ownerApiCalls,['POST'],'section navigation unexpectedly called the access API');
  assert.equal(await owner.evaluate(()=>Boolean(window.ownerAccessSplashSeen)),false,'section navigation rerendered the access splash');
  assert.equal(await owner.getByRole('combobox',{name:'Workspace aktif'}).inputValue(),tenant);
  const financial=owner.getByRole('region',{name:'Ringkasan finansial'});
  await financial.getByText('Pendapatan',{exact:true}).waitFor();
  assert(!(await financial.innerText()).includes('7.398.231'),'private amount escaped masking');
  await financial.getByRole('button',{name:'Info Pendapatan',exact:true}).click();
  const facts=owner.getByRole('dialog',{name:'Rincian indikator'});
  await facts.getByText('Sumber',{exact:true}).waitFor();
  assert(!(await facts.innerText()).includes('7.398.231'),'private amount escaped into detail sheet');
  await facts.getByRole('button',{name:'Tutup rincian'}).click();
  assert.equal(await facts.isVisible(),false);
  const chart=owner.getByRole('region',{name:'Grafik kinerja'});
  assert.equal(await chart.getByRole('img',{name:'Grafik Pendapatan'}).count(),0,'chart leaked while locked');
  await chart.getByRole('button',{name:'Tampilkan grafik dan nominal',exact:true}).click();
  await chart.getByRole('img',{name:'Grafik Pendapatan'}).waitFor();
  await financial.getByText(/7\.398\.231/).waitFor();
  await waitFor(owner,()=>!document.querySelector('button[aria-label="Sembunyikan nominal"]').disabled);
  await owner.getByRole('button',{name:'Sembunyikan nominal',exact:true}).click();
  await chart.getByRole('img',{name:'Grafik Pendapatan'}).waitFor({state:'hidden'});
  await waitFor(owner,()=>!document.querySelector('button[aria-label="Tampilkan nominal"]').disabled);
  await owner.getByRole('button',{name:'1W',exact:true}).click();
  await owner.getByRole('button',{name:'Atur dashboard'}).click();
  await owner.getByLabel('Periode grafik awal').selectOption('3M');
  await owner.getByRole('button',{name:'Simpan preferensi'}).click();
  for(let i=0;i<25&&!dashboardSaved;i++)await pause(50);
  assert.equal(dashboardSaved?.period,'3M');
  await owner.getByRole('button',{name:'Pencarian perintah'}).click();
  await owner.getByRole('searchbox').fill('Keuangan');
  await owner.getByRole('button',{name:'Keuangan Pribadi',exact:true}).click();
  assert.equal(await owner.getByRole('combobox',{name:'Workspace aktif'}).inputValue(),'personal');
  await owner.getByRole('button',{name:'Tampilkan nominal'}).click();
  await owner.getByRole('button',{name:'Sembunyikan nominal'}).waitFor();
  await waitFor(owner,()=>!document.querySelector('button[aria-label="Sembunyikan nominal"]').disabled);
  assert.equal(saved.hideValues,false);
  for(const width of [320,390,834,1440]){
    await owner.setViewportSize({width,height:840});
    assert(await owner.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'horizontal overflow at '+width);
  }
  await owner.keyboard.press('Control+k');
  await owner.getByRole('searchbox').waitFor();
  await owner.keyboard.press('Escape');
  assert.equal(await owner.getByRole('searchbox').isVisible(),false);
  granted=false;
  assert.equal((await api('',{headers:headers(uid)})).status,403);
  await owner.reload();
  await owner.getByRole('heading',{name:'Akses tidak tersedia'}).waitFor();
  console.log('Owner Terminal: deny, tenant isolation, preferences, privacy, navigation and responsive browser flow passed.');
} finally {
  await browser?.close();
  next?.kill('SIGTERM');
  db.close();
}
