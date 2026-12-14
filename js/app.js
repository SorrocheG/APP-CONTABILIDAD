import * as store from './store.js';
import { CURRENCIES } from './store.js';
import {
  todayISO, currentMonth, shiftMonth, filterByMonth, summarize,
  expensesByCategory, monthlySeries, categoryChanges, budgetStatus,
} from './calc.js';
import { money, compactMoney, monthName, fmtDate, pct, toCents, centsToInput, esc } from './format.js';

const $ = (sel, root = document) => root.querySelector(sel);
const view = $('#view');

const ui = {
  view: 'resumen',
  month: currentMonth(),
  filters: { type: '', categoryId: '', q: '' },
  editingId: null,
};

const settings = () => store.get().settings;
const fmt = (cents) => money(cents, settings().currency);
const catById = (id) =>
  store.get().categories.find((c) => c.id === id) || { id, name: 'Sin categoría', color: '#9ca3af', type: 'gasto' };

// ---------- Navegación ----------

function render() {
  $('#monthLabel').textContent = monthName(ui.month);
  $('.month-nav').style.display = ['resumen', 'movimientos'].includes(ui.view) ? '' : 'none';
  document.querySelectorAll('.tabs button').forEach((b) => {
    if (b.dataset.view === ui.view) b.setAttribute('aria-current', 'page');
    else b.removeAttribute('aria-current');
  });
  view.onclick = view.onkeydown = view.onchange = null;
  ({ resumen: renderResumen, movimientos: renderMovimientos, categorias: renderCategorias, ajustes: renderAjustes })[ui.view]();
}

function go(viewName) {
  ui.view = viewName;
  render();
  window.scrollTo({ top: 0 });
}

document.querySelector('.tabs').addEventListener('click', (e) => {
  const b = e.target.closest('button[data-view]');
  if (b) go(b.dataset.view);
});
$('#prevMonth').addEventListener('click', () => { ui.month = shiftMonth(ui.month, -1); render(); });
$('#nextMonth').addEventListener('click', () => { ui.month = shiftMonth(ui.month, 1); render(); });
$('#addBtn').addEventListener('click', () => openDialog());

let toastTimer;
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 2800);
}

// ---------- Resumen ----------

function renderResumen() {
  const s = store.get();
  const txs = filterByMonth(s.transactions, ui.month);
  const series = monthlySeries(s.transactions, ui.month, 6);
  const evoCard = s.transactions.length
    ? `<section class="card"><h2>Evolución (últimos 6 meses)</h2>${evo(series)}</section>`
    : '';

  if (!txs.length) {
    view.innerHTML = `
      <section class="card empty">
        <p>No hay movimientos cargados en ${esc(monthName(ui.month))}.</p>
        <button type="button" class="btn primary" data-add>Cargar un ingreso o gasto</button>
      </section>
      ${evoCard}`;
    bindResumen();
    return;
  }

  const sum = summarize(txs);
  const rows = expensesByCategory(txs, s.categories);
  const prevTxs = filterByMonth(s.transactions, shiftMonth(ui.month, -1));

  view.innerHTML = `
    <section class="kpis">
      <div class="kpi income"><div class="label">Ingresos</div><div class="value">${fmt(sum.income)}</div></div>
      <div class="kpi expense"><div class="label">Gastos</div><div class="value">${fmt(sum.expense)}</div>
        <div class="hint">${sum.income ? `${pct(sum.expense / sum.income)} de tus ingresos` : ''}</div></div>
      <div class="kpi savings"><div class="label">Ahorro</div>
        <div class="value ${sum.savings < 0 ? 'negative' : ''}">${fmt(sum.savings)}</div>
        <div class="hint">${sum.savingsRate != null ? `${pct(sum.savingsRate)} de tus ingresos` : ''}</div></div>
    </section>
    ${goalCard(sum, s.settings.savingsGoal)}
    <div class="grid-2">
      <section class="card">
        <h2>¿En qué gastaste?</h2>
        ${rows.length ? donut(rows, sum.expense) + catList(rows) : '<p class="sub">No hay gastos cargados este mes.</p>'}
      </section>
      <div style="display:grid;gap:16px;align-content:start">
        ${evoCard}
        <section class="card"><h2>Para afinar</h2>${tips(sum, rows, txs, prevTxs, s)}</section>
      </div>
    </div>`;
  bindResumen();
}

