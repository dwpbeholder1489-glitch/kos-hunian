// Worker Kasir › Visual: memuat model gambar sekali, lalu mengubah piksel menjadi sidik jari gambar (di luar thread layar).
import * as transformers from '@huggingface/transformers';
import { loadVisualEncoder, MODEL_REVISION } from './kasir-visual-embedding.mjs';

transformers.env.allowLocalModels = false;
transformers.env.useBrowserCache = true; // unduhan pertama ±24 MB, sesudahnya dari cache browser
transformers.env.backends.onnx.wasm.numThreads = 1;
transformers.env.backends.onnx.wasm.proxy = false;
transformers.env.backends.onnx.wasm.wasmPaths = new URL('/visual-runtime-3.8.1/', self.location.origin).href;
let encode;

self.onmessage = async ({ data: { id, pixels } }) => {
  try {
    encode ||= loadVisualEncoder(transformers, {
      revision: MODEL_REVISION,
      device: 'wasm',
      progress_callback: event => {
        if (event.status === 'progress' && event.file?.endsWith('.onnx') && Number.isFinite(event.progress)) {
          self.postMessage({ id, download: Math.round(event.progress) });
        }
      },
    });
    const run = await encode.catch(error => { encode = null; throw error; });
    const vector = pixels ? await run(pixels) : null;
    self.postMessage({ id, vector }, vector ? [vector.buffer] : []);
  } catch (error) {
    self.postMessage({ id, error: error?.message || String(error) });
  }
};
