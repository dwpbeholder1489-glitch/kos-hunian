# Offline visual embedding check

From the project root, use Node 22+ and install the locked dependencies. Supply a **private** manifest with references and queries; do not commit photos, image paths, vectors, or per-product result files.

```bash
node scripts/benchmark-visual-embedding.mjs \
  --manifest=/private/products.json --model=/private/vision_model_quantized.onnx \
  --output=/private/visual-report.json
```

Omit `--model` to let the shared PRASARA runtime fetch its pinned artifact, or use `--no-synthetic` to skip generated light/scale/angle variations. A model artifact does not contain or receive local photos. For a strictly offline test, supply the local pinned model matching the runtime and either keep `detect` off or provide the pinned localization artifact via `--detector=/private/model_quantized.onnx`.

```json
{
  "description": "Private fixture provenance and capture conditions",
  "items": [
    {
      "id": "sku-a",
      "group": "variant-family",
      "ref": {"path": "a-catalog.jpg", "captureId": "catalog-a"},
      "queries": [
        {"path": "a-other-front.jpg", "captureId": "capture-a-2", "kind": "separate-front"},
        {"path": "a-package-back.jpg", "captureId": "capture-a-3", "kind": "rear"}
      ]
    }
  ]
}
```

Use unique IDs, and include at least two products. Every reference/query may optionally specify a fractional `crop: [x,y,width,height]`. For genuine query rows the runner rejects identical files or reused capture IDs; assign capture IDs according to actual provenance, not image encodings. `group` identifies visually confusable variants. The set should also include unambiguous negatives from similar packaging within each group, and separate photos of products not in the catalogue if testing open-set rejection. Synthetic brightness, scale and rotation reuse the underlying reference image; they are robustness stress cases only, **never** evidence of real camera or catalogue accuracy.

Report top-1/top-5 by held-out view type, positive and negative cosine scores, signed nearest-rival and hard-negative margins, and p50/p95 extraction and search latency. The optional `--probe-similarity=.85` and `--probe-margin=.035` measure a score-only probe; they are **not** a deployed automatic-add rule. Do not choose a threshold from these same photos and call that validation. Use fresh SKU/capture-separated trials plus unknown products and on-device camera/OCR testing before raising automation.

The report includes a leave-one-SKU-out rejection probe: each genuine reference is compared with all *other* SKUs, retaining visually related variants as negatives. This does not replace fresh off-catalog camera trials.

Optional `--ocr` measures local Tesseract CLI with default `eng` and PSM 11 and can use `ocrTerms` on the item or on individual queries for exact normalized phrase recall. It does not store raw OCR text and is not a substitute for browser camera OCR/preprocessing tests. Latency is reported separately from image embedding, not included in embedding end-to-end timing. `--quiet` suppresses progress messages.
