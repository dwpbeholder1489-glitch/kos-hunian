// Catalog-only, deterministic speech matching. A match never changes the cart.
const WORD = new Map(['nol','satu','dua','tiga','empat','lima','enam','tujuh','delapan','sembilan','sepuluh','sebelas'].map((x,i)=>[x,i]));
const SMALL = 'satu|dua|tiga|empat|lima|enam|tujuh|delapan|sembilan';
const BELOW_100 = '(?:(?:'+SMALL+') puluh(?: (?:'+SMALL+'))?|(?:'+SMALL+') belas|sebelas|sepuluh|'+SMALL+')';
const NUM = '(?:[1-9]\\d{0,2}|(?:seratus|(?:'+SMALL+') ratus)(?: '+BELOW_100+')?|'+BELOW_100+')';
const UNIT_GROUP = {
  pcs:'pcs pc piece pieces biji buah', saset:'saset sachet', bungkus:'bungkus bks', renteng:'renteng renceng rtg',
  pak:'pak pack pck', dus:'dus kardus karton', box:'box boks', botol:'botol btl', cup:'cup', gelas:'gelas', kaleng:'kaleng',
  kg:'kg kilo kilogram', liter:'liter ltr', bal:'bal', ikat:'ikat iket', slop:'slop', lembar:'lembar', strip:'strip', pouch:'pouch',
  gram:'gram gr g', ml:'ml mililiter mili', lusin:'lusin', kodi:'kodi', rol:'rol roll',
};
const UNIT_ALIASES = new Map(Object.entries(UNIT_GROUP).flatMap(([canonical,names])=>names.split(' ').map(n=>[n,canonical])));
const UNIT = '(?:'+[...UNIT_ALIASES.keys()].sort((a,b)=>b.length-a.length).join('|')+')';
const COUNT_UNIT = '(?:'+[...UNIT_ALIASES].filter(([,key])=>!['ml','gram','liter','kg'].includes(key)).map(([name])=>name).join('|')+')';
const PCS_EQUIV = new Set(['pcs','saset','bungkus','botol','cup','gelas','kaleng','lembar','strip','pouch']);
// Known transcript confusions create suggestions only; never authorize a cart change.
const SOUND_SUGGESTIONS = new Map(['halo kak','halo ka','halokak','roti halo kak','a o ka','a o k a','a oka','ao ka'].map(x=>[x,'aoka']));
const PRODUCT_PHONETIC = new Map(Object.entries({
  akwa:'aqua', akua:'aqua', indomi:'indomie', endomi:'indomie', cokholatos:'chocolatos',
  chokolatos:'chocolatos', coklatos:'chocolatos', marimasz:'marimas', aikowa:'aoka',
}));
const GREETING = /^(?:halo|hallo|hello|hai|hei|assalamualaikum|selamat(?: pagi| siang| sore| malam)|terima kasih|makasih)(?:\s|$)/;
const NON_TRANSACTION = /^(?:apa kabar|permisi|maaf|tes(?: mikrofon| suara)?|cek mikrofon|saya (?:sedang|lagi)|lagi apa|sampai jumpa|sebentar|oke|ok)(?:\s|$)/;
const GENERIC_NAME = new Set('barang produk makanan minuman roti kecap air gula minyak sabun kopi teh mie susu beras plastik'.split(' '));
const PROTECTED = new Set(('merah hijau kuning biru hitam putih ungu pink oranye orange cokelat kopi vanila stroberi mangga jeruk lemon pandan '+
  'jambu anggur sirsak durian melon kelapa apel moka keju ayam sapi udang pedas original ori jumbo mini kecil besar regular lite light herbal '+
  'manis asin tawar tanpa gula balado bbq original spesial special').split(' '));
const squash = value => String(value??'').toLowerCase().normalize('NFKD').replace(/\p{M}/gu,'')
  .replace(/\b(?:pe\s+ce\s+es|p[.\s]+c[.\s]+s)\b/g,'pcs').replace(/\s+/g,' ').trim();

