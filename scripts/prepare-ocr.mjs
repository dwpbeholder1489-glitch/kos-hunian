import { copyFile, mkdir } from 'node:fs/promises';

const assets = new URL('../public/ocr-v6/', import.meta.url);
const modules = new URL('../node_modules/', import.meta.url);
const files = {
  'worker.min.js': 'tesseract.js/dist/worker.min.js',
  'worker.min.js.LICENSE.txt': 'tesseract.js/dist/worker.min.js.LICENSE.txt',
  'tesseract-core-lstm.wasm.js': 'tesseract.js-core/tesseract-core-lstm.wasm.js',
  'tesseract-core-simd-lstm.wasm.js': 'tesseract.js-core/tesseract-core-simd-lstm.wasm.js',
  'LICENSE': 'tesseract.js-core/LICENSE',
  'eng.traineddata.gz': '@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz',
};

await mkdir(assets, { recursive: true });
await Promise.all(Object.entries(files).map(([name, source]) => copyFile(new URL(source, modules), new URL(name, assets))));

// Kasir › Visual: runtime ONNX (WASM) dari pustaka model yang dikunci, disajikan dari origin aplikasi.
const visualRuntime = new URL('../public/visual-runtime-3.8.1/', import.meta.url);
await mkdir(visualRuntime, { recursive: true });
await Promise.all(['ort-wasm-simd-threaded.jsep.mjs', 'ort-wasm-simd-threaded.jsep.wasm'].map((file) =>
  copyFile(new URL('@huggingface/transformers/dist/' + file, modules), new URL(file, visualRuntime))));
