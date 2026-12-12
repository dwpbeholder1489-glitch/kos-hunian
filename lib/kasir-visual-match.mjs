// Local visual descriptors plus OCR. Image similarity on its own is only a suggestion.
const GRID=12, PIXELS=GRID*GRID, VERSION=1;
const clamp=(n,min=0,max=1)=>Math.min(max,Math.max(min,n));
const mean=a=>a.reduce((s,x)=>s+x,0)/a.length;

export function buildVisualSignature(imageData) {
  const {width:w,height:h,data}=imageData||{};
  if (!Number.isInteger(w)||!Number.isInteger(h)||w<8||h<8||!data||data.length<w*h*4) return null;
  const l=[], a=[], b=[], hist=Array(13).fill(0);
  let visible=0;
  for(let gy=0;gy<GRID;gy++) for(let gx=0;gx<GRID;gx++){
    let sr=0,sg=0,sb=0,sw=0;
    // Multiple samples per cell prevent stroke/packaging texture aliasing on resize.
    for(let sy=0;sy<4;sy++) for(let sx=0;sx<4;sx++){
      const y=Math.min(h-1,Math.floor((gy+(sy+.5)/4)*h/GRID));
      const x=Math.min(w-1,Math.floor((gx+(sx+.5)/4)*w/GRID));
      const i=(y*w+x)*4, weight=data[i+3]/255;
      sr+=data[i]*weight; sg+=data[i+1]*weight; sb+=data[i+2]*weight; sw+=weight;
    }
    visible+=sw;
    const r=sw?sr/sw:255, g=sw?sg/sw:255, blue=sw?sb/sw:255;
    const y=.299*r+.587*g+.114*blue;
    l.push(Math.round(y));
    a.push(Math.round(128+(blue-y)*.565));
    b.push(Math.round(128+(r-y)*.713));
    const hi=Math.max(r,g,blue), lo=Math.min(r,g,blue), d=hi-lo;
    if(d<19) hist[12]++;
    else {
      const hue=hi===r?((g-blue)/d+6)%6:hi===g?((blue-r)/d+2):((r-g)/d+4);
      hist[Math.min(11,Math.floor(hue*2))]++;
    }
  }
  if(visible<PIXELS*16*.35) return null;
  const m=mean(l), sigma=Math.sqrt(mean(l.map(v=>(v-m)**2)));
  const chroma=Math.max(Math.max(...a)-Math.min(...a),Math.max(...b)-Math.min(...b));
  if(sigma<7 && chroma<13) return null; // blank, black or uniformly colored unusable frame
  return {v:VERSION,n:GRID,l,a,b,m,s:Math.max(24,sigma),h:hist};
}

function valid(d) {
  return d?.v===VERSION && d.n===GRID && Array.isArray(d.l)&&d.l.length===PIXELS&&
    Array.isArray(d.a)&&d.a.length===PIXELS&&Array.isArray(d.b)&&d.b.length===PIXELS&&
    Array.isArray(d.h)&&d.h.length===13&&Number.isFinite(d.m)&&Number.isFinite(d.s)&&d.s>=24;
}

export function visualDistance(a,b) {
  if(!valid(a)||!valid(b)) return 1;
  const histogram=a.h.reduce((sum,value,i)=>sum+Math.abs(value-b.h[i]),0)/(2*PIXELS);
  let lowest=1;
  for(let dy=-1;dy<=1;dy++) for(let dx=-1;dx<=1;dx++){
    let lum=0,chroma=0,edge=0,n=0;
    for(let y=Math.max(1,1-dy);y<Math.min(GRID-1,GRID-1-dy);y++)
      for(let x=Math.max(1,1-dx);x<Math.min(GRID-1,GRID-1-dx);x++){
      const i=y*GRID+x, j=(y+dy)*GRID+x+dx;
      const va=(a.l[i]-a.m)/a.s, vb=(b.l[j]-b.m)/b.s;
      lum+=clamp(Math.abs(va-vb)/2.55);
      chroma+=clamp((Math.abs(a.a[i]-b.a[j])+Math.abs(a.b[i]-b.b[j]))/135);
      const gaX=(a.l[i]-a.l[i-1])/a.s, gaY=(a.l[i]-a.l[i-GRID])/a.s;
      const gbX=(b.l[j]-b.l[j-1])/b.s;
      const gbY=(b.l[j]-b.l[j-GRID])/b.s;
      edge+=clamp((Math.abs(gaX-gbX)+Math.abs(gaY-gbY))/3.6);
      n++;
    }
    const rough=.46*lum/n+.29*chroma/n+.15*edge/n+.1*histogram+.022*(Math.abs(dx)+Math.abs(dy));
    if(Number.isFinite(rough)) lowest=Math.min(lowest,rough);
  }
  return clamp(lowest);
}