const SPOKEN_SIZE=new RegExp('\\b('+NUM+')\\s+(mili\\s*liter|mililiter|ml|mili|liter|ltr|kilogram|kilo|kg|gram|gr)\\b','g');
export function voiceAliasKey(value) {
  return squash(value)
    .replace(SPOKEN_SIZE, (all,n,u) => qtyOf(n)>0?String(qtyOf(n))+' '+u:all)
    .replace(/\bsetengah\s+(liter|kilogram|kilo|kg)\b/g,'0,5 $1')
    .replace(/\b(\d+(?:[.,]\d+)?)\s*(mili\s*liter|mililiter|ml|mili|liter|ltr|l|kilogram|kilo|kg|gram|gr|g)\b/g,(_,n,u)=>{
      const q=Number(n.replace(',','.'));
      if (/^(?:kg|kilo(?:gram)?)$/.test(u)) return String(q*1000)+'g';
      if (/^(?:liter|ltr|l)$/.test(u)) return String(q*1000)+'ml';
      return String(q)+(/^(?:g|gr|gram)$/.test(u)?'g':'ml');
    })
    .replace(/\bsedaap\b/g,'sedap').replace(/\bmi\b/g,'mie').replace(/\bcoco\s*pandan\b/g,'cocopandan')
    .replace(/\bcoklat\b/g,'cokelat').replace(/\bori\b/g,'original').replace(/\b(?:special)\b/g,'spesial')
    .replace(/\b(?:strawberry|strawberi)\b/g,'stroberi').replace(/\b(?:vanilla)\b/g,'vanila')
    .replace(/[^\p{L}\p{N}]+/gu,' ').replace(/\s+/g,' ').trim();
}

function unitKey(raw) {
  const name=squash(raw).replace(/^1\s+([^=]+?)\s*=.*$/,'$1');
  return UNIT_ALIASES.get(name)||name;
}

function qtyOf(raw){
  const s=squash(raw);
  if(/^\d{1,3}$/.test(s)) return Number(s);
  if(WORD.has(s)) return WORD.get(s);
  const hundred=s.match(/^(seratus|[a-z]+ ratus)(?: (.+))?$/);
  if(hundred){
    const hundreds=hundred[1]==='seratus'?1:WORD.get(hundred[1].split(' ')[0]);
    const rest=hundred[2]?qtyOf(hundred[2]):0;
    return hundreds&&rest!=null&&rest<100 ? hundreds*100+rest : null;
  }
  const tokens=s.split(' ');
  const a=WORD.get(tokens[0]), b=tokens[2]?WORD.get(tokens[2]):0;
  if(!a||b==null) return null;
  if(tokens[1]==='belas') return 10+a;
  if(tokens[1]==='puluh') return a*10+b;
  return null;
}

