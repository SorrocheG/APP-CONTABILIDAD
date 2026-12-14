import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  shiftMonth, filterByMonth, summarize, expensesByCategory, monthlySeries, categoryChanges, budgetStatus,
} from '../js/calc.js';
import { toCents } from '../js/format.js';
import { normalizeState, defaultState } from '../js/store.js';

const cats = [
  { id: 'sueldo', name: 'Sueldo', type: 'ingreso', color: '#000000', budget: 0 },
  { id: 'super', name: 'Supermercado', type: 'gasto', color: '#111111', budget: 100000 },
  { id: 'salidas', name: 'Salidas', type: 'gasto', color: '#222222', budget: 0 },
  { id: 'ropa', name: 'Ropa', type: 'gasto', color: '#333333', budget: 50000 },
];
const tx = (id, type, amount, date, categoryId) => ({ id, type, amount, date, categoryId, note: '' });
const txs = [
  tx('1', 'ingreso', 1000000, '2026-12-01', 'sueldo'),
  tx('2', 'gasto', 60000, '2026-12-03', 'super'),
  tx('3', 'gasto', 60000, '2026-12-10', 'super'),
  tx('4', 'gasto', 30000, '2026-12-12', 'salidas'),
  tx('5', 'gasto', 20000, '2026-11-15', 'super'),
  tx('6', 'gasto', 40000, '2026-11-20', 'salidas'),
];

test('shiftMonth cruza años en ambos sentidos', () => {
  assert.equal(shiftMonth('2026-12', 1), '2027-01');
  assert.equal(shiftMonth('2026-01', -1), '2025-12');
  assert.equal(shiftMonth('2026-05', -17), '2024-12');
});

test('summarize calcula ingresos, gastos, ahorro y tasa', () => {
  const s = summarize(filterByMonth(txs, '2026-12'));
  assert.deepEqual(s, { income: 1000000, expense: 150000, savings: 850000, savingsRate: 0.85 });
  assert.equal(summarize([]).savingsRate, null);
});

test('expensesByCategory ordena por total e incluye categorías con presupuesto sin gastos', () => {
  const rows = expensesByCategory(filterByMonth(txs, '2026-12'), cats);
  assert.deepEqual(rows.map((r) => [r.category.id, r.total, r.count]), [
    ['super', 120000, 2],
    ['salidas', 30000, 1],
    ['ropa', 0, 0],
  ]);
  assert.equal(rows[0].share, 0.8);
});

test('expensesByCategory agrupa movimientos de categorías borradas como "Sin categoría"', () => {
  const rows = expensesByCategory([tx('x', 'gasto', 500, '2026-12-01', 'borrada')], []);
  assert.equal(rows[0].category.name, 'Sin categoría');
});

test('monthlySeries devuelve n meses terminando en el pedido', () => {
  const series = monthlySeries(txs, '2026-12', 3);
  assert.deepEqual(series.map((m) => [m.month, m.expense]), [['2026-10', 0], ['2026-11', 60000], ['2026-12', 150000]]);
});

test('categoryChanges compara contra el mes anterior', () => {
  const ch = categoryChanges(filterByMonth(txs, '2026-12'), filterByMonth(txs, '2026-11'), cats);
  assert.deepEqual(ch.map((c) => [c.category.id, c.diff]), [['super', 100000], ['salidas', -10000]]);
});

test('budgetStatus', () => {
  assert.equal(budgetStatus(100, 0), null);
  assert.equal(budgetStatus(50, 100), 'ok');
  assert.equal(budgetStatus(80, 100), 'warn');
  assert.equal(budgetStatus(101, 100), 'over');
});

test('toCents entiende los formatos habituales', () => {
  assert.equal(toCents('1500'), 150000);
  assert.equal(toCents('1500,5'), 150050);
  assert.equal(toCents('1500.50'), 150050);
  assert.equal(toCents('1.500'), 150000);
  assert.equal(toCents('1.500.000'), 150000000);
  assert.equal(toCents('1.500,25'), 150025);
  assert.equal(toCents('$ 2.000'), 200000);
  assert.ok(Number.isNaN(toCents('')));
  assert.ok(Number.isNaN(toCents('abc')));
  assert.ok(Number.isNaN(toCents('-5')));
});

test('normalizeState acepta un respaldo válido y rechaza uno roto', () => {
  const ok = normalizeState({ ...defaultState(), transactions: [txs[0]] });
  assert.equal(ok.transactions.length, 1);
  assert.throws(() => normalizeState({ foo: 1 }), /respaldo/);
  assert.throws(() => normalizeState({ categories: [], transactions: [{ ...txs[0], amount: -1 }] }), /monto/);
  assert.throws(() => normalizeState({ categories: [], transactions: [{ ...txs[0], date: '14/12/2026' }] }), /inválido/);
});
