import { supabase } from '@/lib/supabase';
import { dateKey, periods, saleEvent, shiftDay } from '@/lib/product-intelligence.mjs';
import { reportRows } from '@/lib/report-rows.mjs';

const columns = 'id,name,sku,category_id,base_unit,cost,stock,min_stock,active,is_kit,units:product_units(name,qty,price_retail,sort)';
const check = ({ data, error }) => {
  if (error) throw error;
  return data;
};

export async function catalog(kosId, signal) {
  const [products, categories] = await Promise.all([
    reportRows(() => supabase.from('products').select(columns).eq('kos_id', kosId).order('name').order('id'), signal),
    reportRows(() => supabase.from('product_categories').select('id,name').eq('kos_id', kosId).order('id'), signal),
  ]);
  const names = new Map(categories.map((category) => [category.id, category.name]));
  return products.map((product) => ({
    ...product, category: names.get(product.category_id),
    price: product.units.find((unit) => unit.sort === 0)?.price_retail ?? null,
  }));
}

// Supplemental feeds should never prevent the transaction series from rendering.
const optional = async (load) => {
  try { return await load(); } catch { return null; }
};

const midnight = (day) => day + 'T00:00:00+07:00';

export async function loadProduct(kosId, product, end, days, cache, onCore, signal) {
  const ranges = periods(end, days);
  const { current, previous } = ranges;
  const detail = (table, fields) => supabase.from(table).select(fields).eq('kos_id', kosId).eq('product_id', product.id);
  const moveFields = 'id,created_at,delta,stock_after,kind,note';
  const movesQuery = () => detail('stock_moves', moveFields).order('created_at').order('id');
  const report = (range) => supabase.rpc('retail_report', { p_kos: kosId, p_from: range.from, p_to: range.to }).then(check);
  const [sales, returns] = await Promise.all([
    reportRows(() => detail('sale_lines', 'id,qty,unit_qty,cost,line_total,tax_amount,sale:sales!inner(id,sale_date,sold_at,status,subtotal,total,contact_id)')
      .eq('sale.status', 'selesai').gte('sale.sale_date', previous.from).lte('sale.sale_date', current.to).order('id'), signal),
    reportRows(() => detail('sale_return_lines', 'id,qty,unit_qty,cost,amount,original:sale_lines!sale_return_lines_sale_line_id_fkey(qty,tax_amount),ret:sale_returns!inner(sale_id,return_date,created_at)')
      .gte('ret.return_date', previous.from).lte('ret.return_date', current.to).order('id'), signal),
  ]);
  const base = {
    ranges, product,
    events: [...sales.map((row) => saleEvent(row)), ...returns.map((row) => saleEvent(row, true))],
  };
  signal.throwIfAborted();
  onCore({ ...base, reports: [null, null], suppliers: null, prices: null, moves: [], stockUnavailable: true, supplementalPending: true });
  const [stock, reports, suppliers, prices] = await Promise.all([
    optional(() => Promise.all([
      reportRows(() => movesQuery().gte('created_at', midnight(previous.from)).lt('created_at', midnight(shiftDay(current.to, 1))), signal),
      detail('stock_moves', 'stock_after').lt('created_at', midnight(previous.from)).order('created_at', { ascending: false }).order('id', { ascending: false }).limit(1).abortSignal(signal).maybeSingle().then(check),
    ])),
    Promise.all([current, previous].map((range) => optional(() => cache.get('report:' + range.from + ':' + range.to, () => report(range), Boolean)))),
    optional(() => supabase.rpc('supplier_items_for', { p_kos: kosId, p_product: product.id }).abortSignal(signal).then(check)),
    optional(() => reportRows(() => detail('price_history', 'id,unit,kind,list_name,old_price,new_price,changed_at')
      .gte('changed_at', midnight(current.from)).lt('changed_at', midnight(shiftDay(current.to, 1)))
      .order('changed_at', { ascending: false }).order('id'), signal)),
  ]);
  const [moves, opening] = stock ?? [[], null];
  return {
    ...base, reports, suppliers, prices: prices?.map((entry) => ({ ...entry, date: dateKey(entry.changed_at) })) ?? null,
    baseline: opening?.stock_after, stockUnavailable: stock == null,
    moves: moves.map((move) => ({ ...move, date: dateKey(move.created_at) })),
  };
}
