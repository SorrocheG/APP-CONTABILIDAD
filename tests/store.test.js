import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeState, defaultState, DEFAULT_CATEGORIES } from '../js/store.js';

const v1 = {
  version: 1,
  settings: { currency: 'ARS', savingsGoal: 100000 },
  categories: [
    { id: 'sueldo', name: 'Mi sueldo', type: 'ingreso', color: '#0f766e', budget: 0 },
    { id: 'vivienda', name: 'Vivienda (alquiler, expensas)', type: 'gasto', color: '#123456', budget: 50000 },
    { id: 'super', name: 'Supermercado', type: 'gasto', color: '#16a34a', budget: 80000 },
    { id: 'educacion', name: 'Educación', type: 'gasto', color: '#ca8a04', budget: 0 },
    { id: 'transporte', name: 'Transporte', type: 'gasto', color: '#ea580c', budget: 0 },
    { id: 'abc', name: 'Mascotas', type: 'gasto', color: '#111111', budget: 0 },
  ],
  transactions: [
    { id: '1', type: 'gasto', amount: 1000, date: '2026-12-01', categoryId: 'vivienda', note: '' },
    { id: '2', type: 'gasto', amount: 2000, date: '2026-12-02', categoryId: 'transporte', note: 'nafta' },
    { id: '3', type: 'gasto', amount: 3000, date: '2026-12-03', categoryId: 'abc', note: '' },
  ],
};

test('la lista nueva de gastos está en el orden pedido', () => {
  const names = defaultState().categories.filter((c) => c.type === 'gasto').map((c) => c.name);
  assert.deepEqual(names, ['Supermercado', 'Auto', 'Salidas', 'Verdulería', 'Carnicería', 'Pollería', 'Casa',
    'Tarjeta', 'Suscripciones', 'Otros gastos', 'Servicios', 'Farmacia', 'Ropa', 'Regalos', 'Gym', 'Gasti', 'Viqui']);
});

test('migra datos de la versión 1 sin perder movimientos', () => {
  const s = normalizeState(structuredClone(v1));
  assert.equal(s.version, 2);
  assert.deepEqual(s.transactions.map((t) => t.categoryId), ['casa', 'auto', 'abc']);
  const ids = s.categories.map((c) => c.id);
  assert.ok(!ids.includes('vivienda') && !ids.includes('transporte'));
  assert.ok(!ids.includes('educacion'), 'Educación sin movimientos se quita');
  assert.equal(ids.at(-1), 'abc', 'las categorías propias quedan al final');
  const casa = s.categories.find((c) => c.id === 'casa');
  assert.equal(casa.name, 'Casa');
  assert.equal(casa.budget, 50000);
  assert.equal(casa.color, '#123456');
  assert.equal(s.categories.find((c) => c.id === 'sueldo').name, 'Mi sueldo');
  for (const t of s.transactions) assert.ok(ids.includes(t.categoryId));
  assert.equal(s.categories.length, 1 + DEFAULT_CATEGORIES.filter((c) => c.type === 'gasto').length + 1);
});

test('conserva Educación si tiene movimientos, y no migra dos veces', () => {
  const raw = structuredClone(v1);
  raw.transactions.push({ id: '4', type: 'gasto', amount: 500, date: '2026-12-04', categoryId: 'educacion', note: '' });
  const s = normalizeState(raw);
  assert.ok(s.categories.some((c) => c.id === 'educacion'));
  assert.deepEqual(normalizeState(structuredClone(s)), s);
});