const GENERIC=new Set('air barang minum minuman makanan produk sachet saset botol kotak box pak dus lembar pcs rasa baru isi berat bersih volume netto net neto nutrition facts nutrition halal bpom indonesia original asli spesial reguler family pack roti biskuit wafer mie mi susu kopi coffee teh gula sabun kemasan'.split(' '));
const VARIANTS=new Set(('merah hijau kuning biru hitam putih ungu pink oranye orange cokelat vanila stroberi mangga jeruk lemon pandan '+
  'jambu anggur sirsak durian melon kelapa apel moka keju mozzarella ayam sapi udang pedas original jumbo mini kecil besar regular lite light herbal '+
  'manis asin tawar tanpa gula balado bbq spesial matcha taro karamel kopi susu premium premiumplus originalplus latte madu mint '+
  'kacang tengiri sapi ayam rendang kari pizza asin original jagung taro almond kelor').split(' '));
const weakVariantAboutName=new Set(['sabun','susu','kopi','gula','manis','regular','special','spesial','premium','original']);
const alias=new Map(Object.entries({sedaap:'sedap',mi:'mie',coklat:'cokelat',chocolate:'cokelat',vanilla:'vanila',strawberry:'stroberi',ori:'original',special:'spesial'}));
const tokens=text=>String(text||'').toLowerCase().normalize('NFKD').replace(/\p{M}/gu,'')
  .replace(/\bgoodday\b/g,'good day')
  .replace(/\b(\d{1,5}(?:[.,]\d{1,3})?)\s*(kilogram|kg|gram|gr|g|mililiter|ml|liter|ltr|l)\b/g,(_,n,u)=>{
    const number=Number(n.replace(',','.'));
    const volume=['ml','mililiter','liter','ltr','l'].includes(u);
    const big=['liter','ltr','l','kg','kilogram'].includes(u);
    return String(Math.round(number*(big?1e6:1000))/1000).replace('.','d')+(volume?'ml':'g');
  })
  .match(/[\p{L}\p{N}]+/gu)?.map(w=>alias.get(w)||w)||[];
const uniq=words=>[...new Set(words.filter(w=>w.length>=2))];
const sizeToken=w=>/^\d{1,7}(?:d\d{1,3})?(?:g|ml)$/.test(w);
const variantToken=w=>VARIANTS.has(w);
const meaningful=w=>!GENERIC.has(w)&&!/^\d+$/.test(w)&&w.length>=3;
// "Nama lain di kemasan" (products.packaging_aliases, maks 10) ikut dicocokkan: tulisan kemasan lama/baru yang berbeda dari nama barang.
const textOf=p=>[p.name,p.brand,p.brand_name,p.brandName,p.variant,p.variant_name,p.variant_label,p.size,p.size_label,
  ...(Array.isArray(p.packaging_aliases)?p.packaging_aliases.slice(0,10):[])].filter(Boolean).join(' ');

function oneEdit(a,b) {
  if(Math.abs(a.length-b.length)>1||a===b||Math.min(a.length,b.length)<4) return false;
  if(a.length===b.length) {
    const different=[...a].flatMap((c,i)=>c!==b[i]?[i]:[]);
    return different.length===1 || (different.length===2&&different[1]===different[0]+1&&a[different[0]]===b[different[1]]&&b[different[0]]===a[different[1]]);
  }
  const [small,big]=a.length<b.length?[a,b]:[b,a];
  const skip=[...small].findIndex((c,i)=>c!==big[i]);
  return skip<0||small.slice(skip)===big.slice(skip+1);
}

