// Aturan Kasir › Visual (kenali kemasan tanpa barcode). Murni (tanpa DOM) agar bisa diuji di Node.
// Bukti utama = kemiripan gambar (cosine sidik jari kamera vs foto katalog). Tulisan kemasan (OCR) hanya pelengkap:
// varian/ukuran yang terbaca dan BERTENTANGAN menyingkirkan kandidat; tulisan yang cocok menambah skor dan memunculkan
// barang yang belum punya foto. Hasil SELALU saran yang dikonfirmasi kasir — tidak pernah masuk keranjang otomatis.
import { catalogNameCandidates, catalogNameFamily, catalogTextEvidence, quickVisualCandidates } from './kasir-visual-match.mjs';
import { visualCosine } from './kasir-visual-embedding.mjs';

// Ambang dari uji 300 produk ritel nyata (RP2K, Des 2026; per bingkai): skor ≥0,60 + selisih ≥0,05 → benar ±87%;
// barang di luar katalog lolos ±15% per bingkai, ditekan lagi oleh syarat 2 bingkai berturut-turut. Ubah hanya dengan uji ulang.
export const VISUAL_RULES = { show: .55, sure: .60, margin: .05, band: .06, max: 5, stableFrames: 2 };

const TEXT_BONUS = { strong: .08, identifying: .04 };
// Barang yang sudah punya foto tapi gambarnya jauh berbeda (< .45) tidak disarankan hanya dari kata nama yang lemah.
const NAME_ONLY_MIN_VISUAL = .45;
// Satu keluarga merek (mis. 10 varian Good Day) boleh tampil semua agar varian yang benar tidak terpotong; diurutkan gambar.
const FAMILY_MAX = 10;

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

// complete = semua foto katalog sudah punya sidik jari. Selama belum lengkap, tebakan yang HANYA dari gambar tidak ditampilkan:
// barang yang sebenarnya mungkin belum dihitung, sehingga "yang paling mirip" bisa barang lain (kasus Good Day → Top White).
// Bila tulisan kemasan menunjuk satu KELUARGA nama (mis. "Good Day"), saran gambar dari merek lain disingkirkan dan anggota
// keluarga diurutkan menurut kemiripan gambarnya (yang belum punya sidik jari menyusul dari nama).
export function rankVisualCandidates({ products, scores = new Map(), text = '', rules = VISUAL_RULES, complete = true }) {
  const byId = new Map(products.map(product => [product.id, product]));
  const evidence = text ? catalogTextEvidence(text, products) : null;
  const textHits = text ? quickVisualCandidates(text, products) : [];
  const textById = new Map(textHits.map(hit => [hit.productId, hit]));
  const family = text ? catalogNameFamily(text, products) : null;
  const all = [];
  for (const [id, visualScore] of scores) {
    const product = byId.get(id);
    const label = evidence?.get(id);
    if (!product || label?.conflict) continue;
    const bonus = label?.strong ? TEXT_BONUS.strong : label?.identifying ? TEXT_BONUS.identifying : 0;
    const supported = Boolean(label?.strong || label?.identifying || family?.ids.has(id));
    all.push({ product, productId: id, visualScore, textStrong: Boolean(label?.strong), supported, score: visualScore + bonus });
  }
  all.sort((a, b) => b.score - a.score || String(a.productId).localeCompare(String(b.productId)));
  // Di luar keluarga nama yang terbaca → bukan barang ini. Indeks belum lengkap → hanya yang didukung tulisan.
  const rows = all.filter(row => (!family || row.supported) && (complete || row.supported));
  const top = rows[0];
  const margin = top ? top.score - (rows[1]?.score ?? 0) : 0;
  let choices;
  if (family) {
    const nameScore = new Map();
    for (const hit of [...textHits, ...catalogNameCandidates(text, products)]) {
      nameScore.set(hit.productId, Math.max(nameScore.get(hit.productId) ?? 0, hit.score));
    }
    choices = [...family.ids].flatMap(id => {
      const product = byId.get(id);
      const visual = scores.get(id);
      if (!product || evidence?.get(id)?.conflict || (visual != null && visual < NAME_ONLY_MIN_VISUAL)) return [];
      const label = evidence?.get(id);
      return [{ product, productId: id, visualScore: visual ?? null, textStrong: Boolean(label?.strong), byName: visual == null,
        score: (visual ?? 0) + (nameScore.get(id) ?? 0) * .01 }];
    }).sort((a, b) => (b.visualScore ?? -1) - (a.visualScore ?? -1) || b.score - a.score
      || String(a.product.name).localeCompare(String(b.product.name), 'id'));
  } else {
    choices = top && top.visualScore >= rules.show
      ? rows.filter(row => row.visualScore >= rules.show && top.score - row.score <= rules.band) : [];
  }
  // Barang yang tulisannya jelas terbaca tetap disarankan walau belum punya foto (atau fotonya kurang mirip).
  for (const hit of textHits) {
    if (!hit.textStrong || choices.some(row => row.productId === hit.productId)) continue;
    if (evidence?.get(hit.productId)?.conflict) continue;
    choices.push({ product: hit.product, productId: hit.productId, visualScore: scores.get(hit.productId) ?? null, textStrong: true, score: hit.score });
  }
  // Pencocokan NAMA katalog (barang tanpa foto): kata nama yang khas atau dua kata nama terbaca → saran (perlu dipilih kasir).
  if (text && !family) {
    const named = [...textHits.filter(hit => !hit.textStrong), ...catalogNameCandidates(text, products)];
    for (const hit of named.sort((a, b) => b.score - a.score)) {
      if (choices.some(row => row.productId === hit.productId) || evidence?.get(hit.productId)?.conflict) continue;
      const visual = scores.get(hit.productId);
      if (visual != null && visual < NAME_ONLY_MIN_VISUAL) continue;
      choices.push({ product: hit.product, productId: hit.productId, visualScore: visual ?? null, textStrong: false, byName: true, score: hit.score });
    }
  }
  const list = choices.slice(0, family ? Math.max(rules.max, FAMILY_MAX) : rules.max);
  const sure = Boolean(top && list[0]?.productId === top.productId && top.visualScore >= rules.sure && margin >= rules.margin);
  return { choices: list, topId: list[0]?.productId ?? null, sure, margin, top: all.slice(0, 5), textHits: textById.size,
    family: family ? family.ids.size : 0 };
}

