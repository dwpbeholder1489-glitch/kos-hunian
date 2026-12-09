const round = value => Math.round(Number(value) * 1000) / 1000;
const serials = value => String(value || '').split(/[\n,]+/).map(s => s.trim()).filter(Boolean);
export const smartCartKey = (cart,tier,contact,autoWholesale) =>
  JSON.stringify(cart.map(c => [c.product_id,c.unit,c.qty,c.auto ? null : c.price])) + tier + (contact || '') + String(autoWholesale);

export function changeSmartCart(cart,{action,product,unit,line,qty,price}, {priceOf,reprice,policy}) {
  const fail = message => ({ok:false,message});
  if (!product) return fail('Produk ini tidak lagi tersedia di katalog.');
  const source = line ? cart.find(c => c.key === line.key && c.product_id === product.id) : null;
  const key = unit ? product.id + '|' + unit.name : source?.key;
  const replace = (from,to) => cart.flatMap(row => row.key === from ? to : [row]);
  const totalStock = Number(product.stock || 0) - Number(product.reserved || 0) - Number(product.held || 0);
  const used = rows => rows.filter(row => row.product_id === product.id).reduce((sum,row)=>sum+Number(row.qty)*Number(row.unit_qty || 1),0);
  let next, resultKey = key, changedQty = Number(qty);
  if (action === 'add') {
    if (!unit || unit.product_id !== product.id || !(Number(unit.qty) > 0) || !(qty > 0) || qty > 999) return fail('Jumlah atau satuannya belum benar.');
    const prior = cart.find(row => row.key === key);
    const amount = round(Number(prior?.qty || 0) + Number(qty));
    const manual = price!=null;
    if (manual && (!Number.isInteger(price) || !(price>0) || price>1000000000)) return fail('Masukkan harga rupiah yang valid.');
    const amountPrice = manual ? price : prior?.auto === false ? Number(prior.price) : priceOf(unit, amount);
    if (!(amountPrice > 0)) return fail('Harga jual satuan ini belum tersedia.');
    const entry = prior ? {...prior,qty:amount,...(manual?{price:amountPrice,auto:false}:{})} : {key,product_id:product.id,name:product.name,unit:unit.name,unit_qty:Number(unit.qty),qty:amount,price:amountPrice,auto:!manual,...(product.track_serial ? {serials:''} : {})};
    next = prior ? replace(key,[entry]) : [...cart,entry];
  } else {
    if (!source) return fail('Baris tersebut tidak ada lagi di keranjang.');
    if (action === 'remove') {
      next = replace(source.key,[]);
      changedQty = Number(source.qty);
      resultKey = source.key;
    } else if (action === 'subtract' || action === 'set-qty') {
      if (!(qty >= 0) || (action === 'subtract' && qty === 0) || qty > 999) return fail('Jumlahnya belum benar.');
      const wanted = action === 'subtract' ? round(Number(source.qty) - Number(qty)) : round(qty);
      if (wanted < 0) return fail('Jumlah yang dikurangi melebihi isi baris.');
      if (wanted > 0 && serials(source.serials).length > wanted * Number(source.unit_qty || 1)) return fail('Sesuaikan nomor seri di keranjang sebelum mengurangi jumlah.');
      next = replace(source.key,wanted === 0 ? [] : [{...source,qty:wanted}]);
      resultKey = source.key;
    } else if (action === 'unit') {
      if (!unit || unit.product_id !== product.id || !(Number(unit.qty) > 0)) return fail('Satuan tujuan tidak tersedia.');
      if (source.unit === unit.name) return fail('Satuan itu sudah dipakai.');
      const oldFactor = Number(source.unit_qty || 1), newFactor = Number(unit.qty);
      const baseQty = round(Number(source.qty)*oldFactor);
      const quotient = baseQty/newFactor;
      const partial = Math.abs(quotient - Math.round(quotient)) > 0.0005;
      const moved = partial ? Math.floor(quotient) : Math.round(quotient);
      const rest = partial ? round((baseQty - moved*newFactor)/oldFactor) : 0;
      if (!(moved > 0)) return fail('Jumlah belum cukup untuk satu kemasan baru. Sesuaikan di keranjang.');
      if (rest && serials(source.serials).length) return fail('Atur satuan dan nomor seri dari keranjang untuk pembagian kemasan.');
      const prior = cart.find(row=>row.key===key);
      const targetQty = round(moved + Number(prior?.qty || 0));
      const newPrice = priceOf(unit,targetQty);
      const allSerials = [...serials(source.serials),...serials(prior?.serials)];
      if (!(newPrice > 0)) return fail('Harga satuan tujuan belum tersedia.');
      if (new Set(allSerials).size !== allSerials.length || allSerials.length > targetQty*newFactor) return fail('Periksa nomor seri kedua baris di keranjang.');
      const target={...source,key,unit:unit.name,unit_qty:newFactor,qty:targetQty,price:newPrice,auto:true,...((source.serials!==undefined || prior?.serials!==undefined)?{serials:allSerials.join(', ')}:{})};
      next=cart.flatMap(row=>row.key===source.key ? (rest>0 ? [{...source,qty:rest},target] : [target]) : row.key===key ? [] : [row]);
      changedQty=targetQty;
    } else if (action === 'price') {
      if (!Number.isInteger(price) || !(price > 0) || price > 1000000000) return fail('Masukkan harga rupiah yang valid.');
      next = replace(source.key,[{...source,price,auto:false}]);
      resultKey = source.key;
      changedQty = Number(source.qty);
    } else return fail('Perintah ini belum bisa dilakukan.');
  }
  const over = used(next) > totalStock + 0.0005;
  if (policy === 'tolak' && over && used(next) > used(cart) + 0.0005) return fail('Stok yang bisa dijual tidak cukup.');
  next = reprice(next);
  const changedKeys = [...new Set([...cart.map(r=>r.key),...next.map(r=>r.key)])].filter(k => lineFingerprint(cart.find(r=>r.key===k)) !== lineFingerprint(next.find(r=>r.key===k)));
  return {ok:true,cart:next,key:resultKey,line:next.find(c=>c.key===resultKey),qty:changedQty,warning:over && policy==='peringatkan' ? 'Stok tersedia tidak mencukupi; periksa stok fisik.' : '',undo:{before:cart.filter(r=>changedKeys.includes(r.key)),after:next.filter(r=>changedKeys.includes(r.key)),keys:changedKeys}};
}
const lineFingerprint = line => line ? JSON.stringify([line.key,line.qty,line.price,line.auto,line.unit_qty,line.serials || '']) : '';

export function undoSmartCart(current, undo, reprice) {
  if (!undo?.keys?.length || undo.keys.some(k => lineFingerprint(current.find(c=>c.key===k)) !== lineFingerprint(undo.after.find(c=>c.key===k)))) return null;
  return reprice([...current.filter(c=>!undo.keys.includes(c.key)),...undo.before]);
}
