// Formato de montos, fechas y texto para mostrar en pantalla.
const LOCALE = 'es-AR';
const formatters = new Map();

export function money(cents, currency = 'ARS') {
  if (!formatters.has(currency)) {
    formatters.set(
      currency,
      new Intl.NumberFormat(LOCALE, { style: 'currency', currency, minimumFractionDigits: 0, maximumFractionDigits: 2 })
    );
  }
  return formatters.get(currency).format(cents / 100);
}

const capitalize = (s) => s.charAt(0).toUpperCase() + s.slice(1);

export function monthName(month, short = false) {
  const [y, m] = month.split('-').map(Number);
  const d = new Date(y, m - 1, 1);
  if (short) return capitalize(d.toLocaleDateString(LOCALE, { month: 'short' }).replace('.', ''));
  return capitalize(d.toLocaleDateString(LOCALE, { month: 'long', year: 'numeric' }));
}

export function fmtDate(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return capitalize(new Date(y, m - 1, d).toLocaleDateString(LOCALE, { weekday: 'long', day: 'numeric', month: 'long' }));
}

export const pct = (ratio) => `${Math.round(ratio * 100)}%`;

export function currencySymbol(currency = 'ARS') {
  const part = new Intl.NumberFormat(LOCALE, { style: 'currency', currency }).formatToParts(0).find((p) => p.type === 'currency');
  return part ? part.value : '$';
}

export function compactMoney(cents, currency = 'ARS') {
  return new Intl.NumberFormat(LOCALE, { style: 'currency', currency, notation: 'compact', maximumFractionDigits: 1 }).format(cents / 100);
}

// Convierte lo que escribe el usuario a centavos. Acepta "1500", "1500,50",
// "1500.50", "1.500" (punto de miles) y "1.500,50".
export function toCents(value) {
  let s = String(value).trim().replace(/\s|\$/g, '');
  if (!s) return NaN;
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
  if (!/^\d+(\.\d+)?$/.test(s)) return NaN;
  return Math.round(Number(s) * 100);
}

export const centsToInput = (cents) => (cents ? String(cents / 100) : '');

export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}
