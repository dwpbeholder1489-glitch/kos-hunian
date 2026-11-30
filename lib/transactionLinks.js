const UUID = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const KINDS = new Set(['order','shipment','credit','service','service-logistics','sale','wholesale','quote','project-invoice','invoice','payment','booking','lease','request','reservation']);

export const CUSTOMER_LINK_PATH = '/transaksi/pelanggan';
export const STAFF_LINK_PATH = '/transaksi/staf';
export const validTransactionId = (id) => UUID.test(id || '');
export const validTransactionToken = (token) => /^[a-f0-9]{64}$/.test(token || '');
export const customerTransactionUrl = (origin, token) => origin + CUSTOMER_LINK_PATH + '#' + token;

export function staffTransactionPath(kind, id) {
  return KINDS.has(kind) && validTransactionId(id) ? STAFF_LINK_PATH + '?' + new URLSearchParams({ jenis:kind, id }) : null;
}

export function transactionLoginReturn(value) {
  if (!value || !value.startsWith(STAFF_LINK_PATH + '?')) return null;
  const query = new URLSearchParams(value.slice(STAFF_LINK_PATH.length + 1));
  return staffTransactionPath(query.get('jenis'), query.get('id'));
}

export function appendTransactionLinks(text, urls) {
  return [text, ...urls.map(url => 'Lihat detail transaksi: ' + url)].join('\n\n');
}

export function staffTransactionMessage(text, origin, kind, id) {
  const path = staffTransactionPath(kind,id);
  return path ? appendTransactionLinks(text,[origin + path]) : text;
}
