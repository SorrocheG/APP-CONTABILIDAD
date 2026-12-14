import * as store from './store.js';
import { CURRENCIES } from './store.js';
import {
  todayISO, currentMonth, shiftMonth, filterByMonth, summarize,
  expensesByCategory, monthlySeries, categoryChanges, budgetStatus,
} from './calc.js';
import {
  money, compactMoney, currencySymbol, monthName, fmtDate, pct, toCents, centsToInput, esc,
} from './format.js';

const $ = (sel, root = document) => root.querySelector(sel);
const view = $('#view');

const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
const sheetMode = window.matchMedia('(max-width: 600px)');
const EASE_OUT = 'cubic-bezier(0.23, 1, 0.32, 1)';
const EASE_DRAWER = 'cubic-bezier(0.32, 0.72, 0, 1)';
const TITLES = { resumen: 'Resumen', movimientos: 'Movimientos', categorias: 'Categorías', ajustes: 'Ajustes' };
const MONTH_VIEWS = ['resumen', 'movimientos'];

const ICON = {
  up: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 19V5M5 12l7-7 7 7"/></svg>',
  down: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12l7 7 7-7"/></svg>',
  search: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg>',
  x: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  trash: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3"/></svg>',
};

const ui = {
  view: 'resumen',
  month: currentMonth(),
  filters: { type: '', categoryId: '', q: '' },
  editingId: null,
};

const settings = () => store.get().settings;
const fmt = (cents) => money(cents, settings().currency);
const catById = (id) =>
  store.get().categories.find((c) => c.id === id) || { id, name: 'Sin categoría', color: '#9ca3af', type: 'gasto', icon: '' };
const avatar = (c) =>
  `<span class="avatar" style="background:${esc(c.color)}1f;color:${esc(c.color)}" aria-hidden="true">${esc(c.icon || c.name.charAt(0).toUpperCase())}</span>`;
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

// ---------- Animación de entrada de cada pantalla ----------

function animateIn(kind) {
  if (!kind || !view.animate) return;
  const reduce = reduceMotion.matches;
  if (kind === 'prev' || kind === 'next') {
    // Cambio de mes: el contenido entra desde el lado hacia el que se navegó.
    const dx = reduce ? 0 : kind === 'next' ? 28 : -28;
    view.animate([{ opacity: 0, transform: `translateX(${dx}px)` }, { opacity: 1, transform: 'none' }], {
      duration: 260, easing: EASE_OUT,
    });
    return;
  }
  // Cambio de pestaña: las tarjetas aparecen escalonadas.
  [...view.children].slice(0, 6).forEach((el, i) => {
    el.animate([{ opacity: 0, transform: reduce ? 'none' : 'translateY(12px)' }, { opacity: 1, transform: 'none' }], {
      duration: 320, delay: reduce ? 0 : i * 50, easing: EASE_OUT, fill: 'backwards',
    });
  });
}

// ---------- Navegación ----------

function render(anim) {
  $('#viewTitle').textContent = TITLES[ui.view];
  $('#monthLabel').textContent = `${monthName(ui.month, true)} ${ui.month.slice(0, 4)}`;
  $('#monthLabel').setAttribute('aria-label', monthName(ui.month));
  $('.month-nav').hidden = !MONTH_VIEWS.includes(ui.view);
  document.querySelectorAll('.nav-btn').forEach((b) => {
    if (b.dataset.view === ui.view) b.setAttribute('aria-current', 'page');
    else b.removeAttribute('aria-current');
  });
  view.onclick = view.onkeydown = view.onchange = view.oninput = null;
  ({ resumen: renderResumen, movimientos: renderMovimientos, categorias: renderCategorias, ajustes: renderAjustes })[ui.view]();
  animateIn(anim);
}

function go(viewName) {
  if (viewName === ui.view) { window.scrollTo({ top: 0, behavior: reduceMotion.matches ? 'auto' : 'smooth' }); return; }
  ui.view = viewName;
  window.scrollTo({ top: 0 });
  render('tab');
}

function changeMonth(delta) {
  ui.month = shiftMonth(ui.month, delta);
  render(delta < 0 ? 'prev' : 'next');
}