function dissect(text) {
  let s=squash(text).replace(/[.!?]+$/,'').replace(/^(?:(?:tolong|mohon)\s+)+/,'');
  if (!s||s.length>180) return null;
  if (/^(?:(?:cek|lihat|hitung|berapa|tampilkan)\s+)?(?:total(?:\s+(?:belanja(?:an)?|keranjang|harga))?|subtotal)(?:\s+(?:berapa|sekarang))?$/.test(s)) return {kind:'total'};
  const search=s.match(/^(?:tampilkan|cari|carikan)\s+(.+)$/);
  if (search) return {kind:'search',query:voiceAliasKey(search[1])};
  if (/^(?:tidak|batal(?:kan)?|abaikan|bukan|lewati)$/.test(s)) return {kind:'cancel'};
  if (/^(?:ya|iya|betul|benar|konfirmasi)$/.test(s)) return {kind:'confirm',index:null,explicit:s==='konfirmasi'};
  const confirm=s.match(/^(?:pilih(?:\s+(?:yang|nomor|produk))?|pilihan(?:\s+nomor)?|nomor|opsi|yang)\s+(?:ke[- ]?)?(pertama|satu|dua|tiga|empat|lima|enam|tujuh|delapan|sembilan|sepuluh|10|[1-9])$/);
  if(confirm) return {kind:'confirm',index:(confirm[1]==='pertama'?1:qtyOf(confirm[1]))-1};
  const operation=s.match(/^(?:(ubah|ganti|jadikan)\s+satuan|((?:kurangi?|kurang))|((?:hapus(?:kan)?|buang|keluarkan))|((?:tambah(?:kan)?|masukkan|beli)))\s+/);
  let action='add';
  if(operation){
    action=operation[1]?'unit':operation[2]?'subtract':operation[3]?'remove':'add';
    s=s.slice(operation[0].length).trim();
  }
  // Commands cannot be chained; terms like "dua pcs dan ... tiga pcs" must not be partly executed.
  if (action==='remove'&&/^(?:semua|seluruh)(?: barang| produk)?$|^(?:isi )?keranjang$/.test(s)) return null;
  if (/\b(?:lalu|kemudian|setelah itu)\b/.test(s)||s.includes(';')||/\b(?:kurangi|hapus|tambah|ubah satuan|ganti satuan)\b/.test(s)) return null;
  if (action==='unit') {
    const change=s.match(new RegExp('^(.+?)(?:\\s+dari\\s+('+UNIT+'))?\\s+(?:ke|menjadi|jadi)\\s+('+UNIT+')$'));
    if (!change) return null;
    return {action,query:voiceAliasKey(change[1]),unit:unitKey(change[3]),from:change[2]?unitKey(change[2]):null,qty:null};
  }
  // Strip the sell quantity only at an edge. A size internal to a name (Aqua 600 ml) stays in the query.
  const front=s.match(new RegExp('^('+NUM+')\\s+('+UNIT+')\\s+(.+)$'));
  const tail=s.match(new RegExp('^(.+?)\\s+('+NUM+')\\s*('+UNIT+')$'));
  if(front&&tail) return null;
  const parts=tail?[tail[1],tail[2],tail[3]]:front?[front[3],front[1],front[2]]:null;
  if(parts) {
    // A bare trailing mass or volume is often a product size, not the requested count.
    if (!operation && tail && ['ml','gram','liter','kg'].includes(unitKey(parts[2])) && /^\d+$/.test(parts[1]))
      return {action,query:voiceAliasKey(s),qty:null,unit:null,from:null};
    const qty=qtyOf(parts[1]);
    if(!qty || qty>999 || /\d[.,/]$/.test(parts[0]) ||
      (new RegExp('(?:^|\\s)'+NUM+'\\s*'+COUNT_UNIT+'(?:\\s|$)')).test(parts[0])) return null;
    return {action:action==='remove'?'subtract':action,query:voiceAliasKey(parts[0]),qty,unit:unitKey(parts[2]),from:null};
  }
  if (action==='subtract'||action==='remove') {
    if (/^\d+(?:[.,]\d+)?(?:\s|$)|(?:^|\s)\d+(?:[.,]\d+)?$/.test(s) && /(?:^|\s)(?:0|\d{4,}|\d+[.,]\d+)(?:\s|$)/.test(s)) return null;
    const n=s.match(new RegExp('^(.+?)\\s+('+NUM+')$'));
    const m=s.match(new RegExp('^('+NUM+')\\s+(.+)$'));
    if(n||m) return {action:'subtract',query:voiceAliasKey(n?n[1]:m[2]),qty:qtyOf(n?n[2]:m[1]),unit:null,from:null};
  }
  if (action==='remove') {
    const n=s.match(new RegExp('^(.+?)\\s+('+UNIT+')$'));
    if(n&&!/\d$/.test(n[1])) return {action,query:voiceAliasKey(n[1]),qty:null,unit:unitKey(n[2]),from:null};
  }
  // Preserve partial phrases for suggestions instead of implicitly adding one unit.
  return {action,query:voiceAliasKey(s),qty:null,unit:null,from:null};
}

function oneEdit(a,b) {
  if (Math.abs(a.length-b.length)>1||a===b) return false;
  if (a.length===b.length) {
    const diff=[...a].flatMap((c,i)=>c===b[i]?[]:[i]);
    return diff.length===1 || (diff.length===2&&diff[1]===diff[0]+1&&a[diff[0]]===b[diff[1]]&&b[diff[0]]===a[diff[1]]);
  }
  const [short,long]=a.length<b.length?[a,b]:[b,a];
  const i=[...short].findIndex((c,j)=>c!==long[j]);
  return i<0||short.slice(i)===long.slice(i+1);
}

