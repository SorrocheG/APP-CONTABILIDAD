// Datos de la app guardados en el navegador (localStorage), en este dispositivo.
const KEY = 'mis-finanzas:v1';

export const DEFAULT_CATEGORIES = [
  { id: 'sueldo', name: 'Sueldo', type: 'ingreso', color: '#0f766e', icon: '💼' },
  { id: 'extras', name: 'Trabajos extra', type: 'ingreso', color: '#0891b2', icon: '💻' },
  { id: 'otros-ingresos', name: 'Otros ingresos', type: 'ingreso', color: '#64748b', icon: '💰' },
  { id: 'super', name: 'Supermercado', type: 'gasto', color: '#16a34a', icon: '🛒' },
  { id: 'auto', name: 'Auto', type: 'gasto', color: '#ea580c', icon: '🚗' },
  { id: 'salidas', name: 'Salidas', type: 'gasto', color: '#db2777', icon: '🍽️' },
  { id: 'verduleria', name: 'Verdulería', type: 'gasto', color: '#65a30d', icon: '🥕' },
  { id: 'carniceria', name: 'Carnicería', type: 'gasto', color: '#be123c', icon: '🥩' },
  { id: 'polleria', name: 'Pollería', type: 'gasto', color: '#d97706', icon: '🍗' },
  { id: 'casa', name: 'Casa', type: 'gasto', color: '#7c3aed', icon: '🏠' },
  { id: 'tarjeta', name: 'Tarjeta', type: 'gasto', color: '#b91c1c', icon: '💳' },
  { id: 'suscripciones', name: 'Suscripciones', type: 'gasto', color: '#2563eb', icon: '📺' },
  { id: 'otros-gastos', name: 'Otros gastos', type: 'gasto', color: '#6b7280', icon: '📦' },
  { id: 'servicios', name: 'Servicios', type: 'gasto', color: '#0284c7', icon: '💡' },
  { id: 'farmacia', name: 'Farmacia', type: 'gasto', color: '#dc2626', icon: '💊' },
  { id: 'ropa', name: 'Ropa', type: 'gasto', color: '#9333ea', icon: '👕' },
  { id: 'regalos', name: 'Regalos', type: 'gasto', color: '#f59e0b', icon: '🎁' },
  { id: 'gym', name: 'Gym', type: 'gasto', color: '#0d9488', icon: '🏋️' },
  { id: 'gasti', name: 'Gasti', type: 'gasto', color: '#4f46e5', icon: '😎' },
  { id: 'viqui', name: 'Viqui', type: 'gasto', color: '#c026d3', icon: '🌻' },
].map((c) => ({ budget: 0, ...c }));

const DEFAULT_ICONS = new Map(DEFAULT_CATEGORIES.map((c) => [c.id, c.icon]));

const VERSION = 2;

// Categorías de gasto de la versión 1 que en la 2 pasan a ser otra.
const RENAMED_V1 = { vivienda: 'casa', transporte: 'auto', salud: 'farmacia' };

// Lleva datos de la versión 1 a la lista de gastos de la versión 2.
// Los ingresos quedan como estaban; los gastos toman la lista nueva conservando
// tope y color si ya existían; los movimientos de categorías renombradas se reasignan.
// Las categorías creadas por el usuario quedan al final, y también "Educación" si tiene movimientos.
export function migrateV1(categories, transactions) {
  const remap = (id) => RENAMED_V1[id] || id;
  const txs = transactions.map((t) => ({ ...t, categoryId: remap(t.categoryId) }));
  const used = new Set(txs.map((t) => t.categoryId));
  const prev = new Map(categories.map((c) => [remap(c.id), c]));
  const defaultIds = new Set(DEFAULT_CATEGORIES.map((d) => d.id));

  const income = categories.filter((c) => c.type === 'ingreso');
  const expense = DEFAULT_CATEGORIES.filter((d) => d.type === 'gasto').map((d) => {
    const p = prev.get(d.id);
    return p ? { ...d, color: p.color, budget: p.budget } : { ...d };
  });
  const extra = categories.filter((c) => c.type === 'gasto' && !defaultIds.has(remap(c.id)) &&
    (c.id !== 'educacion' || used.has('educacion')));
  return { categories: [...income, ...expense, ...extra], transactions: txs };
}

export const CURRENCIES = ['ARS', 'USD', 'EUR', 'UYU', 'CLP', 'MXN', 'COP', 'PEN'];

