export const MODEL_ID = 'Xenova/clip-vit-base-patch32';
export const MODEL_REVISION = '6b7c523703ae26e39be4b03774966f8571c7f523';
export const EMBEDDING_VERSION = MODEL_REVISION + ':q8:square-v1';
const DIMENSIONS = 512;

export function normalizeVisualVector(data) {
  if (data?.length !== DIMENSIONS) return null;
  const length = Math.hypot(...data);
  return Number.isFinite(length) && length > 0 ? Float32Array.from(data, value => value / length) : null;
}

export function visualCosine(a, b) {
  let sum = 0;
  for (let i = 0; i < DIMENSIONS; i++) sum += a[i] * b[i];
  return Math.max(-1, Math.min(1, sum));
}

export async function loadVisualEncoder({ AutoProcessor, CLIPVisionModelWithProjection, RawImage }, options) {
  const [processor, model] = await Promise.all([
    AutoProcessor.from_pretrained(MODEL_ID, options),
    CLIPVisionModelWithProjection.from_pretrained(MODEL_ID, { ...options, dtype: 'q8' }),
  ]);
  return async ({ data, width, height }) => {
    // Square padding preserves the whole label for tall bottles and wide multipacks.
    const side = Math.max(width, height);
    const rgb = new Uint8ClampedArray(side * side * 3).fill(255);
    const top = Math.floor((side - height) / 2);
    const left = Math.floor((side - width) / 2);
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      const src = (y * width + x) * 4;
      const dst = ((top + y) * side + left + x) * 3;
      const alpha = data[src + 3] / 255;
      for (let channel = 0; channel < 3; channel++) rgb[dst + channel] = data[src + channel] * alpha + 255 * (1 - alpha);
    }
    const inputs = await processor(new RawImage(rgb, side, side, 3));
    const { image_embeds } = await model(inputs);
    const vector = normalizeVisualVector(image_embeds.data);
    if (!vector) throw new Error('Embedding CLIP tidak valid');
    return vector;
  };
}
