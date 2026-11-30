// Saran Belanja — SATU-SATUNYA tempat rumus proyeksi stok, jumlah beli, anggaran, dan pilihan keranjang.
// Data mentah dari RPC buy_plan_data (laju jual bersih, stok, pemasok, satuan, harga, pesanan berjalan) & buy_budget (kas, kewajiban).
// Semua fungsi murni (tanpa efek samping): melihat/mengubah saran TIDAK mengubah stok maupun kas.

export const WINDOWS = [14, 28, 56, 90];
export const DEFAULTS = {
  days: 28,          // periode penjualan (hari penuh)
  cover: 7,          // target: stok cukup N hari setelah kiriman tiba
  nextTrip: 7,       // kulakan berikutnya N hari lagi
  lead: '',          // asumsi waktu kirim (hari) bila belum diketahui — kosong = tidak dipakai
  reserve: '',       // cadangan operasional yang dipertahankan (Rp)
  cap: '',           // batas belanja manual (Rp) — mengganti anggaran hitungan
  oblDays: 14,       // periode kewajiban jatuh tempo
  account: 'semua',  // kas | bank | semua
  obl: { utang: true, pinjaman: true, pajak: true },
};
export const EARLY = { exposure: 14, soldDays: 4 };   // di bawah ini = "Perkiraan awal"

export const STATUS = {
  habis: { label: 'Stok habis', tone: 'red', rank: 0 },
  mendesak: { label: 'Mendesak', tone: 'red', rank: 1 },
  minimum: { label: 'Di bawah minimum', tone: 'gold', rank: 2 },
  pesan: { label: 'Pesan kulakan ini', tone: 'green', rank: 3 },
  lead: { label: 'Isi waktu kirim', tone: 'gold', rank: 4 },
  nanti: { label: 'Bisa kulakan berikutnya', tone: 'blue', rank: 5 },
  nodata: { label: 'Belum ada penjualan', tone: 'muted', rank: 6 },
  aman: { label: 'Stok cukup', tone: 'muted', rank: 7 },
};

const r3 = (v) => Math.round(v * 1000) / 1000;
const r2 = (v) => Math.round(v * 100) / 100;
const num = (v) => (v === '' || v == null || !Number.isFinite(Number(v)) ? null : Number(v));
const dayMs = 86_400_000;
export const daysBetween = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / dayMs);
export const addDays = (iso, n) => new Date(Date.parse(iso) + Math.round(n) * dayMs).toISOString().slice(0, 10);

// ---------- Simulasi stok (model "penjualan hilang": stok tidak pernah minus) ----------
// events = [{ day, qty }] kedatangan pada hari ke-N dari sekarang (diterima di AWAL hari itu, setelah penjualan hari sebelumnya).
export function balanceAt(start, rate, events, t) {
  let bal = Math.max(0, start); let last = 0;
  for (const e of events) {
    if (e.day > t) break;
    bal = Math.max(0, bal - rate * (e.day - last)) + e.qty; last = e.day;
  }
  return r3(Math.max(0, bal - rate * (t - last)));
}
// Waktu pertama (hari, boleh pecahan) saldo turun ke ≤ level. null = tidak pernah (laju 0).
export function timeTo(start, rate, events, level = 0) {
  let bal = start; let last = 0;
  if (bal <= level) return 0;
  for (const e of [...events, { day: Infinity, qty: 0 }]) {
    if (rate > 0 && bal - rate * (e.day - last) <= level) return r3(last + (bal - level) / rate);
    if (e.day === Infinity) return null;
    bal = Math.max(0, bal - rate * (e.day - last)) + e.qty; last = e.day;
    if (bal <= level) return e.day;
  }
  return null;
}
// Lama stok kosong (hari) di rentang [0, t]
export function emptyTime(start, rate, events, t) {
  if (rate <= 0) return start <= 0 ? t : 0;
  let bal = Math.max(0, start); let last = 0; let empty = 0;
  for (const e of [...events.filter((x) => x.day <= t), { day: t, qty: 0 }]) {
    const span = e.day - last;
    const lasts = bal / rate;
    if (lasts < span) empty += span - lasts;
    bal = Math.max(0, bal - rate * span) + e.qty; last = e.day;
  }
  return r3(empty);
}