function bindResumen() {
  view.onclick = (e) => {
    const cat = e.target.closest('[data-cat]');
    if (cat) {
      ui.filters = { type: 'gasto', categoryId: cat.dataset.cat, q: '' };
      go('movimientos');
      return;
    }
    const col = e.target.closest('[data-month]');
    if (col) { ui.month = col.dataset.month; render(); return; }
    if (e.target.closest('[data-goto]')) go(e.target.closest('[data-goto]').dataset.goto);
    if (e.target.closest('[data-add]')) openDialog();
  };
  view.onkeydown = (e) => {
    if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('[data-cat]')) {
      e.preventDefault();
      e.target.click();
    }
  };
}

function goalCard(sum, goal) {
  if (!goal) {
    return `<section class="card"><h2>Meta de ahorro</h2>
      <p class="sub">Definí cuánto querés ahorrar por mes y acá vas a ver cuánto te falta.
      <button type="button" class="link-btn" data-goto="ajustes">Definir meta</button></p></section>`;
  }
  const saved = Math.max(0, sum.savings);
  const reached = sum.savings >= goal;
  const text = reached
    ? `¡Cumpliste tu meta de ${fmt(goal)}! Ahorraste ${fmt(sum.savings - goal)} de más.`
    : `Llevás ${fmt(saved)} de ${fmt(goal)}. Te faltan <strong>${fmt(goal - sum.savings)}</strong>.`;
  return `<section class="card"><h2>Meta de ahorro</h2>
    <div class="bar ${reached ? '' : 'warn'}"><span style="width:${Math.min(100, (saved / goal) * 100)}%"></span></div>
    <p class="goal-text">${text}</p></section>`;
}

function donut(rows, total) {
  let offset = 0;
  const segs = rows
    .filter((r) => r.total > 0)
    .map((r) => {
      const len = r.share * 100;
      const seg = `<circle r="15.915" cx="21" cy="21" fill="none" stroke="${esc(r.category.color)}" stroke-width="6"
        stroke-dasharray="${len} ${100 - len}" stroke-dashoffset="${25 - offset}">
        <title>${esc(r.category.name)}: ${esc(fmt(r.total))} (${pct(r.share)})</title></circle>`;
      offset += len;
      return seg;
    })
    .join('');
  return `<div class="donut-wrap"><svg class="donut" viewBox="0 0 42 42" role="img" aria-label="Gráfico de gastos por categoría">
    <circle r="15.915" cx="21" cy="21" fill="none" stroke="#e3e8e6" stroke-width="6"></circle>${segs}
    <text x="21" y="19.6" text-anchor="middle" class="center-label">Gastos</text>
    <text x="21" y="24.6" text-anchor="middle" class="center-value">${esc(compactMoney(total, settings().currency))}</text>
  </svg></div>`;
}

function catList(rows) {
  return `<ul class="cat-list">${rows
    .map((r) => {
      const budget = r.category.budget || 0;
      const st = budgetStatus(r.total, budget);
      const budgetHtml = budget
        ? `<span class="bar ${st}"><span style="width:${Math.min(100, (r.total / budget) * 100)}%"></span></span>
           <span class="${st === 'over' ? 'over-text' : ''}">${
             st === 'over'
               ? `Te pasaste ${fmt(r.total - budget)} del presupuesto de ${fmt(budget)}`
               : `Quedan ${fmt(budget - r.total)} de ${fmt(budget)} de presupuesto`
           }</span>`
        : '';
      return `<li class="cat-row" data-cat="${esc(r.category.id)}" tabindex="0" role="button"
          aria-label="Ver movimientos de ${esc(r.category.name)}">
        <span class="dot" style="background:${esc(r.category.color)}"></span>
        <span class="name">${esc(r.category.name)}</span>
        <span class="amount">${fmt(r.total)}</span>
        <span class="meta"><span>${pct(r.share)} del gasto · ${r.count} ${r.count === 1 ? 'movimiento' : 'movimientos'}</span>${budgetHtml}</span>
      </li>`;
    })
    .join('')}</ul>`;
}

