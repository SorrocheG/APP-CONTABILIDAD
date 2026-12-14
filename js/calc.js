// Cálculos puros sobre los movimientos (sin acceso al DOM ni al almacenamiento).
// Los montos se guardan en centavos (enteros) para evitar errores de redondeo.

export function todayISO(d = new Date()) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export const currentMonth = (d = new Date()) => todayISO(d).slice(0, 7);

export function shiftMonth(month, delta) {
  const [y, m] = month.split('-').map(Number);
  const index = y * 12 + (m - 1) + delta;
  const ny = Math.floor(index / 12);
  const nm = (index % 12) + 1;
  return `${ny}-${String(nm).padStart(2, '0')}`;
}

export const filterByMonth = (txs, month) => txs.filter((t) => t.date.slice(0, 7) === month);

export function summarize(txs) {
  let income = 0;
  let expense = 0;
  for (const t of txs) {
    if (t.type === 'ingreso') income += t.amount;
    else expense += t.amount;
  }
  const savings = income - expense;
  return { income, expense, savings, savingsRate: income > 0 ? savings / income : null };
}

const UNKNOWN = (id) => ({ id, name: 'Sin categoría', type: 'gasto', color: '#9ca3af', budget: 0 });

// Gastos agrupados por categoría, de mayor a menor. Incluye categorías con
// presupuesto aunque todavía no tengan gastos, para poder seguirlas.
export function expensesByCategory(txs, categories) {
  const totals = new Map();
  for (const t of txs) {
    if (t.type !== 'gasto') continue;
    const row = totals.get(t.categoryId) || { total: 0, count: 0 };
    row.total += t.amount;
    row.count += 1;
    totals.set(t.categoryId, row);
  }
  const grand = [...totals.values()].reduce((a, r) => a + r.total, 0);
  const byId = new Map(categories.map((c) => [c.id, c]));
  const rows = [...totals.entries()].map(([id, r]) => ({
    category: byId.get(id) || UNKNOWN(id),
    total: r.total,
    count: r.count,
    share: grand ? r.total / grand : 0,
  }));
  for (const c of categories) {
    if (c.type === 'gasto' && c.budget > 0 && !totals.has(c.id)) {
      rows.push({ category: c, total: 0, count: 0, share: 0 });
    }
  }
  return rows.sort((a, b) => b.total - a.total);
}

export function monthlySeries(txs, endMonth, n = 6) {
  const out = [];
  for (let i = n - 1; i >= 0; i--) {
    const month = shiftMonth(endMonth, -i);
    out.push({ month, ...summarize(filterByMonth(txs, month)) });
  }
  return out;
}

// Diferencia de gasto por categoría contra otro período (por ej. el mes anterior).
export function categoryChanges(currentTxs, previousTxs, categories) {
  const sumBy = (txs) => {
    const m = new Map();
    for (const t of txs) if (t.type === 'gasto') m.set(t.categoryId, (m.get(t.categoryId) || 0) + t.amount);
    return m;
  };
  const cur = sumBy(currentTxs);
  const prev = sumBy(previousTxs);
  const byId = new Map(categories.map((c) => [c.id, c]));
  const ids = new Set([...cur.keys(), ...prev.keys()]);
  return [...ids]
    .map((id) => {
      const current = cur.get(id) || 0;
      const previous = prev.get(id) || 0;
      return { category: byId.get(id) || UNKNOWN(id), current, previous, diff: current - previous };
    })
    .sort((a, b) => b.diff - a.diff);
}

export function budgetStatus(spent, budget) {
  if (!budget) return null;
  const r = spent / budget;
  if (r > 1) return 'over';
  if (r >= 0.8) return 'warn';
  return 'ok';
}