function productLabel(p) {
  const all=uniq(tokens(textOf(p)));
  const sizes=all.filter(sizeToken);
  const brands=new Set(uniq(tokens(p.brand||p.brand_name||p.brandName)).filter(meaningful));
  const variants=uniq([...all.filter(w=>variantToken(w)&&!weakVariantAboutName.has(w)),
    ...tokens([p.variant,p.variant_name,p.variant_label].filter(Boolean).join(' ')).filter(w=>!sizeToken(w)&&meaningful(w))]);
  const stem=all.filter(w=>meaningful(w)&&!sizeToken(w)&&!variantToken(w));
  const codes=new Set([p.barcode,p.sku,p.code]
    .flatMap(x=>tokens(x)).filter(w=>/^\d{8,14}$/.test(w)));
  return {p,all,sizes,variants,stem,brands,codes};
}

function sameFamily(a,b) {
  if (a.p.id===b.p.id) return false;
  if (a.p.variant_group_id && a.p.variant_group_id===b.p.variant_group_id) return true;
  if ([...a.brands].some(w=>b.brands.has(w))) return true;
  const common=a.stem.filter(w=>b.stem.includes(w)).length;
  return common>0&&common>=Math.min(a.stem.length,b.stem.length)*.7;
}

function textEvidence(label, read) {
  const exactCode=[...label.codes].some(w=>read.has(w));
  const distinctive=label.all.filter(meaningful);
  const exact=distinctive.filter(w=>read.has(w));
  const near=distinctive.filter(w=>!read.has(w)&&!sizeToken(w)&&!variantToken(w)&&[...read].some(r=>oneEdit(w,r)));
  const anchor=label.stem.filter(w=>read.has(w));
  const score=exactCode?1:(exact.length+near.length*.42)/Math.max(1,distinctive.length);
  const nameMatches=anchor.length>=2 || (anchor.length===1&&exact.length>=2) ||
    (anchor.length===1&&label.stem.length===1&&label.stem[0].length>=5&&distinctive.length===1&&read.size<=6);
  const wholeSize=label.sizes.length===0||label.sizes.some(w=>read.has(w));
  const wholeVariant=label.variants.every(w=>read.has(w));
  return {score,exactCode,exact,qualified:exactCode || (nameMatches&&score>=.64&&wholeSize&&wholeVariant)};
}

function disambiguated(label, related, read) {
  for(const rival of related) {
    const own=label.all.filter(w=>(meaningful(w)||sizeToken(w)||variantToken(w))&&!rival.all.includes(w));
    const others=rival.all.filter(w=>(meaningful(w)||sizeToken(w)||variantToken(w))&&!label.all.includes(w));
    const rivalExplicit=others.some(w=>read.has(w)&&(sizeToken(w)||variantToken(w)));
    // Repeated almost-identical labels require a deterministic discriminator.
    // If the other entry only differs by an *extra* size/variant, silence is
    // not evidence that the viewed item is the generic one.
    if(!own.some(w=>read.has(w)) || rivalExplicit) return false;
  }
  return true;
}

const distances=(frame,input)=>{
  const seq=Array.isArray(input)?input:input?[input]:[];
  return seq.slice(0,8).reduce((closest,sig)=>Math.min(closest,visualDistance(frame,sig)),1);
};
const active=p=>p?.id&&p.active!==false&&p.active!==0&&p.is_active!==false;