function evo(series) {
  const max = Math.max(1, ...series.flatMap((m) => [m.income, m.expense]));
  const cur = settings().currency;
  const cols = series
    .map((m) => {
      const empty = !m.income && !m.expense;
      return `<button type="button" class="evo-col ${m.month === ui.month ? 'current' : ''}" data-month="${m.month}"
          title="${esc(monthName(m.month))}: ingresos ${esc(fmt(m.income))}, gastos ${esc(fmt(m.expense))}, ahorro ${esc(fmt(m.savings))}">
        <span class="evo-bars"><span class="i" style="height:${(m.income / max) * 100}%"></span><span class="e" style="height:${(m.expense / max) * 100}%"></span></span>
        <span class="m">${esc(monthName(m.month, true))}</span>
        <span class="s ${m.savings < 0 ? 'expense' : 'income'}">${empty ? '–' : esc(compactMoney(m.savings, cur))}</span>
      </button>`;
    })
    .join('');
  return `<div class="evo">${cols}</div>
    <div class="legend"><span><i style="background:var(--income)"></i>Ingresos</span>
    <span><i style="background:var(--expense)"></i>Gastos</span><span>Número: ahorro del mes</span></div>`;
}

function tips(sum, rows, txs, prevTxs, s) {
  const out = [];
  const spent = rows.filter((r) => r.total > 0);
  if (!sum.income) out.push('Cargá tus ingresos del mes para saber cuánto estás ahorrando.');
  if (spent.length) {
    const top = spent[0];
    out.push(`Tu mayor gasto es <strong>${esc(top.category.name)}</strong>: ${pct(top.share)} del total (${fmt(top.total)}).`);
  }
  for (const r of rows) {
    if (budgetStatus(r.total, r.category.budget) === 'over') {
      out.push(`Te pasaste del presupuesto en <strong>${esc(r.category.name)}</strong> por ${fmt(r.total - r.category.budget)}.`);
    }
  }
  if (prevTxs.length) {
    const prevName = monthName(shiftMonth(ui.month, -1)).split(' ')[0].toLowerCase();
    categoryChanges(txs, prevTxs, s.categories)
      .filter((c) => c.diff > 0 && c.previous > 0)
      .slice(0, 2)
      .forEach((c) => out.push(`<strong>${esc(c.category.name)}</strong> subió ${fmt(c.diff)} respecto a ${prevName}.`));
  }
  const goal = s.settings.savingsGoal;
  if (goal && sum.savings < goal && spent.length) {
    const missing = goal - sum.savings;
    const top = spent[0];
    if (missing <= top.total) {
      out.push(`Para llegar a tu meta te faltan ${fmt(missing)}: equivale a recortar un ${pct(missing / top.total)} de ${esc(top.category.name)}.`);
    }
  }
  if (!s.categories.some((c) => c.budget > 0)) {
    out.push('Poné un presupuesto mensual a tus categorías principales en <button type="button" class="link-btn" data-goto="categorias">Categorías</button>.');
  }
  return out.length ? `<ul class="tips">${out.map((t) => `<li>${t}</li>`).join('')}</ul>` : '<p class="sub">Todo en orden por ahora.</p>';
}

// ---------- Movimientos ----------

function categoryOptions(selected, type) {
  const cats = store.get().categories;
  const group = (t, label) => {
    const opts = cats
      .filter((c) => c.type === t)
      .map((c) => `<option value="${esc(c.id)}" ${c.id === selected ? 'selected' : ''}>${esc(c.name)}</option>`)
      .join('');
    return type ? opts : `<optgroup label="${label}">${opts}</optgroup>`;
  };
  return type ? group(type) : group('gasto', 'Gastos') + group('ingreso', 'Ingresos');
}

function renderMovimientos() {
  const f = ui.filters;
  view.innerHTML = `
    <section class="card">
      <div class="filters">
        <select id="fType" aria-label="Tipo de movimiento">
          <option value="">Ingresos y gastos</option>
          <option value="gasto" ${f.type === 'gasto' ? 'selected' : ''}>Solo gastos</option>
          <option value="ingreso" ${f.type === 'ingreso' ? 'selected' : ''}>Solo ingresos</option>
        </select>
        <select id="fCat" aria-label="Categoría">
          <option value="">Todas las categorías</option>${categoryOptions(f.categoryId)}
        </select>
        <input id="fQ" type="search" placeholder="Buscar por descripción…" aria-label="Buscar" value="${esc(f.q)}">
      </div>
    </section>
    <section class="card" id="txList"></section>`;
  view.onclick = null;
  view.onkeydown = null;
  $('#fType').onchange = (e) => { f.type = e.target.value; renderTxList(); };
  $('#fCat').onchange = (e) => { f.categoryId = e.target.value; renderTxList(); };
  $('#fQ').oninput = (e) => { f.q = e.target.value; renderTxList(); };
  renderTxList();
}