// Saran baru ditampilkan bila kandidat teratas sama pada beberapa bingkai berturut-turut (kamera sedang diarahkan ke barang itu),
// atau langsung bila tulisan kemasan cocok kuat. Saran yang HANYA dari nama (tanpa foto) dihitung per pembacaan tulisan
// (`read`), bukan per bingkai, agar satu bacaan yang sama tidak terhitung dua kali. Saran dari GAMBAR baru lolos setelah
// tulisan kemasan dibaca minimal sekali sejak kandidat itu muncul (`fresh` = bingkai ini ikut dibaca), supaya merek yang
// terbaca sempat menyingkirkan tebakan gambar yang salah sebelum saran muncul dan kamera berhenti.
export function createVisualStability(frames = VISUAL_RULES.stableFrames) {
  let id = null;
  let count = 0;
  let lastRead;
  let needRead;
  return {
    reset() { id = null; count = 0; lastRead = undefined; needRead = undefined; },
    // true = kandidat gambar sedang menunggu pembacaan tulisan; pemanggil sebaiknya membaca tulisan pada bingkai berikutnya.
    waitingRead(read) { return id !== null && needRead !== undefined && read !== undefined && read < needRead; },
    accept(result, read, fresh = true) {
      const top = result?.choices?.[0];
      if (!top) { id = null; count = 0; lastRead = undefined; needRead = undefined; return false; }
      const nameOnly = Boolean(top.byName) && read !== undefined;
      if (top.productId !== id) {
        id = top.productId; count = 1; lastRead = read;
        needRead = read === undefined ? undefined : read + (fresh ? 0 : 1);
      }
      else if (!nameOnly || read !== lastRead) { count++; lastRead = read; }
      if (top.textStrong) return true;
      const visualOnly = !top.byName && read !== undefined && needRead !== undefined;
      return count >= frames && (!visualOnly || read >= needRead);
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