export function matchLiveVisual({text='',frameSignature=null,products=[],signatures={},learned={}}={}) {
  const input=String(text).slice(0,3000);
  // OCR reads the stylized Good Day logo as GoodDau / Good|Dau on real packaging.
  // This repair helps the review list but cannot, by itself, authorize an addition.
  const repaired=input.replace(/\bgood[\s|/\\]*da[uv]\b/gi,'good day');
  const guessedLogo=repaired!==input;
  const readWords=tokens(repaired).slice(0,120);
  const read=new Set(uniq(readWords));
  const labels=products.filter(active).map(productLabel);
  const occurrences=new Map();
  for (const label of labels) for (const word of label.all) {
    if (meaningful(word)&&!sizeToken(word)&&word.length>=6) occurrences.set(word,(occurrences.get(word)||0)+1);
  }
  const frame=valid(frameSignature);
  const visibleSizes=[...read].filter(sizeToken);
  const onlySize=visibleSizes.length===1?visibleSizes[0]:null;
  // A distinctive written mark (e.g. MOCAFRIO) must outweigh the color and
  // layout of an entirely different flavour. Images alone don't identify a SKU.
  const visibleRare=new Set([...read].filter(word=>occurrences.get(word)===1));
  // OCR may split a stylized name across neighboring lines (MOCA T RIO).
  // Only a unique, long catalog token sharing its first four characters can
  // turn a near match into a manual suggestion, never automatic recognition.
  const fragments=new Set(readWords.filter(w=>w.length>=7&&w.length<=16));
  if (!visibleRare.size) for (let k=0;k<readWords.length;k++) {
    for (let count=2;count<=3&&k+count<=readWords.length;count++) {
      const part=readWords.slice(k,k+count);
      if (part.some(word=>/[^a-z0-9]/.test(word))) continue;
      const joined=part.join('');
      if (joined.length>=7&&joined.length<=16) fragments.add(joined);
    }
  }
  const byPrefix=new Map();
  for (const fragment of fragments) {
    const key=fragment.slice(0,4);
    if (!byPrefix.has(key)) byPrefix.set(key,[]);
    byPrefix.get(key).push(fragment);
  }
  const fuzzyRare=visibleRare.size ? [] : [...occurrences].filter(([word,count])=>count===1&&word.length>=7&&
      byPrefix.get(word.slice(0,4))?.some(fragment=>fragment===word||oneEdit(fragment,word))).map(([word])=>word);
  const tentative=fuzzyRare.length===1?fuzzyRare[0]:null;
  const identified=visibleRare.size || tentative ? labels.filter(label=>label.all.some(word=>visibleRare.has(word)||word===tentative)) : [];
  const exactBarcodePresent=labels.some(label=>[...label.codes].some(code=>read.has(code)));
  const scored=[];
  for(const label of labels){
    const id=label.p.id, t=textEvidence(label,read);
    const catalogDistance=frame&&Object.hasOwn(signatures||{},id)?distances(frameSignature,signatures[id]):1;
    const learnedDistance=frame&&Object.hasOwn(learned||{},id)?distances(frameSignature,learned[id]):1;
    const distance=Math.min(catalogDistance,learnedDistance+.045);
    const rareToken=t.exact.some(word=>occurrences.get(word)===1);
    const writtenBrand=[...label.brands].some(word=>read.has(word));
    const nameTokens=t.exact.filter(word=>!sizeToken(word));
    const splitRare=Boolean(tentative&&label.all.includes(tentative));
    const writtenIdentity=t.exactCode||rareToken||splitRare||writtenBrand||nameTokens.length>=2;
    if (exactBarcodePresent && !t.exactCode) continue;
    if (!writtenIdentity) continue;
    // Explicit rival variant or weight is a veto, not just a lower photo score.
    if (!t.exactCode && onlySize && label.sizes.length && !label.sizes.includes(onlySize)) continue;
    if (!t.exactCode && identified.length && !identified.includes(label)) continue;
    if(t.score<.30 && distance>.275 && !rareToken && !splitRare && !writtenBrand) continue;
    const related=labels.filter(r=>sameFamily(label,r));
    const familyClear=t.exactCode ? !related.some(r=>[...r.codes].some(code=>read.has(code))) : disambiguated(label,related,read);
    const explicitSizeConflict=label.sizes.length>0&&related.some(r=>r.sizes.some(w=>read.has(w)&&!label.sizes.includes(w)));
    const signal=t.score*.67+(distance<1?(1-distance)*.33:0)+(rareToken ? .06 : splitRare ? .04 : 0);
    scored.push({product:label.p,productId:id,score:signal,ocrScore:t.score,visualDistance:distance,catalogDistance,
      reviewEvidence:t.exactCode||rareToken||splitRare ? 'identifying_text' : 'normal',
      ocrStrong:t.qualified&&familyClear&&!explicitSizeConflict,certainEligible:!guessedLogo&&!splitRare&&frame&&catalogDistance<=.235&&t.qualified&&familyClear&&!explicitSizeConflict});
  }
  scored.sort((a,b)=>b.score-a.score || a.catalogDistance-b.catalogDistance || String(a.product.name).localeCompare(String(b.product.name),'id'));
  const best=scored[0], second=scored[1];
  if(!best) return {kind:'none',choices:[]};
  const choices=scored.slice(0,6).map(({certainEligible,...rest})=>rest);
  const certain=best.certainEligible && (!second || best.score-second.score>=.115);
  return {kind:certain?'certain':'suggestions',choices:certain?choices.slice(0,1):choices};
}