document.querySelector('.bottom-nav').addEventListener('click', (e) => {
  const b = e.target.closest('[data-view]');
  if (b) go(b.dataset.view);
});
$('#prevMonth').addEventListener('click', () => changeMonth(-1));
$('#nextMonth').addEventListener('click', () => changeMonth(1));
$('#addBtn').addEventListener('click', () => openDialog());

// Deslizar el dedo a los costados cambia de mes (en Resumen y Movimientos).
let swipe = null;
view.addEventListener('touchstart', (e) => {
  if (!MONTH_VIEWS.includes(ui.view) || e.touches.length !== 1) { swipe = null; return; }
  swipe = { x: e.touches[0].clientX, y: e.touches[0].clientY, t: Date.now() };
}, { passive: true });
view.addEventListener('touchend', (e) => {
  if (!swipe) return;
  const dx = e.changedTouches[0].clientX - swipe.x;
  const dy = e.changedTouches[0].clientY - swipe.y;
  const fast = Date.now() - swipe.t < 600;
  swipe = null;
  if (fast && Math.abs(dx) > 70 && Math.abs(dx) > Math.abs(dy) * 1.8) changeMonth(dx < 0 ? 1 : -1);
}, { passive: true });

let toastTimer;
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 2600);
}

// ---------- Resumen ----------

function renderResumen() {
  const s = store.get();
  const txs = filterByMonth(s.transactions, ui.month);
  const series = monthlySeries(s.transactions, ui.month, 6);
  const evoCard = s.transactions.length
    ? `<section class="card"><div class="card-head"><h2>Últimos 6 meses</h2></div>${evo(series)}</section>`
    : '';

  if (!txs.length) {
    view.innerHTML = `
      <section class="card empty">
        <div class="art" aria-hidden="true">🌱</div>
        <h2>${s.transactions.length ? `Sin movimientos en ${esc(monthName(ui.month).split(' ')[0].toLowerCase())}` : '¡Empecemos!'}</h2>
        <p>Cargá tus ingresos y tus gastos del mes para ver en qué se va la plata y cuánto ahorrás.</p>
        <button type="button" class="btn primary" data-add>Cargar el primer movimiento</button>
      </section>
      ${evoCard}`;
    bindResumen();
    return;
  }

  const sum = summarize(txs);
  const rows = expensesByCategory(txs, s.categories);
  const prevTxs = filterByMonth(s.transactions, shiftMonth(ui.month, -1));

  view.innerHTML = `
    ${hero(sum, s.settings.savingsGoal)}
    <section class="card">
      <div class="card-head"><h2>¿En qué gastaste?</h2><span class="sub">${plural(rows.filter((r) => r.total).length, 'categoría', 'categorías')}</span></div>
      ${rows.length ? donut(rows, sum.expense) + catList(rows) : '<p class="sub">No hay gastos cargados este mes.</p>'}
    </section>
    <section class="card"><h2>Para afinar</h2>${tips(sum, rows, txs, prevTxs, s)}</section>
    ${evoCard}`;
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
    if (col && col.dataset.month !== ui.month) {
      const delta = col.dataset.month < ui.month ? -1 : 1;
      ui.month = col.dataset.month;
      render(delta < 0 ? 'prev' : 'next');
      return;
    }
    const goto = e.target.closest('[data-goto]');
    if (goto) go(goto.dataset.goto);
    if (e.target.closest('[data-add]')) openDialog();
  };
  view.onkeydown = (e) => {
    if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('[data-cat]')) {
      e.preventDefault();
      e.target.click();
    }
  };
}

