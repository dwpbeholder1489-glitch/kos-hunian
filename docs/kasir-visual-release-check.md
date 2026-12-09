# Smart Visual Scanner: review and release gates

The visual experiment does not replace the Barcode or Voice flows. It matches one package at a time, uses the existing cart/price/unit handlers, and plays the existing success beep only after the cart reports a successful addition. The active business supplies the catalogue candidates. No camera image is sent to the embedding model provider or written to photo storage.

## What the pilot does

- Captures distinct frames within the visual guide. YOLOS-Tiny can localize an object; otherwise the guide is used. The compatible crop may be reused briefly if the scene holds steady.
- Runs OCR and SigLIP2 inference independently on the same frame. The raw cosine results are visible independently of OCR and the list of candidates. Results assisted by OCR or image matching can propose up to five products. An explicit conflicting label can prevent a misleading suggestion; lower visual scores are not treated as probabilities.
- Uses the signed-in business to compare 768-dimensional image features with pgvector. Confirmations store a capped secondary reference and do not overwrite the catalogue photo.
- The Visual audit shows camera state, number of frames and successful inferences, object/guide crop, OCR, search, coverage, timings and errors. Keep it closed normally.
- New and edited product/photo rows invalidate an index automatically. Actual inference catch-up runs while a stock-authorized session has the Visual view open and visible. No unattended inference compute has been deployed.

## Release checklist (not a shipped or calibrated claim)

1. Apply the migration to an isolated test database, never to the live shop for a smoke test. Verify role, store scoping, stale-photo refresh, index coverage and variation/duplicates before moving further. See [index contract](kasir-visual-product-index.md).
2. Run the offline [benchmark](../scripts/benchmark-visual-embedding.md). A transformed copy of a source image is only a stress test, not an independent capture.
3. On the device, use a staging business/test cart with representative independent captures of at least 30 genuine products. Separate product IDs and sessions for calibration and holdout. Include bright/dim light, near/far, angle, lookalike variants, unlisted packages, face/back, and same-package hold/re-entry; verify Safari reload/permissions, actual WebGPU/WASM path, and low battery/memory. Record anonymized candidate scores and outcomes, not camera images or business credentials in the repository.
4. Run `node scripts/calibrate-visual-auto.mjs results.json`. Enable an auto-add rule only after review against independent physical-device holdout and live transactional testing. No validated threshold is currently in `lib/kasir-visual-calibration.mjs`; automatic addition from Visual therefore remains off. Confirmation and the Barcode fallback do not depend on that calibration.
5. Measure initial download and ongoing latency on cashier hardware. The quantized SigLIP2 artifact alone is approximately 95 MB (decimal). Browser data failures are expected to fall back to OCR/manual matching rather than hide a camera or model error.

Calibration JSON has `fit` and `validation` lists. Each entry: `captureId`, `sessionId`, `physicalCamera`, `condition` (e.g. `lighting`, `distance`, `angle`), `expectedId` (null for out-of-catalogue), `predictedId`, `indexComplete`, `ocrStrong`, `multiFrame`, `similarity` and `margin` (raw cosine delta against the next catalogue product). Record failed detections as attempted abstentions, rather than omitting them.
