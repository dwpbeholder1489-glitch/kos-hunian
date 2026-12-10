// Optional offline browser smoke. Needs esbuild, playwright-core and Chromium.
const assert=require('node:assert/strict');
const {mkdtempSync,readFileSync,rmSync}=require('node:fs');
const {createServer}=require('node:http');
const {tmpdir}=require('node:os');
const {join,resolve}=require('node:path');
const esbuild=require('esbuild');
const {chromium}=require('playwright-core');
const root=resolve(__dirname,'..');
const tmp=mkdtempSync(join(tmpdir(),'prasara-core-mobile-'));
const fakeRpc=`
const id='00000000-0000-0000-0000-000000000001';
const row={id,number:'SIM-001',date:'2025-01-10',description:'Bukti simulasi',category:'manual',kind:'manual',debit:1000,credit:1000};
export const supabase={rpc(name,args){
 (window.fixtureCalls ||= []).push([name,args]);
 let data={items:[],rows:[],next_offset:null};
 if(name==='finance_accounting_read'&&args.p_view==='journal') data.rows=[row];
 if(name==='finance_accounting_read'&&args.p_view==='entry')
  data.rows=[{line_id:1,name:'Kas Simulasi',code:'1001',debit:1000,credit:0}];
 if(name==='finance_accounting_journal_search'&&args.p_query==='simpanan') data.rows=[row];
 const p=Promise.resolve({data}); p.abortSignal=()=>p;
 return p;
}};
`;
const fixture=`
import {useSyncExternalStore} from 'react';
import {createRoot} from 'react-dom/client';
import {FinanceAccountingCenter} from '@/app/(app)/finance/FinanceAccountingCenter';
import {HeaderBack,pushNavigationQuery} from '@/components/NavigationBack';
import {ensureNavigation,subscribeNavigation} from '@/lib/navigation-runtime';
ensureNavigation();
function Harness(){
 const href=useSyncExternalStore(subscribeNavigation,()=>window.location.href);
 const view=new URL(href).searchParams.get('accounting');
 const open=k=>pushNavigationQuery({m:'accounting',accounting:k,account:null});
 return <main data-nav-path="/finance"><HeaderBack fallback="/finance"/>
  {view?<FinanceAccountingCenter kos={{business_type:'retail'}} kosId="SIM-BIZ" branch="SIM-BRANCH"
   from="2025-01-01" to="2025-01-31" data={{}} view={view} onView={open}/>:<button onClick={()=>open('core')}>Mulai uji</button>}
 </main>;
}
createRoot(document.getElementById('root')).render(<Harness/>);
`;
(async()=>{
 let srv,browser;
 try {
  await esbuild.build({absWorkingDir:root,stdin:{contents:fixture,resolveDir:root,loader:'jsx'},outfile:join(tmp,'bundle.js'),
   bundle:true,jsx:'automatic',loader:{'.module.css':'local-css','.svg':'dataurl','.png':'dataurl'},
   define:{'process.env':'{}','process.env.NODE_ENV':'"production"','process.env.NEXT_PUBLIC_PRASARA_JOURNAL_SEARCH':'"1"'},
   plugins:[{name:'isolated-runtime',setup(b){
    b.onResolve({filter:/^(next\/(link|navigation)|@\/lib\/supabase)$/},a=>({path:a.path,namespace:'fixture-mock'}));
    b.onLoad({filter:/.*/,namespace:'fixture-mock'},a=>({
     loader:'jsx',resolveDir:root,contents:a.path==='next/link'
      ?'export default function Link(props){ return <a {...props}/> }'
      :a.path==='next/navigation'
       ?'export const usePathname=()=>window.location.pathname; export const useRouter=()=>({replace:href=>history.replaceState(null,"",href)}); export const useSearchParams=()=>new URLSearchParams(location.search);'
       :fakeRpc
    }));
   }}]});
  srv=createServer((req,res)=>{
   if(req.url==='/bundle.js'||req.url==='/bundle.css'){
    res.setHeader('Content-Type',req.url.endsWith('.js')?'text/javascript':'text/css');
    return res.end(readFileSync(join(tmp,req.url.slice(1))));
   }
   res.setHeader('Content-Type','text/html; charset=utf-8');
   res.end('<!doctype html><html lang="id"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/bundle.css"><div id="root"></div><script src="/bundle.js"></script></html>');
  });
  await new Promise(r=>srv.listen(0,'127.0.0.1',r));
  const base='http://127.0.0.1:'+srv.address().port;
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',args:['--no-sandbox']});
  const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:2});
  // Make it impossible for fixture assets to fetch real business or external data.
  await page.route('**/*',route=>route.request().url().startsWith(base+'/')?route.continue():route.abort());
  const errors=[];
  page.on('pageerror',error=>{errors.push(error);console.error(error);});
  page.setDefaultTimeout(8000);
  await page.goto(base+'/finance');
  await page.getByRole('button',{name:'Mulai uji'}).click();
  await page.getByRole('heading',{name:'Pembukuan Inti',exact:true}).waitFor();
  assert.match(page.url(),/accounting=core/);
  await page.getByRole('button',{name:'Jurnal',exact:true}).click();
  assert.match(page.url(),/accounting=journal/);
  await page.getByRole('button',{name:'Manual',exact:true}).click();
  const search=page.getByRole('searchbox',{name:'Cari jurnal pada periode ini'});
  await search.fill('simpanan');
  await page.getByRole('button',{name:'Cari',exact:true}).click();
  const trigger=page.getByRole('button',{name:/SIM-001/});
  await trigger.click();
  const dialog=page.getByRole('dialog',{name:'SIM-001'});
  await dialog.getByText('Kas Simulasi').waitFor();
  assert.match(page.url(),/accounting=journal/);
  await page.goBack();
  await dialog.waitFor({state:'hidden'});
  assert.match(page.url(),/accounting=journal/);
  assert.equal(await search.inputValue(),'simpanan');
  assert.equal(await page.getByRole('button',{name:'Manual',exact:true}).getAttribute('aria-pressed'),'true');
  await trigger.click();
  await dialog.getByRole('button',{name:'Tutup'}).click();
  await dialog.waitFor({state:'hidden'});
  await page.getByRole('button',{name:'Kembali',exact:true}).click();
  await page.getByRole('heading',{name:'Pembukuan Inti',exact:true}).waitFor();
  assert.match(page.url(),/accounting=core/);
  const calls=await page.evaluate(()=>window.fixtureCalls);
  assert.ok(calls.some(([n,p])=>n==='finance_accounting_journal_search'&&p.p_branch==='SIM-BRANCH'&&p.p_filter==='manual'&&p.p_offset===0));
  assert.deepEqual(errors,[]);
  console.log('PASS: 390px touch fixture; Core → Journal → modal Back; retained filter/search; header Back → Core');
 } finally { await browser?.close(); srv?.close(); rmSync(tmp,{force:true,recursive:true}); }
})().catch(error=>{console.error(error);process.exitCode=1});
