'use client';
import { useEffect, useMemo, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { useKos } from '@/components/KosProvider';
import { occupancyMaps } from '@/lib/sharedOccupancy';

const generated = new Set();

// Memuat seluruh data kos yang sedang dipilih. Dipanggil ulang setiap ada perubahan (bump()).
export async function allRows(build) {
  const rows = [];
  const size = 500;
  for (let offset = 0; ; offset += size) {
    const { data, error } = await build().order('id').range(offset, offset + size - 1);
    if (error) return { error };
    rows.push(...data);
    if (data.length < size) return { data: rows };
  }
}

export function useData({ fullRoomHistory = false, requireBookings = false } = {}) {
  const { kosId, ver } = useKos();
  const [raw, setRaw] = useState(null);
  const [err, setErr] = useState(null);

  useEffect(() => {
    if (!kosId) return;
    let alive = true;
    (async () => {
      try {
        // buat tagihan sewa yang sudah waktunya terbit (sekali per sesi per kos)
        if (!generated.has(kosId)) { generated.add(kosId); await supabase.rpc('generate_invoices', { p_kos: kosId, p_days_ahead: 7 }); }
        const q = (t, cols = '*') => supabase.from(t).select(cols).eq('kos_id', kosId);
        const read = (table, column, ascending = true) => {
          const build = () => q(table).order(column, { ascending });
          return fullRoomHistory ? allRows(build) : build();
        };
        const res = await Promise.all([
          read('rooms', 'code'),
          read('occupants', 'name'),
          read('leases', 'start_date', false),
          read('invoice_summary', 'due_date', false),
          read('payments', 'paid_at', false),
          q('expense_categories').order('name'),
          q('expenses').order('date', { ascending: false }),
        ]);
        const bad = res.find((r) => r.error);
        if (bad) throw bad.error;
        // transaksi lain bersifat opsional (aman bila database belum diperbarui)
        const ce = await q('cash_entries').order('date', { ascending: false });
        const entries = ce.error ? [] : ce.data;
        const dp = await q('deposits').order('created_at', { ascending: false });
        const deposits = dp.error ? [] : dp.data;
        const bk = await read('bookings', 'check_in');
        if (requireBookings && bk.error) throw bk.error;
        const bookings = bk.error ? [] : bk.data;
        const [lc, sh] = await Promise.all([read('lease_companions', 'joined_on', false), read('invoice_shares', 'id')]);
        const multiReady = !lc.error && !sh.error;
        const companions = lc.error ? [] : lc.data, shares = sh.error ? [] : sh.data;
        if (alive) {
          const [rooms, occupants, leases, invoices, payments, categories, expenses] = res.map((r) => r.data);
          setRaw({ kosId, rooms, occupants, leases, invoices, payments, categories, expenses, entries, deposits, bookings, companions, shares, multiReady });
          setErr(null);
        }
      } catch (e) { if (alive) setErr(e.message || 'Gagal memuat data'); }
    })();
    return () => { alive = false; };
  }, [kosId, ver, fullRoomHistory, requireBookings]);

  return useMemo(() => {
    if (!raw || raw.kosId !== kosId) return { ready: false, err };
    const num = (x) => Number(x) || 0;
    const fix = (a, keys) => a.map((r) => { const o = { ...r }; for (const k of keys) if (o[k] != null) o[k] = num(o[k]); return o; });
    const rooms = fix(raw.rooms, ['rent']);
    const leases = fix(raw.leases, ['rent']);
    const invoices = fix(raw.invoices, ['amount', 'paid', 'pending', 'outstanding']);
    const payments = fix(raw.payments, ['amount']);
    const expenses = fix(raw.expenses, ['amount']);
    const entries = fix(raw.entries || [], ['amount', 'interest']);
    const deposits = fix(raw.deposits || [], ['amount']);
    const bookings = fix(raw.bookings || [], ['rent', 'dp_amount', 'refund_amount', 'forfeit_amount']);
    const bookByRoom = new Map(bookings.filter((b) => b.status === 'aktif').map((b) => [b.room_id, b])); // booking aktif per kamar
    // saldo deposit per sewa (yang aktif): terima − kembali − potong
    const depByLease = new Map();
    for (const x of deposits) if (x.status === 'aktif') depByLease.set(x.lease_id, (depByLease.get(x.lease_id) || 0) + (x.kind === 'terima' ? x.amount : -x.amount));
    const by = (a) => new Map(a.map((x) => [x.id, x]));
    const roomById = by(rooms), occById = by(raw.occupants), invById = by(invoices), catById = by(raw.categories);
    const activeByRoom = new Map(), activeByOcc = new Map();
    for (const l of leases) if (l.status === 'aktif') { activeByRoom.set(l.room_id, l); activeByOcc.set(l.occupant_id, l); }
    const {activeCompanionByOcc, companionsByLease} = occupancyMaps(leases, raw.companions || []);
    const leaseById = by(leases), sharesByInvoice = new Map();
    for (const share of raw.shares || []) { if (!sharesByInvoice.has(share.invoice_id)) sharesByInvoice.set(share.invoice_id, []); sharesByInvoice.get(share.invoice_id).push(share); }
    const activeCompanions = (id) => (companionsByLease.get(id)||[]).filter(c=>!c.left_on);
    const outByOcc = new Map();
    for (const i of invoices) if (i.outstanding > 0 && i.status !== 'batal') outByOcc.set(i.occupant_id, (outByOcc.get(i.occupant_id) || 0) + i.outstanding);
    return {
      ready: true, err,
      rooms, occupants: raw.occupants, leases, invoices, payments, categories: raw.categories, expenses, entries, deposits, depByLease, bookings, bookByRoom,
      roomById, occById, invById, catById, activeByRoom, activeByOcc, outByOcc,
      multiReady:raw.multiReady, companions:raw.companions || [], sharesByInvoice, activeCompanionByOcc, companionsByLease, leaseById, activeCompanions,
      activePeople:activeByOcc.size+activeCompanionByOcc.size,
      isOccupying:(id)=>activeByOcc.has(id)||activeCompanionByOcc.has(id),
      roomCode: (id) => roomById.get(id)?.code || '—',
      occName: (id) => occById.get(id)?.name || '—',
    };
  }, [raw, err, kosId]);
}