function rankedProduct(query,p,learned){
  const words=[...new Set(query.split(' ').filter(Boolean))];
  const tokens=[...new Set(voiceAliasKey([p.name,p.brand,p.variant,p.variant_name,p.variant_label,p.size,p.size_label].filter(Boolean).join(' ')).split(' '))];
  const numberish=word=>/\d/.test(word);
  let exact=0, near=0, unsupported=0, weak=0;
  for(const word of words){
    if (tokens.includes(word)) { exact++; continue; }
    // Known pronunciations only lend support to an existing catalog entry.
    // Sizes and explicit variants are never replaced automatically.
    const phonetic = PRODUCT_PHONETIC.get(word);
    if (phonetic && tokens.includes(phonetic)) { near++; weak++; continue; }
    const candidates=tokens.filter(t=>Math.min(word.length,t.length)>=3&&oneEdit(word,t));
    if(candidates.length) {
      near++;
      if (word.length<5 || numberish(word) || PROTECTED.has(word) || candidates.some(t=>numberish(t)||PROTECTED.has(t))) weak++;
    } else if (word.length>=3&&tokens.some(t=>t.startsWith(word)||word.startsWith(t)&&t.length>=4)) {
      near++;
      weak++;
    } else unsupported++;
  }
  const score=(exact+near*.55)/Math.max(1,words.length);
  const strong=unsupported===0&&weak===0&&near===1&&exact>=1&&words.length>=2;
  const exactCode=[p.sku,p.barcode,p.code].filter(Boolean).some(x=>voiceAliasKey(x)===query);
  const explicitMismatch=words.some(w=>(numberish(w)||PROTECTED.has(w))&&!tokens.includes(w));
  const learnedHit=learned?.productId===p.id&&!explicitMismatch;
  return {product:p, score:exactCode?1:score, exact:exactCode||exact===words.length,
    exactName:voiceAliasKey(p.name)===query, exactCode, matched:exact+near,
    strong, learnedHit, explicitMismatch, corroborates:!unsupported&&!explicitMismatch};
}

export function interpretSmartVoice(text,{products=[],units=[],cart=[],aliases={},allowSoundHints=true}={}) {
  const command=dissect(text);
  if(!command) return {kind:'error',message:'Sebut satu perintah yang lengkap.',choices:[]};
  if(command.kind) return {...command,choices:[]};
  const {action,unit,from,query:heardQuery}=command;
  if (action==='add' && (GREETING.test(heardQuery)||NON_TRANSACTION.test(heardQuery)) && (!command.qty || !unit))
    return {kind:'ignore',choices:[]};
  const heardPrefix=allowSoundHints && action==='add' ? [...SOUND_SUGGESTIONS.keys()].sort((a,b)=>b.length-a.length)
    .find(prefix=>heardQuery===prefix||heardQuery.startsWith(prefix+' ')) : null;
  const soundHint=heardPrefix ? SOUND_SUGGESTIONS.get(heardPrefix) : null;
  const query=soundHint ? soundHint+heardQuery.slice(heardPrefix.length) : heardQuery;
  const qty=command.qty??(action==='subtract'?1:null);
  const incomplete=action==='add'&&(!qty||!unit)||action==='subtract'&&!qty;
  const base={action,qty,query,incomplete:Boolean(incomplete),choices:[],...(soundHint?{soundHint,heardQuery}:{})};
  if (!query) return {kind:'error',...base,message:'Nama barang belum terbaca.'};
  const onCart=action!=='add';
  const cartProducts=new Set(cart.map(x=>x.product_id));
  const learned=Object.prototype.hasOwnProperty.call(aliases||{},query) ? aliases[query] : null;
  const ranked=products.filter(p=>p?.id&&p.active!==false&&p.active!==0&&p.is_active!==false&&(!onCart||cartProducts.has(p.id)))
    .map(p=>rankedProduct(query,p,learned))
    .sort((a,b)=>Number(b.exact)-Number(a.exact)||b.score-a.score||Number(b.learnedHit)-Number(a.learnedHit)||String(a.product.name).localeCompare(String(b.product.name),'id'));
  const exact=ranked.filter(x=>x.exact);
  const terms=[...new Set(query.split(' ').filter(Boolean))];
  const eligible=exact.length ? exact : soundHint ? [] : ranked.filter(x=>x.score>=.42 || (x.learnedHit&&x.matched>0));
  if(!eligible.length) return {kind:'error',...base,message:onCart?'Barang itu belum ditemukan di keranjang.':'Tidak ada produk katalog yang cukup mirip. Sebut merek, varian atau ukuran.'};
  // Only deterministic catalog identity can change the cart without a choice.
  // Fuzzy scores, phonetic workarounds, and learned choices are ranking signals only.
  const one=exact.length===1 ? exact[0] : null;
  const specific=terms.length>=2
    || (one?.exactName && !GENERIC_NAME.has(query) && query.length>=3);
  const confidence=!soundHint && Boolean(one && (one.exactCode || specific));
  const ordered=[...eligible].sort((a,b)=>
    (b.score+(b.learnedHit ? .12 : 0)+(b.strong ? .04 : 0)-(b.explicitMismatch ? .2 : 0))
    -(a.score+(a.learnedHit ? .12 : 0)+(a.strong ? .04 : 0)-(a.explicitMismatch ? .2 : 0)));
  const candidates=confidence?[one]:ordered.slice(0,6);
  const choices=[]; let unavailable=false;
  for (const {product,score,learnedHit,corroborates} of candidates) {
    let options=units.filter(u=>u.product_id===product.id&&Number(u.qty)>0);
    let matching=unit?options.filter(u=>unitKey(u.name)===unit):options;
    if(unit==='pcs'&&!matching.length&&PCS_EQUIV.has(unitKey(product.base_unit))) matching=options.filter(u=>Number(u.qty)===1&&unitKey(u.name)===unitKey(product.base_unit));
    if (action==='add') {
      const unitMissing=Boolean(unit&&!matching.length);
      unavailable ||= unitMissing;
      const which=unitMissing?options:matching;
      choices.push(...which.map(u=>({product,unit:u,score,learned:learnedHit,corroborates})));
      continue;
    }
    let lines=cart.filter(x=>x.product_id===product.id && (!from||unitKey(x.unit)===from));
    if (action==='unit') {
      const target=matching;
      unavailable ||= !target.length;
      if(!target.length) continue;
      for (const line of lines)
        for (const u of target) if (u.name!==line.unit) choices.push({product,unit:u,line,score});
    } else {
      if(unit) lines=lines.filter(l=>matching.some(u=>u.name===l.unit)||unitKey(l.unit)===unit);
      for (const line of lines) {
        const active=options.find(u=>u.name===line.unit);
        if(active) choices.push({product,unit:active,line,score});
      }
    }
  }
  if(!choices.length) return {kind:'error',...base,message:unavailable?'Satuan tersebut belum tersedia.':'Baris atau satuan yang diminta belum ditemukan.'};
  const resolved=confidence&&choices.length===1&&!incomplete&&!unavailable;
  return {...base,kind:resolved?'resolved':'suggestions',corrected:false,
    choices:choices.slice(0,10),
    message:resolved?undefined:soundHint?'Mungkin maksudnya Aoka. Pilih produk yang benar; perintah suara ini tidak ditambahkan otomatis.':!qty&&['add','subtract'].includes(action)?'Jumlah belum disebut. Sebutkan jumlah sebelum barang diproses.':
      unavailable?'Satuan yang disebut tidak tersedia. Pilih satuan katalog yang benar.':!unit&&action==='add'?'Pilih satuan yang dimaksud.':'Apakah yang Anda maksud?'};
}