function renderTxList() {
  const f = ui.filters;
  const q = f.q.trim().toLowerCase();
  const txs = filterByMonth(store.get().transactions, ui.month)
    .filter((t) => !f.type || t.type === f.type)
    .filter((t) => !f.categoryId || t.categoryId === f.categoryId)
    .filter((t) => !q || t.note.toLowerCase().includes(q) || catById(t.categoryId).name.toLowerCase().includes(q))
    .sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));

  const list = $('#txList');
  if (!txs.length) {
    list.innerHTML = `<div class="empty"><p>No hay movimientos ${f.type || f.categoryId || q ? 'que coincidan con el filtro' : 'en este mes'}.</p>
      <button type="button" class="btn primary" id="emptyAdd">Agregar movimiento</button></div>`;
    $('#emptyAdd').onclick = () => openDialog();
    return;
  }

  const byDay = new Map();
  for (const t of txs) {
    if (!byDay.has(t.date)) byDay.set(t.date, []);
    byDay.get(t.date).push(t);
  }
  const sum = summarize(txs);
  list.innerHTML =
    [...byDay.entries()]
      .map(([day, items]) => `<div class="tx-day"><h3>${esc(fmtDate(day))}</h3>${items
        .map((t) => {
          const c = catById(t.categoryId);
          const sign = t.type === 'ingreso' ? '+' : '−';
          return `<button type="button" class="tx" data-id="${esc(t.id)}">
            <span class="dot" style="background:${esc(c.color)}"></span>
            <span class="cat">${esc(c.name)}</span>
            <span class="amt ${t.type === 'ingreso' ? 'income' : 'expense'}">${sign} ${fmt(t.amount)}</span>
            ${t.note ? `<span class="note">${esc(t.note)}</span>` : ''}
          </button>`;
        })
        .join('')}</div>`)
      .join('') +
    `<div class="totals-line"><span>${txs.length} ${txs.length === 1 ? 'movimiento' : 'movimientos'}</span>
      <span><span class="income">Ingresos ${fmt(sum.income)}</span> · <span class="expense">Gastos ${fmt(sum.expense)}</span></span></div>`;
  list.onclick = (e) => {
    const b = e.target.closest('.tx');
    if (b) openDialog(store.get().transactions.find((t) => t.id === b.dataset.id));
  };
}

// ---------- Categorías ----------