function hero(sum, goal) {
  const month = monthName(ui.month).split(' ')[0].toLowerCase();
  let goalHtml;
  if (goal) {
    const saved = Math.max(0, sum.savings);
    const reached = sum.savings >= goal;
    const text = reached
      ? `🎉 ¡Cumpliste tu meta! Ahorraste ${fmt(sum.savings - goal)} de más.`
      : `Te faltan <strong>${fmt(goal - sum.savings)}</strong> para llegar.`;
    goalHtml = `<div class="hero-goal">
        <div class="hero-goal-top"><span>Meta: ${fmt(goal)}</span><span>${pct(saved / goal)}</span></div>
        <div class="bar light"><span style="transform:scaleX(${Math.min(1, saved / goal)})"></span></div>
        <p>${text}</p>
      </div>`;
  } else {
    goalHtml = `<button type="button" class="hero-cta" data-goto="ajustes"><span>Definir una meta de ahorro</span><span aria-hidden="true">→</span></button>`;
  }
  return `<section class="hero">
      <div class="hero-label">Ahorro de ${esc(month)}</div>
      <div class="hero-value ${sum.savings < 0 ? 'neg' : ''}">${fmt(sum.savings)}</div>
      <div class="hero-rate">${sum.savingsRate != null ? `${pct(sum.savingsRate)} de tus ingresos` : 'Cargá tus ingresos para ver el porcentaje'}</div>
      <div class="hero-split">
        <div class="pill"><span class="k">${ICON.up}Ingresos</span><strong>${fmt(sum.income)}</strong></div>
        <div class="pill"><span class="k">${ICON.down}Gastos</span><strong>${fmt(sum.expense)}</strong></div>
      </div>
      ${goalHtml}
    </section>`;
}

function donut(rows, total) {
  let offset = 0;
  const segs = rows
    .filter((r) => r.total > 0)
    .map((r) => {
      const len = r.share * 100;
      const seg = `<circle r="15.915" cx="21" cy="21" fill="none" stroke="${esc(r.category.color)}" stroke-width="5.5"
        stroke-dasharray="${len} ${100 - len}" stroke-dashoffset="${25 - offset}">
        <title>${esc(r.category.name)}: ${esc(fmt(r.total))} (${pct(r.share)})</title></circle>`;
      offset += len;
      return seg;
    })
    .join('');
  return `<div class="donut-wrap"><svg class="donut" viewBox="0 0 42 42" role="img" aria-label="Gráfico de gastos por categoría" style="stroke-linecap:butt">
    <circle r="15.915" cx="21" cy="21" fill="none" stroke="#eef2f0" stroke-width="5.5"></circle>${segs}
    <text x="21" y="19.4" text-anchor="middle" class="center-label" style="stroke:none">Gastaste</text>
    <text x="21" y="24.6" text-anchor="middle" class="center-value" style="stroke:none">${esc(compactMoney(total, settings().currency))}</text>
  </svg></div>`;
}

function catList(rows) {
  return `<ul class="cat-list">${rows
    .map((r) => {
      const budget = r.category.budget || 0;
      const st = budgetStatus(r.total, budget);
      const budgetHtml = budget
        ? `<span class="bar ${st}"><span style="transform:scaleX(${Math.min(1, r.total / budget)})"></span></span>
           <span class="${st === 'over' ? 'over-text' : ''}">${
             st === 'over'
               ? `Te pasaste ${fmt(r.total - budget)} del tope de ${fmt(budget)}`
               : `Quedan ${fmt(budget - r.total)} de ${fmt(budget)}`
           }</span>`
        : '';
      return `<li class="cat-row" data-cat="${esc(r.category.id)}" tabindex="0" role="button"
          aria-label="Ver movimientos de ${esc(r.category.name)}">
        ${avatar(r.category)}
        <span class="name">${esc(r.category.name)}</span>
        <span class="amount">${fmt(r.total)}</span>
        <span class="meta"><span>${pct(r.share)} del gasto · ${plural(r.count, 'movimiento', 'movimientos')}</span>${budgetHtml}</span>
      </li>`;
    })
    .join('')}</ul>`;
}