// ---------- Laju jual ----------
export function demandOf(row) {
  const d = row.demand28 || {};
  const exposure = Number(d.exposure_days) || 0;
  const net = Math.max(0, Number(d.sold_net) || 0);
  const rate = exposure > 0 && net > 0 ? net / exposure : 0;
  return {
    rate, exposure, net, gross: Number(d.sold_gross) || 0, returned: Number(d.returned) || 0,
    window: Number(d.window_days) || 0, emptyDays: Number(d.empty_days) || 0, soldDays: Number(d.sold_days) || 0,
    early: rate > 0 && (exposure < EARLY.exposure || (Number(d.sold_days) || 0) < EARLY.soldDays),
  };
}

// Waktu kirim: pengaturan pemasok/barang atau rata-rata riwayat (server), 1 riwayat penerimaan, lalu asumsi pemilik.
export function leadOf(row, assumption) {
  if (row.lead != null) return { days: Number(row.lead), source: row.lead_source || 'supplier' };
  const samples = row.lead_samples || [];
  if (samples.length === 1 && samples[0].days != null) return { days: Math.max(0, Number(samples[0].days)), source: 'receipt1' };
  const a = num(assumption);
  if (a != null && a >= 0) return { days: Math.round(a), source: 'asumsi' };
  return { days: null, source: null };
}

export function inboundOf(row, today) {
  const known = []; let uncertain = 0; const list = [];
  for (const o of row.inbound || []) {
    const qty = Number(o.qty) || 0;
    if (!o.date || o.date < today) { uncertain += qty; list.push({ ...o, qty, day: null }); continue; }
    const day = daysBetween(today, o.date);
    known.push({ day, qty }); list.push({ ...o, qty, day });
  }
  known.sort((a, b) => a.day - b.day);
  const merged = [];
  for (const e of known) { const prev = merged.at(-1); if (prev && prev.day === e.day) prev.qty = r3(prev.qty + e.qty); else merged.push({ ...e }); }
  return { events: merged, uncertain: r3(uncertain), list };
}

// Satuan beli bawaan: satuan pemasok; bila belum ada, kemasan terbesar yang tidak melebihi kebutuhan.
export function defaultUnit(row, needBase) {
  const units = row.units || [];
  if (!units.length) return null;
  if (row.supplier_unit) { const u = units.find((x) => x.name === row.supplier_unit); if (u) return u; }
  const fit = units.filter((u) => Number(u.factor) <= Math.max(needBase, 0)).sort((a, b) => Number(b.factor) - Number(a.factor));
  return fit[0] || [...units].sort((a, b) => Number(a.factor) - Number(b.factor))[0];
}

// Jumlah kemasan untuk kebutuhan dasar: dibulatkan ke atas, minimal pesan pemasok, dan batas stok maksimum (bila diisi).
export function packsFor(needBase, unit, room = null) {
  if (!unit || needBase <= 0) return 0;
  const f = Number(unit.factor) || 1;
  const moq = Math.ceil(Number(unit.moq) || 0);
  let n = Math.max(Math.ceil(r3(needBase / f)), moq);
  if (room != null) { const most = Math.floor(r3(room / f)); n = most >= Math.max(moq, 1) ? Math.min(n, most) : 0; }
  return n;
}