function renderCategorias() {
  const cats = store.get().categories;
  const section = (type, title, help) => `
    <section class="card">
      <h2>${title}</h2>
      <p class="sub" style="margin:-6px 0 12px">${help}</p>
      ${type === 'gasto' ? '<div class="cat-head"><span></span><span>Nombre</span><span>Tope mensual</span><span></span></div>' : ''}
      ${cats
        .filter((c) => c.type === type)
        .map((c) => `<div class="cat-edit ${type === 'ingreso' ? 'no-budget' : ''}" data-id="${esc(c.id)}">
          <input type="color" data-field="color" value="${esc(c.color)}" aria-label="Color de ${esc(c.name)}">
          <input type="text" data-field="name" value="${esc(c.name)}" maxlength="40" aria-label="Nombre de la categoría">
          ${type === 'gasto' ? `<input type="text" inputmode="decimal" data-field="budget" value="${centsToInput(c.budget)}" placeholder="Sin tope" aria-label="Tope mensual de ${esc(c.name)}">` : ''}
          <button type="button" class="icon-btn" data-del title="Eliminar" aria-label="Eliminar ${esc(c.name)}">✕</button>
        </div>`)
        .join('')}
      <form class="inline-form" data-type="${type}">
        <input name="name" placeholder="Nueva categoría de ${type === 'gasto' ? 'gasto' : 'ingreso'}" maxlength="40" required>
        <button type="submit" class="btn primary">Agregar</button>
      </form>
    </section>`;

  view.innerHTML =
    section('gasto', 'Categorías de gastos', 'Poné un tope mensual a cada categoría y el resumen te avisa cuando te acercás o te pasás.') +
    section('ingreso', 'Categorías de ingresos', 'Por ejemplo: sueldo, aguinaldo, trabajos extra, alquileres que cobrás.');

  view.onclick = (e) => {
    const del = e.target.closest('[data-del]');
    if (!del) return;
    const id = del.closest('[data-id]').dataset.id;
    const cat = catById(id);
    if (store.get().categories.filter((c) => c.type === cat.type).length <= 1) {
      toast('Tiene que quedar al menos una categoría de este tipo.');
      return;
    }
    if (!confirm(`¿Eliminar la categoría «${cat.name}»?`)) return;
    const used = store.deleteCategory(id);
    if (used) toast(`No se puede eliminar: tiene ${used} ${used === 1 ? 'movimiento' : 'movimientos'}. Cambiales la categoría primero.`);
    else { toast('Categoría eliminada'); renderCategorias(); }
  };
  view.onkeydown = null;

  view.onchange = (e) => {
    const input = e.target;
    const row = input.closest('[data-id]');
    if (!row) return;
    const id = row.dataset.id;
    const field = input.dataset.field;
    if (field === 'color') store.updateCategory(id, { color: input.value });
    if (field === 'name') {
      const name = input.value.trim();
      if (!name) { input.value = catById(id).name; return; }
      store.updateCategory(id, { name });
    }
    if (field === 'budget') {
      if (!input.value.trim()) { store.updateCategory(id, { budget: 0 }); return; }
      const cents = toCents(input.value);
      if (!(cents >= 0)) { toast('Escribí un monto válido, por ejemplo 150000'); input.value = centsToInput(catById(id).budget); return; }
      store.updateCategory(id, { budget: cents });
      input.value = centsToInput(cents);
      toast('Tope guardado');
    }
  };

  view.querySelectorAll('.inline-form').forEach((form) => {
    form.onsubmit = (e) => {
      e.preventDefault();
      const name = form.elements.name.value.trim();
      if (!name) return;
      store.addCategory({ name, type: form.dataset.type });
      toast('Categoría agregada');
      renderCategorias();
    };
  });
}

// ---------- Ajustes ----------

function renderAjustes() {
  const s = settings();
  view.innerHTML = `
    <section class="card">
      <h2>Meta de ahorro y moneda</h2>
      <div class="setting">
        <label for="goal">¿Cuánto querés ahorrar por mes?</label>
        <input id="goal" type="text" inputmode="decimal" value="${centsToInput(s.savingsGoal)}" placeholder="Por ejemplo 100000">
        <span class="sub">Se compara con lo que te queda cada mes: ingresos menos gastos.</span>
      </div>
      <div class="setting">
        <label for="currency">Moneda</label>
        <select id="currency">${CURRENCIES.map((c) => `<option ${c === s.currency ? 'selected' : ''}>${c}</option>`).join('')}</select>
      </div>
    </section>
    <section class="card">
      <h2>Respaldo de tus datos</h2>
      <p class="sub">Tus datos se guardan solo en este navegador, en este dispositivo. Descargá un respaldo cada tanto:
        con ese archivo los recuperás si borrás el navegador o los pasás a otro dispositivo.</p>
      <div class="btn-row">
        <button type="button" class="btn primary" id="exportJson">Descargar respaldo</button>
        <label class="btn">Restaurar respaldo<input type="file" id="importJson" accept=".json,application/json" hidden></label>
        <button type="button" class="btn" id="exportCsv">Exportar a Excel (CSV)</button>
      </div>
    </section>
    <section class="card">
      <h2>Borrar todo</h2>
      <p class="sub">Elimina todos los movimientos y vuelve a las categorías iniciales. Descargá un respaldo antes.</p>
      <button type="button" class="btn danger" id="resetAll">Borrar todos los datos</button>
    </section>`;
  view.onclick = null;
  view.onkeydown = null;
  view.onchange = null;

  $('#goal').onchange = (e) => {
    const v = e.target.value.trim();
    const cents = v ? toCents(v) : 0;
    if (!(cents >= 0)) { toast('Escribí un monto válido, por ejemplo 100000'); e.target.value = centsToInput(settings().savingsGoal); return; }
    store.updateSettings({ savingsGoal: cents });
    e.target.value = centsToInput(cents);
    toast(cents ? `Meta guardada: ${fmt(cents)} por mes` : 'Meta eliminada');
  };
  $('#currency').onchange = (e) => { store.updateSettings({ currency: e.target.value }); toast('Moneda actualizada'); };
  $('#exportJson').onclick = () =>
    download(`mis-finanzas-respaldo-${todayISO()}.json`, JSON.stringify(store.get(), null, 2), 'application/json');
  $('#exportCsv').onclick = () => download(`mis-finanzas-movimientos-${todayISO()}.csv`, toCsv(), 'text/csv;charset=utf-8');
  $('#importJson').onchange = async (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      if (!confirm('Esto reemplaza todos los datos actuales por los del respaldo. ¿Continuar?')) return;
      store.replaceAll(data);
      toast('Respaldo restaurado');
      renderAjustes();
    } catch (err) {
      toast(err instanceof SyntaxError ? 'El archivo no es un respaldo válido.' : err.message);
    }
  };
  $('#resetAll').onclick = () => {
    if (!confirm('¿Borrar todos los movimientos y categorías? No se puede deshacer.')) return;
    store.resetAll();
    toast('Datos borrados');
    renderAjustes();
  };
}

