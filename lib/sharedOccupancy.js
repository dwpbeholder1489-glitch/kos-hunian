// Satu kontrak = satu tagihan; penghuni pendamping hanya menambah jumlah orang.
export function occupancyMaps(leases, companions) {
  const activeCompanionByOcc = new Map(), companionsByLease = new Map();
  const activeLeases = new Set(leases.filter(l=>l.status==='aktif').map(l=>l.id));
  for (const c of companions) {
    if (!companionsByLease.has(c.lease_id)) companionsByLease.set(c.lease_id, []);
    companionsByLease.get(c.lease_id).push(c);
    if (!c.left_on && activeLeases.has(c.lease_id)) activeCompanionByOcc.set(c.occupant_id,c);
  }
  return { activeCompanionByOcc, companionsByLease };
}
export function invoicePeople(inv, companions, shares) {
  const ids = new Set([inv.occupant_id]);
  for (const c of companions) if (c.joined_on <= (inv.period_end || inv.due_date) && (!c.left_on || c.left_on >= (inv.period_start || inv.due_date))) ids.add(c.occupant_id);
  for (const s of shares) ids.add(s.occupant_id);
  return [...ids];
}
export function equalShares(amount, ids) {
  const total = Math.round(Number(amount));
  const base = Math.floor(total / ids.length), rem = total % ids.length;
  return ids.map((occupant_id,i)=>({occupant_id,amount:base+(i<rem?1:0)}));
}
export function payerAmounts(payments, inv) {
  const by = new Map();
  for (const p of payments) if (p.invoice_id===inv.id && ['terverifikasi','menunggu'].includes(p.status)) {
    const id=p.payer_occupant_id || inv.occupant_id;
    const v=by.get(id)||{paid:0,pending:0};
    v[p.status==='terverifikasi'?'paid':'pending']+=Number(p.amount)||0;
    by.set(id,v);
  }
  return by;
}
