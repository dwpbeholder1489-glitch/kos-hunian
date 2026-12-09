# Kasir Visual: embedding index and access contract

This migration adds two private tables and five business-scoped RPCs. Apply it to a Supabase **test/staging** database before rollout, with pgvector in the standard `extensions` schema (0.8+ recommended). It is additive, does not touch sales, prices, stock or existing media files, and does not require a service-role key in the browser.

## Model and source

- The only accepted model key is `siglip2-base-p16-224-q8-v1` (Apache-2.0 licensed Google SigLIP2 B/16 224px, quantized vision ONNX). Input and output embeddings must come from the same preprocessing and model. Each `p_vector` is a flat JSON array of 768 finite numbers, with approximately unit L2 norm. Distance is cosine (0 closest; 2 opposite).
- Each uploaded, nondeleted thumbnail genuinely linked to an active product contributes a separate reference. `sourceToken` binds a product, its identity metadata, its media ID, source paths and upload revision. Stock, price, and photo reorder don't cause re-indexing; photo replacement, unlink, product rename, variant/brand metadata updates, and product deactivation do. Old vectors are immediately excluded from searches and stale upserts cannot replace newer references.
- No images, OCR, actor metadata or raw frames are kept in the index. Adaptive embeddings are separate, only submitted after explicit selection and only when they agree with an indexed photo. They are deduplicated/rate-limited and capped at four per product and 400 per business. Adaptive signals can slightly rerank results but never replace the returned independent photo distance or authorize automatic addition.

## RPC contract

All calls use the signed-in user's existing authorization and the active business UUID `p_kos`. Supply `p_model` on every call. Anonymous calls and direct reads/writes of the tables are denied. Existing active-member business scoping, business suspension, and closure apply.

| RPC | Additional parameters | Result | Area |
|---|---|---|---|
| `kasir_visual_status` | — | `{total,indexed,pending,activeProducts,indexedProducts,missingPhotos,canIndex}` | `sell` or `stock` |
| `kasir_visual_pending` | `p_after` cursor or null; `p_limit` default 20, max 40 | `{items:[{productId,mediaId,sourceToken,thumbPath}],nextCursor}` | `stock` |
| `kasir_visual_upsert` | `p_product,p_source,p_vector` | `{productId,stored,reason}`; reason can be `stale_source` or `already_indexed` | `stock` |
| `kasir_visual_search` | `p_vector,p_limit` default 6, max 12 | `{matches:[{productId,distance,learnedDistance,photoReady}]}` | `sell` or `stock` |
| `kasir_visual_confirm` | `p_product,p_vector` | `{productId,stored,reason?}`; unsuccessful reasons include `reference_not_confirmed` and `duplicate` | `sell` |

Status `total`, `indexed`, and `pending` count photos. `missingPhotos` counts active products without any valid linked thumbnail; `indexedProducts` counts products with at least one current descriptor. Pending cursors are opaque text. Start at null, follow `nextCursor`, and start a subsequent pass at null to catch changed sources, including ones preceding the previous cursor. Capture/inference uses the returned `thumbPath` for the current token. Treat expired tokens as retryable. Search deduplicates products, computes the nearest current catalog photo distance, and returns optional separately contributed adaptive distance.

The HNSW indexes use cosine operators. The current RPC intentionally ranks exactly within the business and reconciles current photo revisions first (safe top-K, no approximate global filter that could omit a close local contender). Benchmark tenant-scoped or partitioned ANN with recall tests before replacing this exact path for very large catalogs.

## What runs automatically

SQL triggers invalidate stale references and the pending RPC immediately exposes changed or new photos. **Image inference is browser-driven** while a signed-in stock-authorized session works the queue. The database does not execute SigLIP2 or autonomously infer photos overnight. A future unattended worker would need separately deployed inference compute, predictable egress/model/cache, retry/dead-letter queue and a scoped identity. An embedding is a candidate signal, not authority to change a transaction.

## Tests

Run `psql -X -v ON_ERROR_STOP=1 -f supabase/tests/kasir_visual_product_index.sql` against an isolated database with the migrations. Fixtures roll back. Tests cover anonymous/direct permissions, cross-business read/write, sell/stock separation, valid vector/unknown model/zero/wrong-size rejection, all photos across cursor pages, deduplication, adaptive caps, stale replacement at the same path, and changed product metadata.