// ---------- Rencana per produk ----------
export function planProduct(row, ctx) {
  const today = ctx.today;
  const cover = Math.max(1, Number(ctx.cover) || DEFAULTS.cover);
  const trip = Math.max(0, num(ctx.nextTrip) ?? DEFAULTS.nextTrip);
  const available = r3(Number(row.stock) - Number(row.reserved || 0) - Number(row.held || 0));
  const min = Number(row.min_stock) > 0 ? Number(row.min_stock) : 0;
  const dem = demandOf(row);
  const rate = dem.rate;
  const lead = leadOf(row, ctx.lead);
  const inb = inboundOf(row, today);
  const L = lead.days;
  const base = {
    ...row, available, min, minSet: min > 0, demand: dem, rate, lead, inbound: inb,
    daysLeft: rate > 0 ? r3(Math.max(available, 0) / rate) : null,
    belowMin: min > 0 && available <= min,
  };
  // Kebutuhan dasar untuk h hari setelah kiriman (penjualan h hari + stok minimum − saldo saat tiba − kedatangan lain di rentang itu).
  const needFor = (h) => {
    if (L == null) return null;
    const atArrival = balanceAt(available, rate, inb.events, L);
    const later = inb.events.filter((e) => e.day > L && e.day <= L + h).reduce((s, e) => s + e.qty, 0);
    return r3(Math.max(0, rate * h + min - atArrival - later));
  };
  const room = row.max_stock == null || L == null ? null : Math.max(0, Number(row.max_stock) - balanceAt(available, rate, inb.events, L));

  let status; let need = 0; let atArrival = null; let gap = 0; let orderIn = null; let tMin = null;
  if (rate <= 0) {
    // Tanpa penjualan: tidak mengarang tanggal habis. Stok minimum (bila diisi) menjadi satu-satunya dasar jumlah.
    const inboundAll = inb.events.reduce((s, e) => s + e.qty, 0);
    need = min > 0 ? r3(Math.max(0, min - available - inboundAll)) : 0;
    status = available <= 0 ? 'habis' : min > 0 && available <= min ? 'minimum' : 'nodata';
    atArrival = available;
  } else if (L == null) {
    status = available <= 0 ? 'habis' : 'lead'; need = null;
  } else {
    atArrival = balanceAt(available, rate, inb.events, L);
    gap = emptyTime(available, rate, inb.events, L);
    tMin = timeTo(available, rate, inb.events, min);
    orderIn = tMin == null ? null : r3(tMin - L);
    need = needFor(cover);
    if (available <= 0) status = 'habis';
    else if (gap > 0) status = 'mendesak';
    else if (tMin != null && tMin < trip + L) status = base.belowMin ? 'minimum' : 'pesan';
    else if (need > 0 || needFor(cover + trip) > 0) status = 'nanti';   // belum perlu sekarang, perlu di kulakan berikutnya
    else status = 'aman';
  }
  const shown = status === 'nanti' && !need ? needFor(cover + trip) : need;
  const unit = defaultUnit(row, shown || 0);
  const packs = packsFor(shown || 0, unit, room);
  return { ...base, L, status, need, atArrival, gap, tMin, orderIn, room, unit, packs, needFor,
    orderBy: orderIn == null ? null : addDays(today, Math.max(0, Math.floor(orderIn))),
    emptyOn: base.daysLeft == null ? null : addDays(today, Math.floor(base.daysLeft)),
    rank: STATUS[status].rank };
}

// Urutan urgensi: status, lalu waktu sampai batas, lalu laju jual tertinggi.
export function byUrgency(a, b) {
  return a.rank - b.rank || (a.tMin ?? a.daysLeft ?? Infinity) - (b.tMin ?? b.daysLeft ?? Infinity) || b.rate - a.rate || String(a.name).localeCompare(String(b.name), 'id');
}

// Hasil satu baris keranjang: total dasar, subtotal, saldo setelah kiriman tiba, dan berapa hari stok bertahan setelah tiba.
export function lineResult(plan, unitName, count, priceOverride) {
  const unit = (plan.units || []).find((u) => u.name === unitName) || plan.unit;
  const n = Math.max(0, Number(count) || 0);
  const factor = Number(unit?.factor) || 1;
  const qtyBase = r3(n * factor);
  const priceN = num(priceOverride) ?? num(unit?.price);
  const subtotal = priceN == null ? null : r2(n * priceN);
  let after = null; let lasts = null;
  if (plan.L != null && plan.atArrival != null) {
    after = r3(plan.atArrival + qtyBase);
    if (plan.rate > 0) {
      const later = plan.inbound.events.filter((e) => e.day > plan.L).map((e) => ({ day: e.day - plan.L, qty: e.qty }));
      lasts = timeTo(after, plan.rate, later, 0);
    }
  } else if (plan.rate <= 0) after = r3(plan.available + qtyBase);
  return { unit, count: n, factor, qtyBase, price: priceN, subtotal, after, lasts, priceSource: num(priceOverride) != null ? 'manual' : unit?.price_source || null };
}

