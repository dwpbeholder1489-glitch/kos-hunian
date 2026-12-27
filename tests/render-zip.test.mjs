import test from 'node:test';
import assert from 'node:assert/strict';
import {deflateRawSync,crc32} from 'node:zlib';
import {readZip,sortKit} from '../lib/render-zip.mjs';

// Penulis ZIP minimal (stored/deflate) untuk fixture uji.
function zip(entries){
 const locals=[],centrals=[];let offset=0;
 for(const {path,data,store}of entries){
  const raw=Buffer.from(data),comp=store?raw:deflateRawSync(raw),name=Buffer.from(path),crc=crc32(raw);
  const lh=Buffer.alloc(30);lh.writeUInt32LE(0x04034b50,0);lh.writeUInt16LE(20,4);lh.writeUInt16LE(store?0:8,8);lh.writeUInt32LE(crc,14);lh.writeUInt32LE(comp.length,18);lh.writeUInt32LE(raw.length,22);lh.writeUInt16LE(name.length,26);
  const ch=Buffer.alloc(46);ch.writeUInt32LE(0x02014b50,0);ch.writeUInt16LE(20,4);ch.writeUInt16LE(20,6);ch.writeUInt16LE(store?0:8,10);ch.writeUInt32LE(crc,16);ch.writeUInt32LE(comp.length,20);ch.writeUInt32LE(raw.length,24);ch.writeUInt16LE(name.length,28);ch.writeUInt32LE(offset,42);
  locals.push(lh,name,comp);centrals.push(ch,name);offset+=30+name.length+comp.length;
 }
 const cd=Buffer.concat(centrals),end=Buffer.alloc(22);
 end.writeUInt32LE(0x06054b50,0);end.writeUInt16LE(entries.length,8);end.writeUInt16LE(entries.length,10);end.writeUInt32LE(cd.length,12);end.writeUInt32LE(offset,16);
 return Buffer.concat([...locals,cd,end]);
}
const text=s=>new TextDecoder().decode(s);

test('membaca ZIP stored + deflate, mengabaikan folder, __MACOSX dan file tersembunyi',async()=>{
 const big='x'.repeat(5000);
 const files=await readZip(zip([
  {path:'kit/',data:''},
  {path:'kit/asmaradana.json',data:'{"a":1}'},
  {path:'kit/teks.txt',data:big},
  {path:'kit/gambar.webp',data:'RIFF',store:true},
  {path:'__MACOSX/kit/._gambar.webp',data:'junk'},
  {path:'kit/.DS_Store',data:'junk'},
 ]));
 assert.deepEqual(files.map(f=>f.name),['asmaradana.json','teks.txt','gambar.webp']);
 assert.equal(text(files[0].data),'{"a":1}');
 assert.equal(text(files[1].data),big);
 assert.equal(text(files[2].data),'RIFF');
});

test('mengelompokkan isi kit dan mewajibkan tepat satu blueprint',async()=>{
 const kit=sortKit(await readZip(zip([{path:'a.json',data:'{}'},{path:'b.WEBP',data:'1'},{path:'f.woff2',data:'2'},{path:'m.mp3',data:'3'},{path:'catatan.txt',data:'4'}])));
 assert.deepEqual(Object.fromEntries(Object.entries(kit).map(([k,v])=>[k,v.map(f=>f.name)])),{images:['b.WEBP'],fonts:['f.woff2'],audio:['m.mp3'],blueprint:['a.json'],ignored:['catatan.txt']});
 await assert.rejects(async()=>sortKit(await readZip(zip([{path:'b.webp',data:'1'}]))),/tidak berisi blueprint/);
 await assert.rejects(async()=>sortKit(await readZip(zip([{path:'a.json',data:'{}'},{path:'b.json',data:'{}'}]))),/lebih dari satu/);
 await assert.rejects(async()=>sortKit(await readZip(zip([{path:'x/a.json',data:'{}'},{path:'y/a.json',data:'{}'}]))),/kembar/);
});

test('menolak file yang bukan ZIP atau isinya tidak sesuai ukuran',async()=>{
 await assert.rejects(()=>readZip(Buffer.from('bukan zip sama sekali, hanya teks biasa')),/bukan ZIP/);
 const z=zip([{path:'a.json',data:'{"isi":"panjang sekali"}'}]);
 // ubah ukuran asli di direktori pusat menjadi lebih kecil -> harus ditolak (perlindungan zip bomb)
 const cd=z.indexOf(Buffer.from([0x50,0x4b,0x01,0x02]));z.writeUInt32LE(3,cd+24);
 await assert.rejects(()=>readZip(z),/tidak sesuai ukurannya/);
});
