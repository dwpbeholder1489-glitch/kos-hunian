'use client';

import { useEffect, useRef, useState } from 'react';
import { rp, angka } from '@/lib/format';
import { interpretSmartVoice, resolveCashierSpeech, voiceAliasKey } from '@/lib/kasir-smart-match.mjs';
import { groupVoiceAliases } from '@/lib/kasir-voice-aliases.mjs';
import { supabase } from '@/lib/supabase';
import SmartVoicePanel from './SmartVoicePanel';
import useSmartVoiceCapture from './useSmartVoiceCapture';
import styles from './kasir.module.css';

const MAX_HISTORY = 35;
const MAX_ALIASES = 70;
const formatProfileKey = scope => 'prasara.smartVoice.v1.' + scope;
const actionLabels = {add:'Masuk keranjang',subtract:'Jumlah dikurangi',remove:'Dihapus',unit:'Satuan diubah','set-qty':'Jumlah diperbarui',price:'Harga diperbarui'};

export default function VoiceSale({products,units,cart,thumbs,scope,businessId,autoCorrection=true,summary,priceOf,onAction,onUndo:undo,onCloseToCart,onManualSearch,disabled,launch=0,onSwitchScan}) {
  const [open,setOpen] = useState(false);
  const [notice,setNotice] = useState('');
  const [lastText,setLastText] = useState('');
  const [review,setReview] = useState(null);
  const [foundKey,setFoundKey] = useState(null);
  const [history,setHistory] = useState([]);
  const [canUndo,setCanUndo] = useState(false);
  const trigger = useRef(null);
  const priorLaunch=useRef(launch);
  const pending = useRef(null);
  const live = useRef(null);
  const lastAutoAdd = useRef(null);
  const profile = useRef({history:[],aliases:{}});
  const shared = useRef([]);
  const aliasRequest = useRef(0);
  const aliasScope = useRef(businessId);

  const persist = next => {
    profile.current = next;
    setHistory(next.history);
    try { localStorage.setItem(formatProfileKey(scope), JSON.stringify(next)); } catch {}
  };

  useEffect(() => {
    let saved;
    try { saved=JSON.parse(localStorage.getItem(formatProfileKey(scope))); } catch {}
    const h=Array.isArray(saved?.history)?saved.history.filter(x=>x && typeof x.text==='string').slice(0,MAX_HISTORY):[];
    const a=saved?.aliases && typeof saved.aliases==='object' && !Array.isArray(saved.aliases) ? saved.aliases : {};
    profile.current={history:h,aliases:a};
    setHistory(h);
  }, [scope]);

  const includeShared = (rows, request) => {
    if (request===aliasRequest.current && Array.isArray(rows)) shared.current=rows;
  };
  useEffect(() => {
    if (!businessId || !open || !autoCorrection) return;
    const request=++aliasRequest.current;
    const controller=new AbortController();
    supabase.rpc('kasir_voice_alias_list',{p_kos:businessId}).abortSignal(controller.signal).then(({data,error})=>{
      if (!error) includeShared(data,request);
    }).catch(()=>{});
    return () => controller.abort();
  }, [businessId,open,autoCorrection]);
  useEffect(() => {
    shared.current=[];
    aliasScope.current=businessId;
    return () => {aliasScope.current=null;aliasRequest.current++;};
  }, [businessId]);

  const context = () => ({products,units,cart,aliases:autoCorrection ? groupVoiceAliases(shared.current,profile.current.aliases) : {},allowSoundHints:autoCorrection});
  const interpret = text => interpretSmartVoice(text,context());
  const rank = (text, alternatives=[]) => resolveCashierSpeech(text,alternatives,context(),autoCorrection);
  const capture = useSmartVoiceCapture({
    enabled:!disabled && open,
    onNotice:setNotice,
    canSubmit:(text,alternatives) => {
      if (autoCorrection && pending.current?.choices?.length) {
        const terms=voiceAliasKey(text).replace(/^yang /,'').split(' ').filter(Boolean);
        if (terms.length && pending.current.choices.filter(c=>terms.every(t=>voiceAliasKey(c.product.name+' '+c.unit?.name).split(' ').includes(t))).length===1) return true;
      }
      const result=rank(text,alternatives);
      if (autoCorrection && pending.current?.incomplete && pending.current.query) {
        const joined=interpret(pending.current.query+' '+text);
        if (joined.action==='add' && joined.qty>0 && !joined.incomplete && joined.choices?.some(c=>pending.current.choices.some(p=>p.product.id===c.product.id))) return true;
      }
      return result.incomplete !== true && (result.kind !== 'error' || result.incomplete === false);
    },
    onCommand:(text,alternatives) => live.current?.(text,alternatives),
  });

  const setPending = value => { pending.current=value?{...value,at:Date.now()}:null; setReview(pending.current); };
  const close = (restore = true) => {
    capture.reset();
    lastAutoAdd.current=null;
    setOpen(false); setPending(null); setNotice(''); setLastText(''); setFoundKey(null); setCanUndo(false);
    if (restore) requestAnimationFrame(() => trigger.current?.focus({preventScroll:true}));
  };
  useEffect(() => {
    if (disabled && open) close(false);
  }, [disabled,open]);
  useEffect(() => {
    if (launch===priorLaunch.current || disabled) return;
    priorLaunch.current=launch;
    setOpen(true);setNotice('');
  }, [launch,disabled]);

  const record = (text, choice, result, action, query, explicit) => {
    const label=choice.product.name;
    const unit=result.line?.unit || choice.line?.unit || choice.unit?.name || '';
    const qty=Number(result.qty) || 0;
    const price=Number(result.line?.price ?? choice.line?.price) || 0;
    const entry={id:globalThis.crypto?.randomUUID?.() || Date.now()+'.'+Math.random(),text,label,qty,unit,price,action,at:new Date().toISOString()};
    let nextAliases=profile.current.aliases;
    const key=query ? voiceAliasKey(query) : '';
    if (autoCorrection && explicit && action==='add' && key && key!==voiceAliasKey(label) && key.length<=80 && key.split(' ').length<=8 && !/\b\d{6,}\b/.test(key) && unit && !['__proto__','constructor','prototype'].includes(key)) {
      const prev=Object.hasOwn(nextAliases,key)?nextAliases[key]:null;
      nextAliases=Object.fromEntries([...Object.entries(nextAliases).filter(([k])=>k!==key),[key,{productId:choice.product.id,unit,count:prev?.productId===choice.product.id?Math.min(9,(Number(prev.count)||0)+1):1}]].slice(-MAX_ALIASES));
      if (businessId) {
        aliasRequest.current++;
        supabase.rpc('kasir_voice_alias_confirm',{p_kos:businessId,p_alias:key,p_product:choice.product.id,p_unit:unit}).then(({data,error})=>{
          if (error || aliasScope.current!==businessId || !data?.alias) return;
          const prior=shared.current.find(row=>row.alias===data.alias && row.productId===data.productId && row.unit===data.unit);
          if (prior && Number(prior.count)>Number(data.count)) return;
          shared.current=[...shared.current.filter(row=>row!==prior),data].slice(-600);
        }).catch(()=>{});
      }
    }
    persist({history:[entry,...profile.current.history].slice(0,MAX_HISTORY),aliases:nextAliases});
  };

  const apply = (result, choice, text, explicit = false) => {
    if (!choice?.product) return;
    if (result.action==='add' && !(result.qty>0)) {
      setPending({...result,choices:[choice],selected:explicit});
      setNotice('Produknya sudah dipilih. Sebut jumlah dan satuannya, misalnya “tiga pcs”.');
      return;
    }
    const dedupeKey=!explicit && result.action==='add'
      ? [choice.product.id,choice.unit?.name,Number(result.qty)].join('|') : '';
    if (dedupeKey && lastAutoAdd.current?.key===dedupeKey && Date.now()-lastAutoAdd.current.at<1800) return;
    const changed=onAction({action:result.action,...choice,qty:result.qty});
    if (!changed?.ok) { setNotice(changed?.message || 'Keranjang belum berubah.'); return; }
    if (dedupeKey) lastAutoAdd.current={key:dedupeKey,at:Date.now()};
    setPending(null);
    setFoundKey(changed.line?.key || null);
    setCanUndo(Boolean(changed.undo?.keys?.length));
    const label=actionLabels[result.action] || 'Keranjang diperbarui';
    const matchLabel=result.chosenTranscript && result.chosenTranscript!==text ? 'Alternatif suara cocok dengan ' + choice.product.name + ' · ' : '';
    setNotice(changed.warning ? label + '. ' + changed.warning : matchLabel + label + '.');
    record(text,choice,changed,result.action,result.heardQuery || result.query,explicit && !result.conflictingIdentity);
  };

  const pick = choice => {
    const r=pending.current;
    if (r) apply(r,choice,r.text || lastText,true);
  };

  live.current = (text, alternatives=[]) => {
    if (!open || disabled || !String(text).trim()) return;
    const t=String(text).trim();
    let r=rank(t,alternatives);
    const prev=pending.current && Date.now()-pending.current.at<45000 ? pending.current : null;
    if (!prev && pending.current) setPending(null);
    if (r.kind==='ignore') return;
    setLastText(t);
    if (r.kind==='search') {
      const search=interpret(r.query);
      if (search.choices?.length) {
        setPending({...search,text:t});
        setNotice('Pilih produk, lalu sebut jumlah dan satuannya jika ingin menambahkan.');
      } else {
        setPending(null);
        setNotice(search.message || 'Produk belum ditemukan di katalog.');
      }
      return;
    }
    if (r.kind==='total') {
      setNotice('Total belanja ' + rp(summary.total) + (summary.pending ? ' sebelum promo terkonfirmasi.' : summary.estimated ? ' (perkiraan, promo dikonfirmasi saat bayar).' : '.'));
      return;
    }
    if (r.kind==='cancel') { setPending(null); setNotice('Pilihan dibatalkan. Keranjang tidak berubah.'); return; }
    if (r.kind==='confirm') {
      if (!prev?.choices?.length) { setNotice('Belum ada pilihan yang perlu dikonfirmasi.'); return; }
      const idx = r.index ?? (r.explicit && prev.choices.length === 1 ? 0 : -1);
      const selected=prev.choices[idx];
      if (!selected) { setNotice('Sebut nomor pilihan, misalnya “pilih nomor dua”.'); return; }
      apply(prev,selected,prev.text || t,true);
      return;
    }
    if ((autoCorrection || prev?.selected) && prev?.choices?.length===1 && !(prev.qty>0) && /^[\d\s\p{L}]+$/u.test(t)) {
      const chosen=prev.choices[0];
      const expected=interpret(chosen.product.name+' '+t);
      const choice=expected.choices?.find(c=>c.product.id===chosen.product.id);
      if (expected.qty>0 && choice && expected.choices.filter(c=>c.product.id===chosen.product.id).length===1) {
        apply({...expected,query:prev.query,action:prev.action},choice,prev.text || t,true);
        return;
      }
    }
    if (autoCorrection && prev?.incomplete && prev.action==='add' && prev.query && (r.kind==='error' || r.incomplete || !r.query || r.query.split(' ').length<=2)) {
      const stitched=interpret(prev.query+' '+t);
      const overlaps=stitched.choices?.some(c=>prev.choices.some(p=>p.product.id===c.product.id));
      if (stitched.action==='add' && stitched.qty>0 && !stitched.incomplete && overlaps) r=stitched;
    }
    if (autoCorrection && (r.kind==='error' || r.incomplete) && prev?.choices?.length) {
      const words=voiceAliasKey(t).replace(/^yang /,'').split(' ').filter(Boolean);
      const narrowed=prev.choices.filter(c=>words.length && words.every(w=>voiceAliasKey(c.product.name+' '+c.unit?.name).split(' ').includes(w)));
      if (narrowed.length===1) { apply(prev,narrowed[0],prev.text || t,true); return; }
    }
    if (r.kind==='resolved') apply(r,r.choices[0],t);
    else if (r.kind==='suggestions') {
      setPending({...r,text:t});
      setNotice(r.message || 'Ada beberapa kecocokan. Pilih di layar atau sebut nomor pilihan.');
    } else {
      setPending(null);
      setNotice(r.message || 'Belum menemukan perintah lengkap. Sebut barang, jumlah, dan satuan.');
    }
  };

  const line=cart.find(c=>c.key===foundKey);
  const product=line && products.find(p=>p.id===line.product_id);
  const unit=line && units.find(u=>u.product_id===line.product_id && u.name===line.unit);
  const found=product && unit ? {product,unit,line} : null;
  const adjust=(action,selected,extras={}) => {
    if (!selected) return;
    const r=onAction({action,...selected,...extras});
    if (!r?.ok) { setNotice(r?.message || 'Keranjang belum berubah.'); return; }
    setFoundKey(r.line?.key || null);
    setCanUndo(Boolean(r.undo?.keys?.length));
    setNotice(r.warning || (actionLabels[action] || 'Keranjang diperbarui') + '.');
  };

  return <>
    <button type="button" className={styles.voiceMic} ref={trigger} aria-label="Tambah barang dengan suara"
      title="Smart Voice Cashier" disabled={disabled} onClick={() => { setOpen(true); setNotice(''); }}>
      <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><rect x="9" y="3" width="6" height="12" rx="3" /><path d="M5 11v1a7 7 0 0 0 14 0v-1M12 19v3m-3 0h6" /></svg>
    </button>
    {open && !disabled && <SmartVoicePanel
      listening={capture.listening} supported={capture.supported}
      transcript={capture.listening ? capture.transcript || lastText : lastText || capture.transcript} notice={notice}
      history={history} found={found} review={review} cartSummary={summary} autoCorrection={autoCorrection}
      thumbs={thumbs} units={units} priceOf={priceOf} canUndo={canUndo}
      onToggleListen={() => capture.listening ? capture.stop() : capture.start()}
      onClose={() => close()} onSwitchScan={onSwitchScan ? mode=>{close(false);onSwitchScan(mode);} : undefined} onFinish={() => {close(false);onCloseToCart();}}
      onManualSearch={text => {capture.stop();onManualSearch(text || pending.current?.query || lastText);close(false);}}
      onText={text => {capture.stop();live.current?.(text);}}
      onPick={pick}
      onQty={(option,qty)=>adjust('set-qty',option,{qty})}
      onUnit={(option,target)=>adjust('unit',option,{unit:target})}
      onPrice={(option,price)=>adjust('price',option,{price})}
      onAddMore={option=>adjust('add',option,{qty:1})}
      onUndo={()=>{lastAutoAdd.current=null;const result=undo();setCanUndo(false);setNotice(result?.ok?'Perubahan terakhir diurungkan.':result?.message || 'Keranjang sudah berubah.');}}
    />}
  </>;
}