const catalogEvidenceCache = new WeakMap();

function catalogEvidence(products) {
  const cached = catalogEvidenceCache.get(products);
  if (cached) return cached;
  const labels = products.filter(active).map(productLabel);
  const counts = new Map();
  for (const label of labels) for (const word of label.all.filter(meaningful)) {
    counts.set(word, (counts.get(word) || 0) + 1);
  }
  const catalog = { labels, counts, related:new Map() };
  catalogEvidenceCache.set(products, catalog);
  return catalog;
}

// Generic evidence for the embedding pipeline. The legacy label matcher is
// only used by regression tests and the before/after benchmark.
export function catalogTextEvidence(text, products, {reviewOnly = false} = {}) {
  const words = tokens(String(text).slice(0, 3000)).slice(0, 120);
  const read = new Set(uniq(words));
  const { labels, counts, related:families } = catalogEvidence(products);
  const sizes = [...read].filter(sizeToken);
  const distinctiveHits = new Set();
  for (const observed of read) {
    if (observed.length < 6 || counts.has(observed)) continue;
    const possible = [...counts.keys()].filter(word => word.length >= 6 && oneEdit(word, observed));
    if (possible.length === 1 && counts.get(possible[0]) === 1) distinctiveHits.add(possible[0]);
  }
  const isolatedPairs = new Set();
  if (reviewOnly) for (let i = 1; i < words.length; i++) {
    const left = words[i-1], right = words[i];
    if (left === right || !counts.has(left) || !counts.has(right) || Math.max(left.length,right.length)<5) continue;
    const owners = labels.filter(label => label.all.includes(left) && label.all.includes(right));
    if (owners.length === 1) isolatedPairs.add(owners[0].p.id);
  }
  return new Map(labels.map(label => {
    if (!read.size) return [label.p.id, { score:0, identifying:false, strong:false, conflict:false }];
    const evidence = textEvidence({ ...label, codes:new Set() }, read);
    const distinctive = evidence.exact.some(word => word.length >= 5 && counts.get(word) === 1);
    const fuzzyDistinctive = label.all.some(word => distinctiveHits.has(word));
    const identifying = distinctive
      || evidence.exact.length >= 2;
    if (reviewOnly && !identifying && !fuzzyDistinctive) return [label.p.id, {score:0}];
    let related = families.get(label.p.id);
    if (!related) {
      related = labels.filter(rival => sameFamily(label, rival));
      families.set(label.p.id, related);
    }
    const conflict = (sizes.length === 1 && label.sizes.length > 0 && !label.sizes.includes(sizes[0]))
      || related.some(rival => rival.variants.some(word => read.has(word) && !label.all.includes(word))
        || rival.sizes.some(word => read.has(word) && label.sizes.length && !label.sizes.includes(word)));
    return [label.p.id, {
      score:evidence.score,
      identifying,
      exactPair:isolatedPairs.has(label.p.id),
      distinctive,
      fuzzyDistinctive,
      strong:evidence.qualified && !conflict && disambiguated(label, related, read),
      conflict,
    }];
  }));
}

