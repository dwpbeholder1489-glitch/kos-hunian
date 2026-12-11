import { catalogTextEvidence } from './kasir-visual-match.mjs';

// Review cutoffs are provisional. Automatic addition requires measurements
// made with a labeled holdout from the target devices and catalogue.
export function rankVisualFrame({products, text, similarities, learned = new Map(), history = [], calibration = null}) {
  const evidence = catalogTextEvidence(text, products);
  const ranked = [];
  const referencePriority = [];
  for (const product of products) {
    const label = evidence.get(product.id);
    if (!label || label.conflict) continue;
    const visualScore = similarities.get(product.id) ?? null;
    const distinctiveHint = label.distinctive || label.fuzzyDistinctive;
    if (distinctiveHint || label.identifying) {
      referencePriority.push({ id:product.id, weight:(label.distinctive ? 2 : label.fuzzyDistinctive ? 1 : 0) + label.score });
    }
    const ocrScore = label.score;
    const visualSignal = visualScore !== null && (visualScore >= .78 || ((label.identifying || label.fuzzyDistinctive) && visualScore >= .68));
    const review = visualSignal || (label.identifying && ocrScore >= .42)
      || (distinctiveHint && visualScore === null);
    const adaptive = visualSignal && learned.has(product.id)
      ? Math.min(.025, Math.max(0, learned.get(product.id) - visualScore) * .15) : 0;
    const currentScore = visualScore === null ? ocrScore * .55 : visualScore * .75 + ocrScore * .25 + adaptive;
    const past = history.flatMap(frame => frame.has(product.id) ? [frame.get(product.id)] : []);
    const score = past.length ? currentScore * .65 + .35 * past.reduce((sum, value) => sum + value, 0) / past.length : currentScore;
    ranked.push({ product, productId:product.id, visualScore, ocrScore, score, currentScore, review, textStrong:label.strong, distinctiveHint });
  }
  ranked.sort((a, b) => b.score - a.score || String(a.productId).localeCompare(String(b.productId)));
  const choices = ranked.filter(candidate => candidate.review).slice(0, 5);
  const textHints = ranked.filter(candidate => candidate.review && candidate.distinctiveHint);
  const earlyReview = textHints.length === 1 && textHints[0].visualScore === null
    && !choices.some(candidate => candidate.textStrong && candidate.visualScore !== null)
    ? textHints[0] : null;
  if (earlyReview) {
    const offset = choices.indexOf(earlyReview);
    if (offset >= 0) choices.splice(offset, 1);
    choices.unshift(earlyReview);
    choices.length = Math.min(choices.length, 5);
  } else if (textHints.length === 1 && !choices.includes(textHints[0])) {
    choices.splice(4, 1, textHints[0]);
  }
  referencePriority.sort((a, b) => b.weight - a.weight);
  const best = choices[0];
  const rival = ranked.find(candidate => candidate.productId !== best?.productId);
  const margin = best ? best.score - (rival?.score ?? 0) : 0;
  const certain = calibration && best?.textStrong && best.visualScore !== null && best.visualScore >= calibration.visual
    && best.score >= calibration.score && margin >= calibration.margin;
  return { kind:certain ? 'certain' : choices.length ? 'suggestions' : 'none', choices,
    earlyReview:Boolean(earlyReview), referencePriority:referencePriority.slice(0, 3).map(entry => entry.id),
    top:ranked.slice(0, 5), frameScores:new Map(ranked.map(row => [row.productId,row.currentScore])), margin, confidence:certain ? 'high' : choices.length ? 'medium' : 'low' };
}

// Class-agnostic foreground proposal within the guide. Edges are a geometric
// cue for cropping, and supply no evidence about the package identity.
export function inspectVisualFrame({ width, height, data }) {
  const luma = new Float32Array(width * height);
  let light = 0;
  let clipped = 0;
  for (let i = 0; i < luma.length; i++) {
    const j = i * 4;
    const value = data[j] * .299 + data[j + 1] * .587 + data[j + 2] * .114;
    luma[i] = value;
    light += value;
    if (value > 248) clipped++;
  }
  light /= luma.length;
  const cols = new Float32Array(width);
  const rows = new Float32Array(height);
  let energy = 0;
  for (let y = 1; y < height - 1; y++) for (let x = 1; x < width - 1; x++) {
    const i = y * width + x;
    const edge = Math.abs(luma[i - 1] - luma[i + 1]) + Math.abs(luma[i - width] - luma[i + width]);
    if (edge > 24) {
      energy += edge;
      cols[x] += edge;
      rows[y] += edge;
    }
  }
  const sharpness = energy / luma.length;
  const reason = light < 35 ? 'dark' : clipped / luma.length > .9 ? 'glare' : sharpness < 2 ? 'low_detail' : null;
  function bounds(profile) {
    let start = 0;
    let end = profile.length - 1;
    let sum = 0;
    while (start < end && (sum += profile[start]) < energy * .05) start++;
    sum = 0;
    while (end > start && (sum += profile[end]) < energy * .05) end--;
    const pad = Math.ceil(profile.length * .08);
    return [Math.max(0, start - pad) / profile.length, Math.min(profile.length, end + pad + 1) / profile.length];
  }
  const [x, right] = bounds(cols);
  const [y, bottom] = bounds(rows);
  const box = !reason && right - x > .25 && bottom - y > .25 &&
    (right - x) * (bottom - y) < .87 ? { x, y, width:right-x, height:bottom-y } : null;
  return { light, sharpness, reason, box };
}
