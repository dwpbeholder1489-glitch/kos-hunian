// Interpret one command only. Product matching intentionally does not use fuzzy guesses.
const WORDS = ['nol', 'satu', 'dua', 'tiga', 'empat', 'lima', 'enam', 'tujuh', 'delapan', 'sembilan', 'sepuluh', 'sebelas'];
const DIGIT = '(?:\\d{1,3}|sembilan|delapan|tujuh|empat|enam|lima|tiga|dua|satu|sebelas|sepuluh)';
const NUMBER = '(?:(?:' + DIGIT + '\\s+(?:puluh|belas)(?:\\s+' + DIGIT + ')?)|' + DIGIT + ')';
const UNIT = '(?:pcs|pc|pieces?|biji|buah|saset|sachet|bungkus|bks|renteng|renceng|rtg|pak|pack|pck|dus|kardus|karton|box|boks|botol|btl|cup|gelas|kaleng|kg|kilo(?:gram)?|liter|ltr|bal|ikat|iket|slop|lembar|strip|pouch)';
const ALIASES = {
  pc:'pcs', piece:'pcs', pieces:'pcs', biji:'pcs', buah:'pcs', sachet:'saset', bks:'bungkus',
  rtg:'renteng', renceng:'renteng', pack:'pak', pck:'pak', kardus:'dus', karton:'dus',
  boks:'box', btl:'botol', kilo:'kg', kilogram:'kg', ltr:'liter', iket:'ikat',
};
const AS_BASE_PIECE = new Set(['pcs', 'saset', 'bungkus', 'botol', 'cup', 'gelas', 'kaleng', 'lembar', 'strip', 'pouch']);
const normalize = (v) => String(v ?? '').toLowerCase().normalize('NFKD').replace(/\p{M}/gu, '')
  .replace(/\bsedaap\b/g,'sedap').replace(/\bmi\b/g,'mie').replace(/\bcoco\s*pandan\b/g,'cocopandan')
  .replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const normalUnit = (s) => { const u = normalize(s); return ALIASES[u] || u; };

function readNumber(text) {
  if (/^\d+$/.test(text)) return Number(text);
  const direct = WORDS.indexOf(text);
  if (direct >= 0) return direct;
  const [a, b, c] = text.split(/\s+/);
  const first = WORDS.indexOf(a);
  const last = c === undefined ? 0 : WORDS.indexOf(c);
  if (first >= 2 && first <= 9 && b === 'belas' && c === undefined) return first + 10;
  if (first >= 2 && first <= 9 && b === 'puluh' && last >= 0 && last <= 9) return first * 10 + last;
  return NaN;
}

export function parseVoiceSale(transcript) {
  let speech = String(transcript ?? '').toLowerCase().trim().replace(/[.!?]+$/, '');
  if (!speech || speech.length > 160 || /\d\s*[.,/-]\s*\d/.test(speech)) return null;
  speech = speech.replace(/\b(?:pe\s+ce\s+es|p[.\s]+c[.\s]+s)\b/g, 'pcs').replace(/^(?:(?:tolong|tambah(?:kan)?|masukkan|beli)\s+)+/, '').replace(/[!,?]/g, ' ').replace(/\s+/g, ' ').trim();
  const tail = new RegExp('^(.+?)\\s+(' + NUMBER + ')\\s*(' + UNIT + ')$','u');
  const head = new RegExp('^(' + NUMBER + ')\\s*(' + UNIT + ')\\s+(.+)$','u');
  const a = speech.match(tail);
  const b = speech.match(head);
  if (a && b) return null;
  const phrase = a ? [a[1],a[2],a[3]] : b ? [b[3],b[1],b[2]] : null;
  if (!phrase || new RegExp('(?:^|\\s)' + NUMBER + '\\s*' + UNIT + '(?:\\s|$)','u').test(phrase[0])) return null;
  const query = normalize(phrase[0]), qty = readNumber(phrase[1]), unit = normalUnit(phrase[2]);
  return query && Number.isInteger(qty) && qty >= 1 && qty <= 999 ? {query,qty,unit,name:phrase[0].trim()} : null;
}

export function voiceSaleChoices(command, products, units) {
  if (!command) return {kind:'invalid', choices:[]};
  const terms = command.query.split(' ');
  const matched = products.filter(p => {
    if (p.active === false) return false;
    const tokens = new Set(normalize(p.name + ' ' + (p.brand || '')).split(' '));
    return terms.every(t => tokens.has(t));
  });
  if (!matched.length) return {kind:'unknown', choices:[]};
  const choices = matched.flatMap(product => {
    const group = units.filter(u => u.product_id === product.id && Number(u.qty) > 0);
    let exact = group.filter(u => normalUnit(u.name) === command.unit);
    if (!exact.length && AS_BASE_PIECE.has(command.unit)) {
      const base = normalUnit(product.base_unit);
      if (AS_BASE_PIECE.has(base) && (base === 'pcs' || command.unit === 'pcs')) {
        exact = group.filter(u => Number(u.qty) === 1 && normalUnit(u.name) === base);
      }
    }
    return exact.map(unit => ({product,unit}));
  });
  if (!choices.length) return {kind:'unit', choices:[]};
  return {kind:matched.length === 1 && choices.length === 1 ? 'unique' : 'choose', choices};
}

// A browser may deliver "Kecap Sedaap" and "merah tiga pcs" as separate final results.
export function joinVoiceParts(...parts) {
  return parts.map(part => String(part ?? '').trim().replace(/[.!?,]+$/, ''))
    .filter(Boolean).join(' ').replace(/\s+/g,' ').trim();
}

export function readVoiceResults(results) {
  const all = [], finals = [];
  let hasInterim = false;
  for (const result of Array.from(results || [])) {
    const part = result?.[0]?.transcript?.trim();
    if (!part) continue;
    all.push(part);
    if (result.isFinal) finals.push(part);
    else hasInterim = true;
  }
  return { final: joinVoiceParts(...finals), display: joinVoiceParts(...all), hasInterim };
}