function download(filename, text, mime) {
  const url = URL.createObjectURL(new Blob([text], { type: mime }));
  const a = Object.assign(document.createElement('a'), { href: url, download: filename });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function toCsv() {
  const cell = (v) => {
    let s = String(v);
    if (/^[=+\-@]/.test(s)) s = `'${s}`;
    return `"${s.replace(/"/g, '""')}"`;
  };
  const rows = [...store.get().transactions]
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((t) => [t.date, t.type === 'ingreso' ? 'Ingreso' : 'Gasto', catById(t.categoryId).name, t.note, (t.amount / 100).toFixed(2).replace('.', ',')]
      .map(cell).join(';'));
  return '﻿' + ['Fecha;Tipo;Categoría;Descripción;Monto', ...rows].join('\r\n');
}

// ---------- Diálogo de movimiento ----------

const dlg = $('#txDialog');
const form = $('#txForm');
const fields = form.elements;

function fillCategories(type, selected) {
  fields.categoryId.innerHTML = categoryOptions(selected, type);
}

function openDialog(tx) {
  ui.editingId = tx?.id || null;
  $('#txTitle').textContent = tx ? 'Editar movimiento' : 'Nuevo movimiento';
  const type = tx?.type || 'gasto';
  fields.type.value = type;
  fillCategories(type, tx?.categoryId);
  fields.amount.value = tx ? centsToInput(tx.amount) : '';
  fields.date.value = tx?.date || (ui.month === currentMonth() ? todayISO() : `${ui.month}-01`);
  fields.note.value = tx?.note || '';
  $('#txDelete').hidden = !tx;
  $('#txError').textContent = '';
  dlg.showModal();
  fields.amount.focus();
}

form.addEventListener('change', (e) => {
  if (e.target.name === 'type') fillCategories(e.target.value);
});

form.addEventListener('submit', (e) => {
  e.preventDefault();
  const amount = toCents(fields.amount.value);
  if (!(amount > 0)) {
    $('#txError').textContent = 'Ingresá un monto mayor a cero, por ejemplo 15000 o 15.000,50.';
    fields.amount.focus();
    return;
  }
  const date = fields.date.value;
  const editing = Boolean(ui.editingId);
  store.saveTransaction({
    id: ui.editingId || undefined,
    type: fields.type.value,
    amount,
    date,
    categoryId: fields.categoryId.value,
    note: fields.note.value.trim(),
  });
  dlg.close();
  const month = date.slice(0, 7);
  toast(editing ? 'Movimiento actualizado' : month === ui.month ? 'Movimiento guardado' : `Guardado en ${monthName(month)}`);
  render();
});

$('#txCancel').addEventListener('click', () => dlg.close());
$('#txDelete').addEventListener('click', () => {
  if (!ui.editingId || !confirm('¿Eliminar este movimiento?')) return;
  store.deleteTransaction(ui.editingId);
  dlg.close();
  toast('Movimiento eliminado');
  render();
});
dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });

render();
