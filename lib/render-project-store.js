// Local project library. Keyed by authenticated account; not encrypted or synced.
const DB='prasara-render-projects',STORE='projects',MAX_COUNT=20,MAX_BYTES=300*1024*1024;
function open(){
 return new Promise((resolve,reject)=>{const req=indexedDB.open(DB,1);req.onupgradeneeded=()=>{const store=req.result.createObjectStore(STORE,{keyPath:['account','id']});store.createIndex('account','account');};req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);});
}
async function run(mode,fn){
 const db=await open();return new Promise((resolve,reject)=>{let value,failed;
 const tx=db.transaction(STORE,mode),store=tx.objectStore(STORE);
 const fail=e=>{failed=e;try{tx.abort();}catch{}};
 tx.oncomplete=()=>{db.close();resolve(value);};tx.onabort=()=>{db.close();reject(failed||tx.error||Error('Penyimpanan dibatalkan.'));};tx.onerror=()=>{failed=failed||tx.error;};
 try{fn(store,v=>{value=v;},fail);}catch(e){fail(e);}
 });
}
export function listProjects(account){
 return run('readonly',(store,done)=>{const r=store.index('account').getAll(IDBKeyRange.only(account));r.onsuccess=()=>done(r.result.map(({id,title,updated,bytes})=>({id,title,updated,bytes})).sort((a,b)=>b.updated-a.updated));});
}
export function loadProject(account,id){
 return run('readonly',(store,done,fail)=>{const r=store.get([account,id]);r.onsuccess=()=>{if(!r.result)fail(Error('Proyek tidak ditemukan.'));else done(r.result);};});
}
export function saveProject(account,id,title,blob){
 if(!account||!id||!title||!(blob instanceof Blob))throw Error('Data proyek tidak valid.');
 return run('readwrite',(store,done,fail)=>{const r=store.index('account').getAll(IDBKeyRange.only(account));r.onsuccess=()=>{
  const others=r.result.filter(x=>x.id!==id);
  if(others.length>=MAX_COUNT||others.reduce((a,x)=>a+x.bytes,0)+blob.size>MAX_BYTES){fail(Error('Pustaka lokal maksimal 20 proyek atau 300 MiB. Hapus proyek lama atau ekspor cadangan.'));return;}
  const record={account,id,title,updated:Date.now(),bytes:blob.size,blob};const w=store.put(record);w.onsuccess=()=>done({id,title,updated:record.updated,bytes:record.bytes});
 };});
}
export function deleteProject(account,id){return run('readwrite',(store,done)=>{const r=store.delete([account,id]);r.onsuccess=()=>done(true);});}
