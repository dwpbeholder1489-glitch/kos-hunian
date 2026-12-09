const MIN_ROI = 24;

export function liveVisualCrop(width, height, preview, guide) {
  if (!(width > 0 && height > 0)) return null;
  if (!(preview?.width > 0 && preview.height > 0 && guide?.width > 0 && guide.height > 0)) {
    const w = Math.floor(width * 0.7), h = Math.floor(height * 0.75);
    return w >= MIN_ROI && h >= MIN_ROI ? {x: Math.floor((width - w) / 2), y: Math.floor((height - h) / 2), width:w, height:h} : null;
  }
  // Video uses centered object-fit: cover; never feed pixels outside the designated guide.
  const scale = Math.max(preview.width / width, preview.height / height);
  const ox = preview.left + (preview.width - width * scale) / 2;
  const oy = preview.top + (preview.height - height * scale) / 2;
  const x = Math.max(0, Math.ceil((Math.max(preview.left, guide.left) - ox) / scale));
  const y = Math.max(0, Math.ceil((Math.max(preview.top, guide.top) - oy) / scale));
  const ex = Math.min(width, Math.floor((Math.min(preview.right, guide.right) - ox) / scale));
  const ey = Math.min(height, Math.floor((Math.min(preview.bottom, guide.bottom) - oy) / scale));
  return ex - x >= MIN_ROI && ey - y >= MIN_ROI ? {x, y, width:ex-x, height:ey-y} : null;
}

const choiceId = choice => choice?.productId ?? choice?.product?.id;

export function createVisualSessionGate(distance, { leaveDistance = 0.24, hits = 2, leaveHits = 3 } = {}) {
  let held = null;
  let streak = null;
  let leaving = 0;
  let marker = null;
  const clearStreak = () => { streak = null; leaving = 0; };
  const lock = (id, signature) => { if (id && signature) held = {id, signature}; clearStreak(); };
  function evaluate(result, signature, nextMarker) {
    if (nextMarker == null || nextMarker === marker) return null;
    marker = nextMarker;
    let choices = result?.choices || [];
    const topId = choiceId(choices[0]);
    const certain = result?.kind === 'certain' && topId && signature;
    if (!signature && held) return null;
    if (held) {
      const separation = distance(held.signature, signature);
      const possibleHold = choices.some(choice => choiceId(choice) === held.id);
      if (Number.isFinite(separation) && separation > leaveDistance && !possibleHold) {
        if (++leaving >= leaveHits) { held = null; leaving = 0; }
      } else leaving = 0;
      if (held) {
        if (!Number.isFinite(separation) || separation <= leaveDistance || topId === held.id) {
          streak = null;
          return null;
        }
        choices = choices.filter(choice => choiceId(choice) !== held.id);
      }
    }
    if (!certain || !choices.length) {
      streak = null;
      return { ...result, kind: choices.length ? 'suggestions' : 'none', choices };
    }
    if (streak?.id === topId && distance(streak.signature, signature) <= leaveDistance) streak.count++;
    else streak = {id:topId, count:1, signature};
    if (streak.count < hits) return null;
    lock(topId, signature);
    return { ...result, choices };
  }
  return {evaluate, lock, clearStreak};
}

// Review pauses the UI scanner. Until catalogue thumbnails have had a chance to
// load, keep OCR candidates internal; otherwise the first suggestion would prevent
// the following corroboration frames from running.
export function createVisualReviewGate(frames = 2) {
  let candidate = null;
  let count = 0;
  let marker = null;
  let missed = 0;
  const reset = () => { candidate = null; count = 0; marker = null; missed = 0; };
  const allow = (result, waitingForThumbs, nextMarker) => {
    if (waitingForThumbs) { reset(); return false; }
    if (result?.kind === 'certain') { reset(); return true; }
    if (result?.kind !== 'suggestions') {
      // The OCR alternates contrast polarity. Its unreadable frame must not
      // erase the preceding real candidate, but long sequences still reset.
      if (++missed > 2) reset();
      return true;
    }
    const id = choiceId(result.choices?.[0]);
    if (!id || nextMarker == null || nextMarker === marker) return false;
    marker = nextMarker;
    missed = 0;
    if (id === candidate) count++;
    else { candidate = id; count = 1; }
    return count >= frames;
  };
  return {allow,reset};
}

// Safari can report a frozen totalVideoFrames counter while the preview advances.
export function liveVisualFrameMarker(video) {
  const frames=Number(video.getVideoPlaybackQuality?.()?.totalVideoFrames);
  const time=Number(video.currentTime);
  return frames>0 || Number.isFinite(time)
    ? String(frames>0?frames:0)+':'+String(Number.isFinite(time)?Math.floor(time*1000):'na')
    : null;
}


// A recognizable, distinctive word is enough to offer a human-reviewed
// suggestion, even without a thumbnail or a repeated OCR result.
export function directVisualReview(result) {
  if (result?.kind!=='suggestions') return null;
  const choices=(result.choices||[]).filter(choice=>choice.reviewEvidence==='identifying_text');
  return choices.length ? {...result,kind:'suggestions',choices} : null;
}