export function defaultState() {
  return {
    version: VERSION,
    settings: { currency: 'ARS', savingsGoal: 0 },
    categories: DEFAULT_CATEGORIES.map((c) => ({ ...c })),
    transactions: [],
  };
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

// Valida datos que vienen de afuera (respaldo importado o localStorage).
export function normalizeState(raw) {
  if (!raw || typeof raw !== 'object') throw new Error('El archivo no tiene datos válidos.');
  if (!Array.isArray(raw.categories) || !Array.isArray(raw.transactions)) {
    throw new Error('El archivo no parece un respaldo de Mis Finanzas.');
  }
  let categories = raw.categories.map((c) => {
    if (!c || !c.id || !c.name || !['gasto', 'ingreso'].includes(c.type)) throw new Error('Hay una categoría inválida.');
    return {
      id: String(c.id),
      name: String(c.name),
      type: c.type,
      color: /^#[0-9a-f]{6}$/i.test(c.color) ? c.color : '#6b7280',
      icon: typeof c.icon === 'string' && c.icon.length <= 8 ? c.icon : DEFAULT_ICONS.get(String(c.id)) || '',
      budget: Number.isInteger(c.budget) && c.budget > 0 ? c.budget : 0,
    };
  });
  let transactions = raw.transactions.map((t) => {
    if (!t || !t.id || !['gasto', 'ingreso'].includes(t.type) || !DATE_RE.test(t.date)) {
      throw new Error('Hay un movimiento inválido.');
    }
    if (!Number.isInteger(t.amount) || t.amount <= 0) throw new Error('Hay un movimiento con monto inválido.');
    return {
      id: String(t.id),
      type: t.type,
      amount: t.amount,
      date: t.date,
      categoryId: String(t.categoryId ?? ''),
      note: String(t.note ?? ''),
    };
  });
  if (!(raw.version >= VERSION)) ({ categories, transactions } = migrateV1(categories, transactions));
  const s = raw.settings || {};
  return {
    version: VERSION,
    settings: {
      currency: CURRENCIES.includes(s.currency) ? s.currency : 'ARS',
      savingsGoal: Number.isInteger(s.savingsGoal) && s.savingsGoal > 0 ? s.savingsGoal : 0,
    },
    categories,
    transactions,
  };
}

let state = null;
const listeners = new Set();

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? normalizeState(JSON.parse(raw)) : defaultState();
  } catch (err) {
    console.error('No se pudieron leer los datos guardados', err);
    return defaultState();
  }
}

function commit() {
  localStorage.setItem(KEY, JSON.stringify(state));
  listeners.forEach((fn) => fn(state));
}

export function get() {
  if (!state) state = load();
  return state;
}

export const subscribe = (fn) => listeners.add(fn);

const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

export function saveTransaction(tx) {
  const s = get();
  if (tx.id) {
    s.transactions = s.transactions.map((t) => (t.id === tx.id ? { ...t, ...tx } : t));
  } else {
    s.transactions.push({ ...tx, id: uid() });
  }
  commit();
}

export function deleteTransaction(id) {
  const s = get();
  s.transactions = s.transactions.filter((t) => t.id !== id);
  commit();
}

export function addCategory({ name, type }) {
  const s = get();
  const used = new Set(s.categories.map((c) => c.color));
  const palette = ['#0f766e', '#7c3aed', '#ea580c', '#0284c7', '#db2777', '#16a34a', '#ca8a04', '#2563eb', '#dc2626', '#9333ea'];
  const color = palette.find((c) => !used.has(c)) || palette[s.categories.length % palette.length];
  s.categories.push({ id: uid(), name, type, color, icon: '', budget: 0 });
  commit();
}

export function updateCategory(id, changes) {
  const s = get();
  s.categories = s.categories.map((c) => (c.id === id ? { ...c, ...changes } : c));
  commit();
}

export function deleteCategory(id) {
  const s = get();
  const used = s.transactions.filter((t) => t.categoryId === id).length;
  if (used) return used;
  s.categories = s.categories.filter((c) => c.id !== id);
  commit();
  return 0;
}

export function updateSettings(changes) {
  const s = get();
  s.settings = { ...s.settings, ...changes };
  commit();
}

export function replaceAll(newState) {
  state = normalizeState(newState);
  commit();
}

export function resetAll() {
  state = defaultState();
  commit();
}