function evo(series) {
  const max = Math.max(1, ...series.flatMap((m) => [m.income, m.expense]));
  const cur = settings().currency;
  const cols = series
    .map((m, i) => {
      const empty = !m.income && !m.expense;
      const delay = `animation-delay:${i * 45}ms`;
      return `<button type="button" class="evo-col ${m.month === ui.month ? 'current' : ''}" data-month="${m.month}"
          aria-label="${esc(monthName(m.month))}: ingresos ${esc(fmt(m.income))}, gastos ${esc(fmt(m.expense))}, ahorro ${esc(fmt(m.savings))}">
        <span class="evo-bars"><span class="i" style="height:${(m.income / max) * 100}%;${delay}"></span><span class="e" style="height:${(m.expense / max) * 100}%;${delay}"></span></span>
        <span class="m">${esc(monthName(m.month, true))}</span>
        <span class="s ${m.savings < 0 ? 'expense' : 'income'}">${empty ? '–' : esc(compactMoney(m.savings, cur))}</span>
      </button>`;
    })
    .join('');
  return `<div class="evo">${cols}</div>
    <div class="legend"><span><i style="background:#22c55e"></i>Ingresos</span>
    <span><i style="background:#fb923c"></i>Gastos</span><span>Número: ahorro</span></div>`;
}

function tips(sum, rows, txs, prevTxs, s) {
  const out = [];
  const spent = rows.filter((r) => r.total > 0);
  if (!sum.income) out.push(['💵', 'Cargá tus ingresos del mes para saber cuánto estás ahorrando.']);
  if (spent.length) {
    const top = spent[0];
    out.push(['🔎', `Tu mayor gasto es <strong>${esc(top.category.name)}</strong>: ${pct(top.share)} del total (${fmt(top.total)}).`]);
  }
  for (const r of rows) {
    if (budgetStatus(r.total, r.category.budget) === 'over') {
      out.push(['⚠️', `Te pasaste del tope en <strong>${esc(r.category.name)}</strong> por ${fmt(r.total - r.category.budget)}.`]);
    }
  }
  if (prevTxs.length) {
    const prevName = monthName(shiftMonth(ui.month, -1)).split(' ')[0].toLowerCase();
    categoryChanges(txs, prevTxs, s.categories)
      .filter((c) => c.diff > 0 && c.previous > 0)
      .slice(0, 2)
      .forEach((c) => out.push(['📈', `<strong>${esc(c.category.name)}</strong> subió ${fmt(c.diff)} respecto a ${prevName}.`]));
  }
  const goal = s.settings.savingsGoal;
  if (goal && sum.savings < goal && spent.length) {
    const missing = goal - sum.savings;
    const top = spent[0];
    if (missing <= top.total) {
      out.push(['🎯', `Para llegar a tu meta te faltan ${fmt(missing)}: equivale a recortar un ${pct(missing / top.total)} de ${esc(top.category.name)}.`]);
    }
  }
  if (!s.categories.some((c) => c.budget > 0)) {
    out.push(['🧭', 'Poné un tope mensual a tus categorías principales en <button type="button" class="link-btn" data-goto="categorias">Categorías</button>.']);
  }
  return out.length
    ? `<ul class="tips">${out.map(([icon, t]) => `<li data-icon="${icon}"><span>${t}</span></li>`).join('')}</ul>`
    : '<p class="sub">Todo en orden por ahora. ¡Bien ahí!</p>';
}

// ---------- Movimientos ----------

function categoryOptions(selected) {
  const cats = store.get().categories;
  const group = (t, label) =>
    `<optgroup label="${label}">${cats
      .filter((c) => c.type === t)
      .map((c) => `<option value="${esc(c.id)}" ${c.id === selected ? 'selected' : ''}>${esc(c.name)}</option>`)
      .join('')}</optgroup>`;
  return group('gasto', 'Gastos') + group('ingreso', 'Ingresos');
}