export function quickVisualCandidates(text, products) {
  const evidence = catalogTextEvidence(text, products, {reviewOnly:true});
  const numbers = new Set(String(text).match(/\b\d{8,14}\b/g) || []);
  return products.flatMap(product => {
    const label = evidence.get(product.id);
    if (!label) return [];
    const numeric = [product.sku, product.barcode].some(value => numbers.has(String(value)));
    if (!numeric && (label.conflict || !(label.identifying || label.fuzzyDistinctive))) return [];
    return [{ product, productId:product.id, textStrong:numeric || label.strong || label.exactPair, score:numeric ? 2 : label.score + (label.exactPair ? .5 : label.distinctive ? .3 : label.fuzzyDistinctive ? .2 : 0) }];
  }).sort((a,b) => b.score-a.score).slice(0,5);
}

export function packagingColorDistance(a,b) {
  return a.h.reduce((total,value,i) => total + Math.abs(value-b.h[i]),0)/(2*PIXELS);
}


export function createQuickVisualEvidence(maxGap = 4500) {
  let previous = null;
  return {
    reset() { previous = null; },
    accept(choices, signature, now) {
      const top = choices[0];
      if (previous && (now - previous.at > maxGap ||
          (signature && previous.signature && visualDistance(signature, previous.signature) > .24))) previous = null;
      if (!top) return [];
      const repeat = signature && previous?.signature && top.productId === previous.id;
      previous = {id:top.productId, signature, at:now};
      return top.textStrong || repeat ? choices.filter(choice => choice.textStrong || choice === top) : [];
    },
  };
}

export function quickOcrRegion(width, height, read) {
  const phase = read % 3;
  if (phase !== 2) {
    return { profile:phase === 0 ? 'original' : 'inverse', area:{x:0,y:0,width,height} };
  }
  return {profile:'warmInk', area:{x:Math.floor(width*.11),y:Math.floor(height*.37),
    width:Math.floor(width*.78),height:Math.floor(height*.54)}};
}

// Cocokkan NAMA barang di katalog dengan tulisan kemasan yang terbaca, untuk barang yang BELUM punya foto
// (atau fotonya kurang mirip). Lebih longgar dari quickVisualCandidates: satu kata nama yang khas (kata pertama/merek
// dipakai ≤5 barang, mis. "CHITATO", atau kata milik satu barang saja) atau dua kata nama sudah cukup untuk MENYARANKAN — tetap harus dipilih kasir.
// Ukuran/varian yang terbaca dan bertentangan menyingkirkan barang (catalogTextEvidence.conflict).
export const NAME_RULES = { rareMax: 5, minScore: .34, max: 5 };

export function catalogNameCandidates(text, products, rules = NAME_RULES) {
  const read = new Set(uniq(tokens(String(text).slice(0, 3000)).slice(0, 120)));
  if (!read.size) return [];
  const catalog = catalogEvidence(products);
  const { labels } = catalog;
  if (!catalog.owners) {
    catalog.owners = new Map();
    for (const label of labels) for (const word of new Set(label.all.filter(w => meaningful(w) && !sizeToken(w)))) {
      catalog.owners.set(word, (catalog.owners.get(word) || 0) + 1);
    }
  }
  const owners = catalog.owners;
  // Salah baca satu huruf (lndomie → indomie) hanya untuk kata ≥5 huruf yang jelas satu-satunya kemiripan.
  const seen = new Set();
  for (const observed of read) {
    if (owners.has(observed)) { seen.add(observed); continue; }
    if (observed.length < 5) continue;
    const near = [...owners.keys()].filter(word => word.length >= 5 && oneEdit(word, observed));
    if (near.length === 1) seen.add(near[0]);
  }
  if (!seen.size) return [];
  const evidence = catalogTextEvidence(text, products);
  const rows = [];
  for (const label of labels) {
    const words = uniq(label.all.filter(w => meaningful(w) && !sizeToken(w)));
    if (!words.length || evidence.get(label.p.id)?.conflict) continue;
    const hit = words.filter(word => seen.has(word));
    if (!hit.length) continue;
    // Satu kata cukup bila itu kata PERTAMA nama (biasanya merek, dipakai ≤5 barang) atau kata yang hanya dimiliki barang ini.
    const rare = hit.some(word => word.length >= 4
      && ((word === words[0] && owners.get(word) <= rules.rareMax) || (word.length >= 5 && owners.get(word) === 1)));
    if (!rare && hit.length < 2) continue;
    const sizeRead = label.sizes.some(word => read.has(word));
    const score = hit.length / words.length + (sizeRead ? .15 : 0) + (rare ? .05 : 0);
    if (score < rules.minScore) continue;
    rows.push({ product: label.p, productId: label.p.id, score, words: hit });
  }
  return rows.sort((a, b) => b.score - a.score || String(a.product.name).localeCompare(String(b.product.name), 'id')).slice(0, rules.max);
}

