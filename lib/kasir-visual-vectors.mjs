// Aturan Kasir › Visual (kenali kemasan tanpa barcode). Murni (tanpa DOM) agar bisa diuji di Node.
// Bukti utama = kemiripan gambar (cosine sidik jari kamera vs foto katalog). Tulisan kemasan (OCR) hanya pelengkap:
// varian/ukuran yang terbaca dan BERTENTANGAN menyingkirkan kandidat; tulisan yang cocok menambah skor dan memunculkan
// barang yang belum punya foto. Hasil SELALU saran yang dikonfirmasi kasir — tidak pernah masuk keranjang otomatis.
import { catalogNameCandidates, catalogTextEvidence, quickVisualCandidates } from './kasir-visual-match.mjs';
import { visualCosine } from './kasir-visual-embedding.mjs';

// Ambang dari uji 300 produk ritel nyata (RP2K, Des 2026; per bingkai): skor ≥0,60 + selisih ≥0,05 → benar ±87%;
// barang di luar katalog lolos ±15% per bingkai, ditekan lagi oleh syarat 2 bingkai berturut-turut. Ubah hanya dengan uji ulang.
export const VISUAL_RULES = { show: .55, sure: .60, margin: .05, band: .06, max: 5, stableFrames: 2 };

const TEXT_BONUS = { strong: .08, identifying: .04 };
// Barang yang sudah punya foto tapi gambarnya jauh berbeda (< .45) tidak disarankan hanya dari kata nama yang lemah.
const NAME_ONLY_MIN_VISUAL = .45;

// refs = [{ products:[id], vector }]; skor produk = foto terbaik miliknya.
export function searchVisualIndex(query, refs, activeIds) {
  const scores = new Map();
  if (!query) return scores;
  for (const ref of refs) {
    if (!ref?.vector) continue;
    const score = visualCosine(query, ref.vector);
    for (const id of ref.products || []) {
      if (activeIds && !activeIds.has(id)) continue;
      if (score > (scores.get(id) ?? -1)) scores.set(id, score);
    }
  }
  return scores;
}

export function rankVisualCandidates({ products, scores = new Map(), text = '', rules = VISUAL_RULES }) {
  const byId = new Map(products.map(product => [product.id, product]));
  const evidence = text ? catalogTextEvidence(text, products) : null;
  const textHits = text ? quickVisualCandidates(text, products) : [];
  const textById = new Map(textHits.map(hit => [hit.productId, hit]));
  const rows = [];
  for (const [id, visualScore] of scores) {
    const product = byId.get(id);
    const label = evidence?.get(id);
    if (!product || label?.conflict) continue;
    const bonus = label?.strong ? TEXT_BONUS.strong : label?.identifying ? TEXT_BONUS.identifying : 0;
    rows.push({ product, productId: id, visualScore, textStrong: Boolean(label?.strong), score: visualScore + bonus });
  }
  rows.sort((a, b) => b.score - a.score || String(a.productId).localeCompare(String(b.productId)));
  const top = rows[0];
  const margin = top ? top.score - (rows[1]?.score ?? 0) : 0;
  const choices = top && top.visualScore >= rules.show
    ? rows.filter(row => row.visualScore >= rules.show && top.score - row.score <= rules.band) : [];
  // Barang yang tulisannya jelas terbaca tetap disarankan walau belum punya foto (atau fotonya kurang mirip).
  for (const hit of textHits) {
    if (!hit.textStrong || choices.some(row => row.productId === hit.productId)) continue;
    if (evidence?.get(hit.productId)?.conflict) continue;
    choices.push({ product: hit.product, productId: hit.productId, visualScore: scores.get(hit.productId) ?? null, textStrong: true, score: hit.score });
  }
  // Pencocokan NAMA katalog (barang tanpa foto): kata nama yang khas atau dua kata nama terbaca → saran (perlu dipilih kasir).
  if (text) {
    const named = [...textHits.filter(hit => !hit.textStrong), ...catalogNameCandidates(text, products)];
    for (const hit of named.sort((a, b) => b.score - a.score)) {
      if (choices.some(row => row.productId === hit.productId) || evidence?.get(hit.productId)?.conflict) continue;
      const visual = scores.get(hit.productId);
      if (visual != null && visual < NAME_ONLY_MIN_VISUAL) continue;
      choices.push({ product: hit.product, productId: hit.productId, visualScore: visual ?? null, textStrong: false, byName: true, score: hit.score });
    }
  }
  const list = choices.slice(0, rules.max);
  const sure = Boolean(top && list[0]?.productId === top.productId && top.visualScore >= rules.sure && margin >= rules.margin);
  return { choices: list, topId: list[0]?.productId ?? null, sure, margin, top: rows.slice(0, 5), textHits: textById.size };
}

// Saran baru ditampilkan bila kandidat teratas sama pada beberapa bingkai berturut-turut (kamera sedang diarahkan ke barang itu),
// atau langsung bila tulisan kemasan cocok kuat. Saran yang HANYA dari nama (tanpa foto) dihitung per pembacaan tulisan
// (`read`), bukan per bingkai, agar satu bacaan yang sama tidak terhitung dua kali.
export function createVisualStability(frames = VISUAL_RULES.stableFrames) {
  let id = null;
  let count = 0;
  let lastRead;
  return {
    reset() { id = null; count = 0; lastRead = undefined; },
    accept(result, read) {
      const top = result?.choices?.[0];
      if (!top) { id = null; count = 0; lastRead = undefined; return false; }
      const nameOnly = Boolean(top.byName) && read !== undefined;
      if (top.productId !== id) { id = top.productId; count = 1; lastRead = read; }
      else if (!nameOnly || read !== lastRead) { count++; lastRead = read; }
      return count >= frames || Boolean(top.textStrong);
    },
  };
}

// Cakupan katalog untuk ditampilkan ke kasir/pemilik (data nyata dari visual_catalog).
export function visualCoverage(catalog, ready) {
  const products = Number(catalog?.products) || 0;
  const withPhoto = Number(catalog?.with_photo) || 0;
  const refs = catalog?.refs?.length || 0;
  return { products, withPhoto, withoutPhoto: Math.max(0, products - withPhoto), refs, ready: Math.min(ready, refs), pending: Math.max(0, refs - ready) };
}