// ---------- Anggaran ----------
export function budgetOf(b, s) {
  const cap = num(s.cap);
  const reserve = Math.max(0, num(s.reserve) ?? 0);
  if (!b?.allowed) return { known: false, balance: null, obligations: null, reserve, computed: null, cap, budget: cap, source: cap != null ? 'manual' : 'none', lines: [] };
  const kas = Number(b.kas) || 0; const bank = Number(b.bank) || 0;
  const balance = s.account === 'kas' ? kas : s.account === 'bank' ? bank : kas + bank;
  const k = b.kewajiban || {};
  const parts = [
    ['utang', 'Utang pemasok', Number(k.utang_usaha) || 0, k.supplier || []],
    ['pinjaman', 'Cicilan pinjaman', Number(k.pinjaman) || 0, k.loans || []],
    ['pajak', 'Utang pajak', Number(k.pajak) || 0, []],
  ].map(([key, label, amount, items]) => ({ key, label, amount: r2(amount), items, on: s.obl?.[key] !== false }));
  const obligations = r2(parts.filter((p) => p.on).reduce((t, p) => t + p.amount, 0));
  const computed = r2(balance - obligations - reserve);
  return { known: true, kas, bank, balance: r2(balance), obligations, parts, reserve, computed, cap,
    budget: cap != null ? cap : computed, source: cap != null ? 'manual' : 'kas', until: b.until, days: b.days,
    capOverCash: cap != null && cap > computed };
}

export function cartTotals(lines, budget) {
  const priced = lines.filter((l) => l.subtotal != null);
  const total = r2(priced.reduce((t, l) => t + l.subtotal, 0));
  const missing = lines.filter((l) => l.count > 0 && l.subtotal == null).length;
  return {
    total, missing,
    sisaKas: budget.balance == null ? null : r2(budget.balance - total),
    sisaAnggaran: budget.budget == null ? null : r2(budget.budget - total),
    fits: budget.budget == null || missing > 0 ? null : total <= budget.budget,
  };
}

// ---------- Pilihan keranjang (Hemat Kas / Seimbang / Stok Lebih Lama) ----------
const NEEDS_NOW = new Set(['habis', 'mendesak', 'minimum', 'pesan']);
export const OPTION_INFO = {
  hemat: { name: 'Hemat Kas', what: 'Barang yang perlu dibeli sekarang, cukup sampai kulakan berikutnya tiba.' },
  seimbang: { name: 'Seimbang', what: 'Barang yang perlu dibeli sekarang, cukup sesuai target setelah kiriman tiba.' },
  lama: { name: 'Stok Lebih Lama', what: 'Termasuk barang yang masih bisa menunggu, cukup sampai target + satu jadwal kulakan.' },
};

function packsForHorizon(p, h) {
  const n = p.rate > 0 ? p.needFor(h) : p.need;
  return packsFor(n || 0, p.unit, p.room);
}

export function buildOption(key, plans, budget, ctx) {
  const cover = Math.max(1, Number(ctx.cover) || DEFAULTS.cover);
  const trip = Math.max(0, num(ctx.nextTrip) ?? DEFAULTS.nextTrip);
  const horizon = key === 'hemat' ? Math.max(1, Math.min(trip || cover, cover)) : key === 'seimbang' ? cover : cover + trip;
  const pool = plans.filter((p) => p.unit && (NEEDS_NOW.has(p.status) || (key === 'lama' && p.status === 'nanti')) && (p.rate > 0 ? p.L != null : p.need > 0))
    .sort(byUrgency);
  const rows = pool.map((p) => {
    const want = packsForHorizon(p, horizon);
    // Minimum agar tidak kosong sebelum kulakan berikutnya tiba (hanya barang yang memang perlu dibeli sekarang)
    const must = NEEDS_NOW.has(p.status) ? Math.min(want, packsForHorizon(p, Math.max(1, Math.min(trip || cover, cover)))) : 0;
    return { p, want, must, got: 0, price: num(p.unit?.price) };
  }).filter((r) => r.want > 0);
  let left = budget.budget == null ? Infinity : budget.budget;
  const moqOf = (r) => Math.max(1, Math.ceil(Number(r.p.unit.moq) || 0));
  const take = (r, upto) => {
    if (r.price == null) { r.got = Math.max(r.got, upto); return; }
    const extra = upto - r.got; if (extra <= 0) return;
    let n = Math.min(extra, Math.floor(r2(left / r.price + 1e-9)));
    if (r.got + n < moqOf(r)) n = 0;
    r.got += n; left = r2(left - n * r.price);
  };
  for (const r of rows) take(r, r.must);      // tahap 1: yang mendesak/perlu sekarang dulu, secukupnya sampai kulakan berikutnya
  for (const r of rows) take(r, r.want);      // tahap 2: tambah sampai target opsi
  const lines = []; const deferred = [];
  for (const r of rows) {
    if (r.got > 0) lines.push({ id: r.p.id, unit: r.p.unit.name, count: r.got });
    if (r.got < r.want) {
      const one = r.price == null ? null : r2(moqOf(r) * r.price);
      deferred.push({ id: r.p.id, name: r.p.name, status: r.p.status, want: r.want, got: r.got, unit: r.p.unit.name,
        reason: r.got > 0 ? 'dikurangi' : 'dana', short: r.got === 0 && one != null && Number.isFinite(left) ? r2(Math.max(0, one - left)) : null, onePack: one });
    }
  }
  if (key !== 'lama') for (const p of plans.filter((x) => x.status === 'nanti' && x.unit && x.packs > 0)) {
    deferred.push({ id: p.id, name: p.name, status: p.status, want: p.packs, got: 0, unit: p.unit.name, reason: 'menunggu' });
  }
  return { key, horizon, lines, deferred, ...OPTION_INFO[key] };
}

