// Pembaca ZIP kecil untuk "Impor kit" Render Studio 2D: tanpa paket npm, memakai
// DecompressionStream('deflate-raw') bawaan browser (Safari 16.4+, Chrome 80+) dan Node 18+.
// Hanya membaca isi ke memori; nama folder di dalam ZIP diabaikan (yang dipakai nama file).
export const KIT_LIMITS={zipBytes:80*1024*1024,entries:80,entryBytes:30*1024*1024,totalBytes:160*1024*1024};

const u16=(b,o)=>b[o]|b[o+1]<<8;
const u32=(b,o)=>(b[o]|b[o+1]<<8|b[o+2]<<16|b[o+3]<<24)>>>0;

async function inflate(data,expected){
 if(typeof DecompressionStream==='undefined')throw Error('Browser ini belum bisa membuka ZIP. Perbarui iOS/Chrome atau impor file satu per satu.');
 const stream=new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
 const reader=stream.getReader(),parts=[];let size=0;
 for(;;){const {done,value}=await reader.read();if(done)break;size+=value.length;
  if(size>expected||size>KIT_LIMITS.entryBytes){await reader.cancel().catch(()=>{});throw Error('Isi ZIP tidak sesuai ukurannya.');}
  parts.push(value);}
 const out=new Uint8Array(size);let o=0;for(const p of parts){out.set(p,o);o+=p.length;}
 return out;
}

/** Mengembalikan [{name, data:Uint8Array}] untuk setiap file (bukan folder, bukan file tersembunyi/__MACOSX). */
export async function readZip(buffer){
 const b=new Uint8Array(buffer);
 if(b.length>KIT_LIMITS.zipBytes)throw Error('ZIP maksimal 80 MB.');
 let eocd=-1;
 for(let i=b.length-22;i>=Math.max(0,b.length-22-65535);i--)if(u32(b,i)===0x06054b50){eocd=i;break;}
 if(eocd<0)throw Error('File ini bukan ZIP yang valid.');
 const count=u16(b,eocd+10),cdOffset=u32(b,eocd+16);
 if(count===0xffff||cdOffset===0xffffffff)throw Error('ZIP64 belum didukung. Buat ulang ZIP yang lebih kecil.');
 if(count>KIT_LIMITS.entries)throw Error('ZIP berisi terlalu banyak file (maks. '+KIT_LIMITS.entries+').');
 const files=[];let p=cdOffset,total=0;
 for(let n=0;n<count;n++){
  if(p+46>b.length||u32(b,p)!==0x02014b50)throw Error('Daftar isi ZIP rusak.');
  const flags=u16(b,p+8),method=u16(b,p+10),csize=u32(b,p+20),usize=u32(b,p+24),nlen=u16(b,p+28),xlen=u16(b,p+30),clen=u16(b,p+32),local=u32(b,p+42);
  const path=new TextDecoder().decode(b.subarray(p+46,p+46+nlen));p+=46+nlen+xlen+clen;
  const name=path.split('/').pop();
  if(!name||path.endsWith('/')||path.startsWith('__MACOSX/')||name.startsWith('.'))continue;
  if(flags&1)throw Error('ZIP bersandi belum didukung: '+name);
  if(usize>KIT_LIMITS.entryBytes)throw Error('File di dalam ZIP terlalu besar (maks. 30 MB): '+name);
  total+=usize;if(total>KIT_LIMITS.totalBytes)throw Error('Total isi ZIP melebihi 160 MB.');
  if(local+30>b.length||u32(b,local)!==0x04034b50)throw Error('Isi ZIP rusak: '+name);
  const start=local+30+u16(b,local+26)+u16(b,local+28),raw=b.subarray(start,start+csize);
  if(start+csize>b.length)throw Error('Isi ZIP terpotong: '+name);
  let data;
  if(method===0)data=raw.slice();
  else if(method===8)data=await inflate(raw,usize);
  else throw Error('Metode kompresi ZIP belum didukung: '+name);
  if(data.length!==usize)throw Error('Isi ZIP tidak sesuai ukurannya: '+name);
  files.push({name,data});
 }
 return files;
}

const KIND=[['images',/\.(png|jpe?g|webp|gif)$/i],['fonts',/\.(ttf|otf|woff2?)$/i],['audio',/\.(mp3|wav|m4a|ogg|aac)$/i],['blueprint',/\.json$/i]];
/** Kelompokkan isi kit; tepat satu blueprint .json wajib ada, nama file tidak boleh kembar. */
export function sortKit(files){
 const kit={images:[],fonts:[],audio:[],blueprint:[],ignored:[]},seen=new Set();
 for(const f of files){
  if(seen.has(f.name))throw Error('Nama file kembar di dalam ZIP: '+f.name);seen.add(f.name);
  const k=KIND.find(([,re])=>re.test(f.name));(k?kit[k[0]]:kit.ignored).push(f);
 }
 if(kit.blueprint.length!==1)throw Error(kit.blueprint.length?'ZIP berisi lebih dari satu file .json; sisakan satu blueprint.':'ZIP tidak berisi blueprint .json.');
 return kit;
}
