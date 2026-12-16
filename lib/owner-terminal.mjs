export const TERMINAL = '/owner-terminal';
export const sections = [
  ['', 'Ringkasan', '/beranda'],
  ['monitor', 'Monitor', '/rekap'],
  ['portfolio', 'Portofolio', '/aset'],
  ['capital', 'Capital', '/dana'],
  ['intelligence', 'Intelligence', '/analisis'],
  ['settings', 'Pengaturan', '/pengaturan'],
];
export const defaults = Object.freeze({ theme:'light', density:'compact', workspace:'all', landing:'', hideValues:true, collapsed:false, locale:'id-ID', currency:'IDR' });
export const options = {
  theme:['light','dark','system'], density:['compact','comfortable'],
  landing:sections.map(([key])=>key), locale:['id-ID','en-US'], currency:['IDR','USD','SGD','EUR'],
};
export const hrefFor = (key) => key ? TERMINAL + '/' + key : TERMINAL;
export const isSection = (key) => sections.some(([id]) => id === key);
export const availableWorkspace = (key,businesses) => key === 'all' || key === 'personal' || businesses.some(b=>b.id===key);
export function preferences(input,businesses) {
  if (!input || typeof input !== 'object' || Array.isArray(input) || Object.keys(input).length !== Object.keys(defaults).length) return null;
  if (!Object.entries(options).every(([key,values])=>values.includes(input[key]))) return null;
  if (typeof input.hideValues !== 'boolean' || typeof input.collapsed !== 'boolean' || !availableWorkspace(input.workspace,businesses)) return null;
  return Object.fromEntries(Object.keys(defaults).map(key=>[key,input[key]]));
}
export function resolvePreferences(input,businesses) {
  return preferences(input && !availableWorkspace(input.workspace,businesses) ? {...input,workspace:'all'} : input,businesses) ?? {...defaults};
}
export function financialText(value,prefs) {
  if (prefs.hideValues) return '••••';
  if (!Number.isFinite(value)) return '—';
  return new Intl.NumberFormat(prefs.locale,{style:'currency',currency:prefs.currency}).format(value);
}