// KELUARGA NAMA dari tulisan kemasan: barang-barang yang namanya memuat ≥2 kata yang terbaca (mis. "Good Day" → 10 varian
// Good Day), atau kata pertama/merek yang khas (≥5 huruf, dipakai ≤5 barang, mis. "CHITATO"). Dipakai untuk MENYINGKIRKAN
// saran gambar dari merek lain: kemasan bertuliskan "Good Day" bukan "Top White Coffee" walau gambarnya mirip.
// Tulisan bergaya sering terbaca menempel ("GoedDay"): satu kata terbaca yang = dua kata nama berurutan (boleh salah 1 huruf)
// dihitung sebagai keduanya. Hasil null = tulisan tidak cukup jelas untuk menentukan keluarga (gambar tetap boleh menebak).
export const FAMILY_RULES = { maxPair: 15, rareMax: 5 };

export function catalogNameFamily(text, products, rules = FAMILY_RULES) {
  const read = uniq(tokens(String(text).slice(0, 3000)).slice(0, 120));
  if (!read.length) return null;
  const catalog = catalogEvidence(products);
  if (!catalog.familyWords) {
    const owners = new Map(), pairs = new Map();
    catalog.familyWords = catalog.labels.map(label => {
      const words = uniq(tokens(label.p.name).filter(w => meaningful(w) && !sizeToken(w)));
      for (const word of words) owners.set(word, (owners.get(word) || 0) + 1);
      for (let i = 1; i < words.length; i++) {
        const joined = words[i-1] + words[i];
        if (joined.length >= 6 && !pairs.has(joined)) pairs.set(joined, [words[i-1], words[i]]);
      }
      return words;
    });
    catalog.familyOwners = owners;
    catalog.familyPairs = pairs;
  }
  const owners = catalog.familyOwners, pairs = catalog.familyPairs;
  const seen = new Set();
  for (const observed of read) {
    if (owners.has(observed)) { seen.add(observed); continue; }
    if (observed.length < 5) continue;
    const joined = pairs.get(observed) || (() => {
      const near = [...pairs.keys()].filter(key => oneEdit(key, observed));
      return near.length === 1 ? pairs.get(near[0]) : null;
    })();
    if (joined) { joined.forEach(word => seen.add(word)); continue; }
    const near = [...owners.keys()].filter(word => word.length >= 5 && oneEdit(word, observed));
    if (near.length === 1) seen.add(near[0]);
  }
  if (seen.size === 0) return null;
  const hits = catalog.familyWords.map(words => words.filter(word => seen.has(word)));
  // Makin banyak kata terbaca, makin sempit keluarganya ("Good Day" = semua Good Day; "Good Day Freeze Hazelnut" = Freeze Hazelnut).
  const most = Math.max(...hits.map(h => h.length));
  const need = Math.max(2, most <= 3 ? most : most - 1);
  const pair = new Set(), rare = new Set();
  catalog.labels.forEach((label, i) => {
    if (hits[i].length >= need) pair.add(label.p.id);
    const first = catalog.familyWords[i][0];
    if (first && first.length >= 5 && seen.has(first) && owners.get(first) <= rules.rareMax) rare.add(label.p.id);
  });
  const ids = pair.size >= 1 && pair.size <= rules.maxPair ? pair : rare.size ? rare : null;
  return ids ? { ids, words: [...seen] } : null;
}
