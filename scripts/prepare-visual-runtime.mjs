import { copyFile,mkdir } from 'node:fs/promises';
const out=new URL('../public/visual-runtime-1.22.0/',import.meta.url);
const modules=new URL('../node_modules/onnxruntime-web/dist/',import.meta.url);
await mkdir(out,{recursive:true});
const files=[
  'ort-wasm-simd-threaded.jsep.mjs','ort-wasm-simd-threaded.jsep.wasm',
  'ort-wasm-simd-threaded.mjs','ort-wasm-simd-threaded.wasm',
];
await Promise.all(files.map(file=>copyFile(new URL(file,modules),new URL(file,out))));