function renderMovimientos() {
  const f = ui.filters;
  view.innerHTML = `
    <section class="card">
      <div class="filters">
        <select id="fType" aria-label="Tipo de movimiento">
          <option value="">Todos</option>
          <option value="gasto" ${f.type === 'gasto' ? 'selected' : ''}>Gastos</option>
          <option value="ingreso" ${f.type === 'ingreso' ? 'selected' : ''}>Ingresos</option>
        </select>
        <select id="fCat" aria-label="Categoría">
          <option value="">Todas las categorías</option>${categoryOptions(f.categoryId)}
        </select>
        <div class="search">${ICON.search}<input id="fQ" type="search" placeholder="Buscar" aria-label="Buscar por descripción o categoría" value="${esc(f.q)}" enterkeyhint="search"></div>
      </div>
      ${f.type || f.categoryId || f.q ? `<button type="button" class="chip-filter" id="clearFilters">Quitar filtros ${ICON.x}</button>` : ''}
    </section>
    <section class="card" id="txList"></section>`;
  const sync = () => {
    renderTxList();
    const has = f.type || f.categoryId || f.q;
    const btn = $('#clearFilters');
    if (has && !btn) $('.filters').insertAdjacentHTML('afterend', `<button type="button" class="chip-filter" id="clearFilters">Quitar filtros ${ICON.x}</button>`);
    if (!has && btn) btn.remove();
  };
  $('#fType').onchange = (e) => { f.type = e.target.value; sync(); };
  $('#fCat').onchange = (e) => { f.categoryId = e.target.value; sync(); };
  $('#fQ').oninput = (e) => { f.q = e.target.value; sync(); };
  view.onclick = (e) => {
    if (e.target.closest('#clearFilters')) {
      ui.filters = { type: '', categoryId: '', q: '' };
      renderMovimientos();
    }
  };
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
    const filtered = f.type || f.categoryId || q;
    list.className = 'card empty';
    list.innerHTML = `<div class="art" aria-hidden="true">${filtered ? '🔍' : '🧾'}</div>
      <p>${filtered ? 'No hay movimientos que coincidan con el filtro.' : 'No hay movimientos en este mes.'}</p>
      <button type="button" class="btn primary" id="emptyAdd">Agregar movimiento</button>`;
    $('#emptyAdd').onclick = () => openDialog();
    return;
  }
  list.className = 'card';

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
            ${avatar(c)}
            <span class="cat">${esc(t.note || c.name)}</span>
            <span class="amt ${t.type === 'ingreso' ? 'income' : 'expense'}">${sign} ${fmt(t.amount)}</span>
            <span class="note">${esc(t.note ? c.name : t.type === 'ingreso' ? 'Ingreso' : 'Gasto')}</span>
          </button>`;
        })
        .join('')}</div>`)
      .join('') +
    `<div class="totals-line"><span>${plural(txs.length, 'movimiento', 'movimientos')}</span>
      <span><span class="income">+ ${fmt(sum.income)}</span> · <span class="expense">− ${fmt(sum.expense)}</span></span></div>`;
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
      <p class="sub" style="margin:-8px 0 14px">${help}</p>
      ${cats
        .filter((c) => c.type === type)
        .map((c) => `<div class="cat-edit" data-id="${esc(c.id)}">
          <input type="text" class="cat-icon" data-field="icon" value="${esc(c.icon || '')}" maxlength="8" placeholder="${esc(c.name.charAt(0).toUpperCase())}" aria-label="Ícono de ${esc(c.name)} (un emoji)">
          <input type="text" data-field="name" value="${esc(c.name)}" maxlength="40" aria-label="Nombre de la categoría">
          <button type="button" class="icon-btn del" data-del aria-label="Eliminar ${esc(c.name)}">${ICON.trash}</button>
          <div class="cat-extra">
            <label class="swatch" style="background:${esc(c.color)}" title="Color">
              <input type="color" data-field="color" value="${esc(c.color)}" aria-label="Color de ${esc(c.name)}">
            </label>
            ${type === 'gasto' ? `<label class="budget"><span>Tope mensual</span><input type="text" inputmode="decimal" data-field="budget" value="${centsToInput(c.budget)}" placeholder="Sin tope" aria-label="Tope mensual de ${esc(c.name)}"></label>` : ''}
          </div>
        </div>`)
        .join('')}
      <form class="inline-form" data-type="${type}">
        <input name="name" placeholder="Nueva categoría" maxlength="40" required aria-label="Nombre de la nueva categoría de ${type}">
        <button type="submit" class="btn primary">Agregar</button>
      </form>
    </section>`;

  view.innerHTML =
    section('gasto', 'Categorías de gastos', 'Poné un tope mensual y el resumen te avisa cuando te acercás o te pasás.') +
    section('ingreso', 'Categorías de ingresos', 'Por ejemplo: sueldo, aguinaldo, trabajos extra.');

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
    if (used) { toast(`Tiene ${plural(used, 'movimiento', 'movimientos')}. Cambiales la categoría primero.`); return; }
    const row = del.closest('.cat-edit');
    const done = () => { renderCategorias(); toast('Categoría eliminada'); };
    if (!row.animate || reduceMotion.matches) { done(); return; }
    row.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateX(-16px)' }], { duration: 180, easing: EASE_OUT })
      .onfinish = done;
  };

  view.oninput = (e) => {
    if (e.target.dataset.field === 'color') e.target.parentElement.style.background = e.target.value;
  };
  view.onchange = (e) => {
    const input = e.target;
    const row = input.closest('[data-id]');
    if (!row) return;
    const id = row.dataset.id;
    const field = input.dataset.field;
    if (field === 'color') store.updateCategory(id, { color: input.value });
    if (field === 'icon') store.updateCategory(id, { icon: input.value.trim() });
    if (field === 'name') {
      const name = input.value.trim();
      if (!name) { input.value = catById(id).name; return; }
      store.updateCategory(id, { name });
    }
    if (field === 'budget') {
      if (!input.value.trim()) { store.updateCategory(id, { budget: 0 }); return; }
      const cents = toCents(input.value);
      if (!(cents >= 0)) { toast('Escribí un monto válido, por ejemplo 150.000'); input.value = centsToInput(catById(id).budget); return; }
      store.updateCategory(id, { budget: cents });
      input.value = centsToInput(cents);
      toast(`Tope guardado: ${fmt(cents)}`);
    }
  };

  view.querySelectorAll('.inline-form').forEach((form) => {
    form.onsubmit = (e) => {
      e.preventDefault();
      const name = form.elements.name.value.trim();
      if (!name) return;
      store.addCategory({ name, type: form.dataset.type });
      renderCategorias();
      toast('Categoría agregada');
    };
  });
}

// ---------- Ajustes ----------

function renderAjustes() {
  const s = settings();
  view.innerHTML = `
    <section class="card">
      <h2>Meta de ahorro</h2>
      <div class="setting">
        <label for="goal">¿Cuánto querés ahorrar por mes?</label>
        <input id="goal" type="text" inputmode="decimal" value="${centsToInput(s.savingsGoal)}" placeholder="Por ejemplo 100.000">
        <span class="sub">Se compara con lo que te queda cada mes: ingresos menos gastos.</span>
      </div>
      <div class="setting">
        <label for="currency">Moneda</label>
        <select id="currency">${CURRENCIES.map((c) => `<option ${c === s.currency ? 'selected' : ''}>${c}</option>`).join('')}</select>
      </div>
    </section>
    <section class="card">
      <h2>Instalar en el celular</h2>
      <p class="sub" style="margin:0">Así la abrís como una app, a pantalla completa y sin conexión:</p>
      <ol class="steps">
        <li><strong>Android (Chrome):</strong> menú ⋮ → <em>Agregar a la pantalla principal</em> o <em>Instalar app</em>.</li>
        <li><strong>iPhone (Safari):</strong> botón Compartir → <em>Agregar a inicio</em>.</li>
      </ol>
    </section>
    <section class="card">
      <h2>Respaldo de tus datos</h2>
      <p class="sub" style="margin:-6px 0 14px">Tus datos se guardan solo en este dispositivo. Descargá un respaldo cada tanto:
        con ese archivo los recuperás o los pasás a otro celular.</p>
      <div class="btn-col">
        <button type="button" class="btn primary" id="exportJson">Descargar respaldo</button>
        <label class="btn">Restaurar respaldo<input type="file" id="importJson" accept=".json,application/json" hidden></label>
        <button type="button" class="btn" id="exportCsv">Exportar a Excel (CSV)</button>
      </div>
    </section>
    <section class="card">
      <h2>Borrar todo</h2>
      <p class="sub" style="margin:-6px 0 14px">Elimina todos los movimientos y vuelve a las categorías iniciales. Descargá un respaldo antes.</p>
      <button type="button" class="btn danger" id="resetAll">Borrar todos los datos</button>
    </section>`;

  $('#goal').onchange = (e) => {
    const v = e.target.value.trim();
    const cents = v ? toCents(v) : 0;
    if (!(cents >= 0)) { toast('Escribí un monto válido, por ejemplo 100.000'); e.target.value = centsToInput(settings().savingsGoal); return; }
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

// ---------- Formulario de movimiento (hoja inferior) ----------

const dlg = $('#txDialog');
const form = $('#txForm');
const fields = form.elements;
let closing = false;

function fillCategories(type, selected) {
  const cats = store.get().categories.filter((c) => c.type === type);
  const chosen = cats.some((c) => c.id === selected) ? selected : cats[0]?.id;
  $('#catChips').innerHTML = cats
    .map((c) => `<label class="chip" style="--chip-c:${esc(c.color)};--chip-bg:${esc(c.color)}1a">
        <input type="radio" name="categoryId" value="${esc(c.id)}" ${c.id === chosen ? 'checked' : ''} required>
        <span><span class="ic" aria-hidden="true">${esc(c.icon || '•')}</span><span class="nm">${esc(c.name)}</span></span>
      </label>`)
    .join('');
  const checked = $('#catChips input:checked');
  if (checked) checked.closest('.chip').scrollIntoView({ block: 'nearest', inline: 'nearest' });
}

// El campo del monto crece con lo que se escribe, así el símbolo de la moneda queda pegado al número.
function fitAmount() {
  const len = Math.max(1, fields.amount.value.length);
  fields.amount.style.width = `${len + 0.6}ch`;
}
fields.amount.addEventListener('input', fitAmount);

function setType(type) {
  form.dataset.type = type;
  fields.type.value = type;
}

function openDialog(tx) {
  ui.editingId = tx?.id || null;
  closing = false;
  $('#txTitle').textContent = tx ? 'Editar movimiento' : 'Nuevo movimiento';
  const type = tx?.type || 'gasto';
  setType(type);
  fillCategories(type, tx?.categoryId);
  $('#currencySymbol').textContent = currencySymbol(settings().currency);
  fields.amount.value = tx ? centsToInput(tx.amount).replace('.', ',') : '';
  fitAmount();
  fields.date.value = tx?.date || (ui.month === currentMonth() ? todayISO() : `${ui.month}-01`);
  fields.note.value = tx?.note || '';
  $('#txDelete').hidden = !tx;
  $('#txError').textContent = '';
  dlg.style.transform = '';
  dlg.showModal();
  dlg.scrollTop = 0;
  if (!tx) fields.amount.focus({ preventScroll: true });

  if (!dlg.animate) return;
  const reduce = reduceMotion.matches;
  const from = reduce ? { opacity: 0 } : sheetMode.matches
    ? { transform: 'translateY(100%)' }
    : { opacity: 0, transform: 'translateY(10px) scale(.97)' };
  const to = reduce ? { opacity: 1 } : sheetMode.matches ? { transform: 'none' } : { opacity: 1, transform: 'none' };
  dlg.animate([from, to], { duration: sheetMode.matches ? 380 : 240, easing: sheetMode.matches ? EASE_DRAWER : EASE_OUT });
  try { dlg.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 240, easing: EASE_OUT, pseudoElement: '::backdrop' }); } catch { /* sin soporte */ }
}

// Cierra con la misma trayectoria por la que entró. `fromY` permite seguir desde donde quedó el arrastre.
function closeDialog(fromY = 0) {
  if (!dlg.open || closing) return;
  closing = true;
  const finish = () => {
    dlg.close();
    dlg.style.transform = '';
    closing = false;
  };
  if (!dlg.animate || reduceMotion.matches) { finish(); return; }
  const sheet = sheetMode.matches;
  const anim = dlg.animate(
    sheet
      ? [{ transform: `translateY(${fromY}px)` }, { transform: 'translateY(100%)' }]
      : [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(6px) scale(.98)' }],
    { duration: sheet ? 260 : 160, easing: EASE_OUT, fill: 'forwards' }
  );
  try { dlg.animate([{ opacity: 1 }, { opacity: 0 }], { duration: sheet ? 260 : 160, easing: EASE_OUT, fill: 'forwards', pseudoElement: '::backdrop' }); } catch { /* sin soporte */ }
  anim.onfinish = () => {
    finish();
    dlg.getAnimations().forEach((a) => a.cancel());
  };
}

form.addEventListener('change', (e) => {
  if (e.target.name === 'type') {
    setType(e.target.value);
    fillCategories(e.target.value);
  }
});

form.addEventListener('submit', (e) => {
  e.preventDefault();
  const amount = toCents(fields.amount.value);
  if (!(amount > 0)) {
    $('#txError').textContent = 'Ingresá un monto mayor a cero, por ejemplo 15.000 o 15.000,50.';
    fields.amount.focus();
    if (fields.amount.animate && !reduceMotion.matches) {
      $('.amount-field').animate(
        [{ transform: 'translateX(0)' }, { transform: 'translateX(-6px)' }, { transform: 'translateX(5px)' }, { transform: 'translateX(-3px)' }, { transform: 'translateX(0)' }],
        { duration: 300, easing: 'ease-out' }
      );
    }
    return;
  }
  const date = fields.date.value;
  if (!date) { $('#txError').textContent = 'Elegí una fecha.'; return; }
  const editing = Boolean(ui.editingId);
  store.saveTransaction({
    id: ui.editingId || undefined,
    type: fields.type.value,
    amount,
    date,
    categoryId: fields.categoryId.value,
    note: fields.note.value.trim(),
  });
  if (navigator.vibrate) navigator.vibrate(12);
  closeDialog();
  const month = date.slice(0, 7);
  toast(editing ? 'Movimiento actualizado' : month === ui.month ? 'Movimiento guardado ✓' : `Guardado en ${monthName(month)}`);
  render();
});

$('#txClose').addEventListener('click', () => closeDialog());
$('#txDelete').addEventListener('click', () => {
  if (!ui.editingId || !confirm('¿Eliminar este movimiento?')) return;
  store.deleteTransaction(ui.editingId);
  closeDialog();
  toast('Movimiento eliminado');
  render();
});
dlg.addEventListener('click', (e) => { if (e.target === dlg) closeDialog(); });
dlg.addEventListener('cancel', (e) => { e.preventDefault(); closeDialog(); });

// Arrastrar la hoja hacia abajo para cerrarla (solo en celular).
let drag = null;
form.addEventListener('pointerdown', (e) => {
  if (!sheetMode.matches || !e.target.closest('.sheet-grab, .sheet-head') || e.target.closest('button')) return;
  drag = { y: e.clientY, t: performance.now(), dy: 0, id: e.pointerId };
  form.setPointerCapture(e.pointerId);
  dlg.style.transition = 'none';
});
form.addEventListener('pointermove', (e) => {
  if (!drag || e.pointerId !== drag.id) return;
  drag.dy = Math.max(0, e.clientY - drag.y);
  dlg.style.transform = `translateY(${drag.dy}px)`;
});
const endDrag = (e) => {
  if (!drag || e.pointerId !== drag.id) return;
  const { dy, t } = drag;
  drag = null;
  const velocity = dy / Math.max(1, performance.now() - t);
  if (dy > 110 || (velocity > 0.5 && dy > 20)) {
    dlg.style.transition = '';
    closeDialog(dy);
  } else {
    dlg.style.transition = `transform 300ms ${EASE_DRAWER}`;
    dlg.style.transform = '';
    setTimeout(() => { dlg.style.transition = ''; }, 320);
  }
};
form.addEventListener('pointerup', endDrag);
form.addEventListener('pointercancel', endDrag);

// ---------- Inicio ----------

render('tab');

// Modo sin conexión e instalación como app (solo cuando se sirve por https, por ej. GitHub Pages).
if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('sw.js').catch((err) => console.warn('Sin modo offline:', err));
}
