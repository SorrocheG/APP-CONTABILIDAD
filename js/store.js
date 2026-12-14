// Datos de la app guardados en el navegador (localStorage), en este dispositivo.
const KEY = 'mis-finanzas:v1';

export const DEFAULT_CATEGORIES = [
  { id: 'sueldo', name: 'Sueldo', type: 'ingreso', color: '#0f766e', icon: '💼' },
  { id: 'extras', name: 'Trabajos extra', type: 'ingreso', color: '#0891b2', icon: '💻' },
  { id: 'otros-ingresos', name: 'Otros ingresos', type: 'ingreso', color: '#64748b', icon: '💰' },
  { id: 'vivienda', name: 'Vivienda (alquiler, expensas)', type: 'gasto', color: '#7c3aed', icon: '🏠' },
  { id: 'super', name: 'Supermercado', type: 'gasto', color: '#16a34a', icon: '🛒' },
  { id: 'servicios', name: 'Servicios (luz, gas, internet)', type: 'gasto', color: '#0284c7', icon: '💡' },
  { id: 'transporte', name: 'Transporte', type: 'gasto', color: '#ea580c', icon: '🚌' },
  { id: 'salud', name: 'Salud', type: 'gasto', color: '#dc2626', icon: '💊' },
  { id: 'educacion', name: 'Educación', type: 'gasto', color: '#ca8a04', icon: '📚' },
  { id: 'salidas', name: 'Salidas y comida afuera', type: 'gasto', color: '#db2777', icon: '🍽️' },
  { id: 'ropa', name: 'Ropa', type: 'gasto', color: '#9333ea', icon: '👕' },
  { id: 'suscripciones', name: 'Suscripciones', type: 'gasto', color: '#2563eb', icon: '📺' },
  { id: 'tarjeta', name: 'Tarjeta / deudas', type: 'gasto', color: '#b91c1c', icon: '💳' },
  { id: 'regalos', name: 'Regalos', type: 'gasto', color: '#f59e0b', icon: '🎁' },
  { id: 'otros-gastos', name: 'Otros gastos', type: 'gasto', color: '#6b7280', icon: '📦' },
].map((c) => ({ budget: 0, ...c }));

const DEFAULT_ICONS = new Map(DEFAULT_CATEGORIES.map((c) => [c.id, c.icon]));

export const CURRENCIES = ['ARS', 'USD', 'EUR', 'UYU', 'CLP', 'MXN', 'COP', 'PEN'];

export function defaultState() {
  return {
    version: 1,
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
  const categories = raw.categories.map((c) => {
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
  const transactions = raw.transactions.map((t) => {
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
  const s = raw.settings || {};
  return {
    version: 1,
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
