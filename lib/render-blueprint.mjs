// Batas blueprint browser: 3 menit per proyek, 60 detik per scene, Full HD.
export function parse(raw){
 if(raw.length>1000000)throw Error('Blueprint terlalu besar (maks. 1.000.000 karakter).');
 const p=JSON.parse(raw);
 if(!p || ![480,720,1080,1280,1920].includes(p.width)||![480,720,1080,1280,1920].includes(p.height)||p.width*p.height>2073600||![24,30].includes(p.fps))throw Error('Resolusi harus 480–1920 px, maksimal Full HD; FPS 24 atau 30.');
 if(!Array.isArray(p.scenes)||!p.scenes.length||p.scenes.length>60)throw Error('Gunakan 1–60 scene.');
 let total=0;
 for(const s of p.scenes){
  if(!s||typeof s.duration!=='number'||!Number.isFinite(s.duration)||s.duration<0.5||s.duration>60||!Array.isArray(s.layers)||s.layers.length>150)throw Error('Scene: durasi 0,5–60 detik, maksimal 150 layer.');
  total+=s.duration;
  for(const l of s.layers)if(!l||!['text','rect','circle','line'].includes(l.type))throw Error('Layer yang didukung: text, rect, circle, line.');
 }
 if(total>180)throw Error('Durasi total maksimal 180 detik.');
 return {...p,total};
}