// An ASR N-best list is evidence for the product name, not for changing quantity,
// unit, action or a deliberately spoken variant in the original transcript.
const choiceId = choice => [choice.product?.id,choice.unit?.name,choice.line?.key].join('|');
const spokenBits = query => String(query??'').split(' ').filter(word=>/\d/.test(word)||PROTECTED.has(word));
const productBits = p => new Set(voiceAliasKey([p?.name,p?.brand,p?.variant,p?.variant_name,p?.variant_label,p?.size,p?.size_label].filter(Boolean).join(' ')).split(' '));
const decode = value => typeof value==='string'?value.trim():'';

export function rankCatalogTranscripts(primary, alternatives=[], ctx={}) {
  const primaryTranscript=decode(primary);
  const original=interpretSmartVoice(primaryTranscript,ctx);
  const originalResult={...original,primaryTranscript,chosenTranscript:primaryTranscript};
  // Do not reinterpret a greeting or a deliberate control command as an order.
  if (['ignore','confirm','cancel','total','search'].includes(original.kind)) return originalResult;
  const parsed=dissect(primaryTranscript);
  if (original.kind==='resolved') {
    if (original.action!=='add') return originalResult;
    const conflicts=new Map();
    for (const option of Array.isArray(alternatives)?alternatives.slice(0,4):[]) {
      const confidence=Number(option?.confidence);
      const otherText=decode(option?.transcript);
      if (!otherText||!(confidence>=.85&&confidence<=1)||squash(otherText)===squash(primaryTranscript)) continue;
      const other=interpretSmartVoice(otherText,ctx);
      const otherParsed=dissect(otherText);
      if (other.kind!=='resolved'||other.action!=='add'||!otherParsed?.qty||!otherParsed.unit) continue;
      const first=original.choices[0], alternate=other.choices[0];
      if (otherParsed.qty!==parsed.qty||otherParsed.unit!==parsed.unit) {
        if (alternate.product.id===first.product.id) return {...originalResult,kind:'error',choices:[],
          message:'Jumlah atau satuan terdengar berbeda. Ulangi perintah lengkap; belum ada barang yang ditambahkan.'};
        continue;
      }
      if (choiceId(alternate)!==choiceId(first)) conflicts.set(choiceId(alternate),alternate);
    }
    return conflicts.size ? {...originalResult,kind:'suggestions',choices:[original.choices[0],...conflicts.values()],
      conflictingIdentity:true,message:'Ada dua hasil dengar yang cocok dengan produk berbeda. Pilih produk yang benar.'} : originalResult;
  }
  if (!parsed?.action || parsed.action!=='add') return originalResult;
  const primaryHasOrder=Boolean(parsed.qty && parsed.unit);
  const protectedTerms=spokenBits(parsed.query);
  const greeting=GREETING.test(parsed.query)||Boolean(original.soundHint);
  const compatible = ch => {
    const bits=productBits(ch.product);
    return (!original.soundHint||bits.has(original.soundHint)) && protectedTerms.every(word=>bits.has(word));
  };
  const alternates=[];
  const done=new Set([squash(primaryTranscript)]);
  for (const option of Array.isArray(alternatives)?alternatives.slice(0,12):[]) {
    const transcript=decode(option?.transcript);
    const key=squash(transcript);
    if (!key||done.has(key)) continue;
    done.add(key);
    const action=dissect(transcript);
    if (!action||action.action!==parsed.action||action.from!==parsed.from ||
        (parsed.qty!=null&&parsed.qty!==action.qty)||(parsed.unit&&parsed.unit!==action.unit)) continue;
    const result=interpretSmartVoice(transcript,ctx);
    if (!['resolved','suggestions'].includes(result.kind)) continue;
    const choices=result.choices.filter(compatible);
    if (!choices.length) continue;
    const confidence=Number(option.confidence);
    alternates.push({transcript,result,choices,confidence:Number.isFinite(confidence)&&confidence>=0&&confidence<=1?confidence:0});
  }
  if (!alternates.length) return originalResult;
  alternates.sort((a,b)=>Number(b.result.kind==='resolved')-Number(a.result.kind==='resolved') || b.confidence-a.confidence);
  const best=alternates[0];
  const all=new Map();
  const include=(choice,score)=> {
    const id=choiceId(choice);
    const old=all.get(id);
    if (!old||score>old.score) all.set(id,{choice,score});
  };
  // Preserve the recognizer's primary suggestions even when they expose a
  // deliberate size mismatch (which callers show as choices, never auto-add).
  for (const choice of original.choices) include(choice,Number(choice.score)||0);
  for (const alt of alternates) for(const choice of alt.choices)
    include(choice,(Number(choice.score)||0)+alt.confidence*.22+(alt.result.kind==='resolved'?.12:0));
  const choices=[...all.values()].sort((a,b)=>b.score-a.score).slice(0,10).map(x=>x.choice);
  const chosen=best.choices[0];
  const learned=Object.prototype.hasOwnProperty.call(ctx.aliases||{},parsed.query)?ctx.aliases[parsed.query]:null;
  const primaryEvidence=original.choices.find(ch=>choiceId(ch)===choiceId(chosen));
  const primaryScore=Number(primaryEvidence?.score)||0;
  const confirmedAlias=learned?.productId===chosen.product.id&&Number(learned?.count)>=2&&
    (!learned.unit||unitKey(learned.unit)===parsed.unit);
  const confirmed = primaryEvidence?.corroborates===true && (primaryScore>=.74 || (primaryScore>=.5 && confirmedAlias));
  // Browser hypotheses are correlated, so duplicated alternatives alone are
  // not enough. Require independent support from the original catalog match,
  // with repeated in-business confirmation as an optional corroborator.
  if (primaryHasOrder && !greeting && confirmed && best.confidence>=.90 &&
      best.result.kind==='resolved' && best.choices.length===1 && all.size===1) {
    return {...best.result,kind:'resolved',corrected:true,choices:[chosen],primaryTranscript,chosenTranscript:best.transcript};
  }
  return {...original,kind:'suggestions',action:parsed.action,qty:parsed.qty??null,
    query:parsed.query,choices,corrected:false,incomplete:!primaryHasOrder,
    message:primaryHasOrder?'Apakah yang Anda maksud?':'Pilih produk, lalu sebut jumlah dan satuannya.',
    primaryTranscript,chosenTranscript:best.transcript};
}

export function resolveCashierSpeech(primary, alternatives=[], context={}, autoCorrection=true) {
  if (autoCorrection !== false) return rankCatalogTranscripts(primary,alternatives,context);
  const original=interpretSmartVoice(primary,{...context,aliases:{},allowSoundHints:false});
  return {...original,primaryTranscript:primary,chosenTranscript:primary,corrected:false};
}