export function evaluateOption(opt, planMap, budget) {
  const res = opt.lines.map((l) => ({ ...l, plan: planMap.get(l.id), r: lineResult(planMap.get(l.id), l.unit, l.count) }));
  const totals = cartTotals(res.map((x) => x.r), budget);
  const lasts = res.map((x) => x.r.lasts).filter((v) => v != null);
  const urgentLeft = opt.deferred.filter((d) => NEEDS_NOW.has(d.status) && d.got === 0).length;
  return { ...opt, res, totals, minLasts: lasts.length ? Math.min(...lasts) : null, urgentLeft,
    signature: opt.lines.map((l) => `${l.id}:${l.unit}:${l.count}`).sort().join('|') };
}

// Semua opsi + label "Disarankan" berdasarkan angka. Opsi dengan keranjang sama digabung.
export function buildOptions(plans, budget, ctx) {
  const planMap = new Map(plans.map((p) => [p.id, p]));
  const all = ['hemat', 'seimbang', 'lama'].map((k) => evaluateOption(buildOption(k, plans, budget, ctx), planMap, budget));
  const seen = new Map();
  for (const o of all) {
    if (!o.lines.length && !o.deferred.some((d) => d.reason !== 'menunggu')) continue;
    if (seen.has(o.signature)) { seen.get(o.signature).alias.push(o.name); continue; }
    seen.set(o.signature, { ...o, alias: [] });
  }
  const opts = [...seen.values()];
  const needNow = plans.filter((p) => NEEDS_NOW.has(p.status) && p.unit && (p.rate > 0 ? p.L != null : p.need > 0) && p.packs > 0).length;
  const full = (o) => o.urgentLeft === 0 && !o.deferred.some((d) => d.reason === 'dikurangi' && NEEDS_NOW.has(d.status));
  let pick = null; let why = '';
  const s = opts.find((o) => o.key === 'seimbang' || o.alias.includes(OPTION_INFO.seimbang.name));
  const h = opts.find((o) => o.key === 'hemat');
  if (budget.budget == null) { pick = s || opts[0]; why = 'Anggaran belum ditetapkan. Pilihan ini memenuhi target stok setelah kiriman tiba.'; }
  else if (s && full(s) && s.totals.missing === 0 && s.totals.total <= budget.budget) { pick = s; why = 'memenuhi semua barang yang perlu dibeli sekarang sampai target'; }
  else if (h && h.urgentLeft === 0 && h.totals.missing === 0) { pick = h; why = 'anggaran tidak cukup untuk target penuh; pilihan ini tetap mencukupi semua barang sampai kulakan berikutnya'; }
  else if (opts.length) { pick = [...opts].sort((a, b) => a.urgentLeft - b.urgentLeft || a.totals.total - b.totals.total)[0]; why = 'mendanai barang mendesak terbanyak dengan anggaran yang ada'; }
  for (const o of opts) o.recommended = o === pick;
  return { options: opts, recommended: pick?.key || null, why, needNow };
}
