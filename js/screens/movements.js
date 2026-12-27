// The list of everything recorded, with search and filters.
import { state, accountById, categoryById, mainCategories, subcategories } from '../state.js';
import { movements, sum } from '../figures.js';
import { iconSvg } from '../choices.js';
import { esc, tone, money, signed, dayKey, dayName, options, formatDate } from '../ui.js';

export function categoryIcon(category) {
  const main = category?.parent_id ? categoryById(category.parent_id) : category;
  return `<span class="icon" style="--group:${esc(category?.color ?? '#6b7772')}" aria-hidden="true">${iconSvg(category?.icon) || iconSvg(main?.icon) || esc([...(category?.name ?? '?')][0].toUpperCase())}</span>`;
}
const symbol = name => `<span class="icon" style="--group:#6b7772" aria-hidden="true">${iconSvg(name)}</span>`;
export const amountOf = value => `<span class="num ${tone(value)}">${signed(value)}</span>`;

export function movementRow(m) {
  const category = categoryById(m.category_id), future = Date.parse(m.occurred_at) > Date.now() ? ' · in programma' : '';
  let icon, name, details, value;
  if (m.type === 'Trasferimento') {
    icon = symbol('arrow-left-right');
    name = m.title || 'Trasferimento';
    details = `${accountById(m.from_account_id)?.name} → ${accountById(m.to_account_id)?.name}`;
    // seen from the receiving account, what counts is the amount that arrived
    value = `<span class="num dim">${m.received_amount == null ? money(m.amount) : state.view.screen === 'movements' && state.view.filterAccount === m.to_account_id ? money(m.received_amount) : `${money(m.amount)}<br><span class="small">→ ${money(m.received_amount)}</span>`}</span>`;
  } else {
    const main = category?.parent_id ? categoryById(category.parent_id) : null;
    icon = m.kind === 'Rettifica' ? symbol('scale') : categoryIcon(category);
    name = m.title || category?.name || 'Rettifica saldo';
    details = [main?.name, category?.name, accountById(m.account_id)?.name].filter(Boolean).join(' · ');
    value = m.kind === 'Rettifica' ? `<span class="num dim">${signed(m.amount)}</span>` : amountOf(m.amount);
  }
  return `<li><button data-action="edit" data-id="${m.id}">${icon}<span><b>${esc(name)}</b><span class="dim small">${esc(details + future)}</span></span>${value}</button></li>`;
}

export function found() {
  const { search, filterAccount, filterCategory, filterMonth } = state.view, text = search.trim().toLowerCase();
  return movements().filter(m => {
    const category = categoryById(m.category_id);
    if (filterMonth && !dayKey(m.occurred_at).startsWith(filterMonth)) return false;
    if (filterAccount && ![m.account_id, m.from_account_id, m.to_account_id].includes(filterAccount)) return false;
    if (filterCategory === 'transfers') { if (m.type !== 'Trasferimento') return false; }
    else if (filterCategory && m.category_id !== filterCategory && category?.parent_id !== filterCategory) return false;
    return !text || [m.title, m.note, category?.name].some(value => value?.toLowerCase().includes(text));
  });
}

export function movementList() {
  const list = found(), shown = list.slice(0, state.view.shown), days = new Map();
  if (!list.length) return `<p class="dim" style="margin-top:20px">${state.transactions.length || state.transfers.length ? 'Nessun movimento trovato.' : 'Non hai ancora movimenti. Tocca + per aggiungere il primo.'}</p>`;
  for (const m of shown) { const key = dayKey(m.occurred_at); days.set(key, [...days.get(key) ?? [], m]); }
  const total = rows => sum(rows.filter(m => m.type === 'Spesa' || m.type === 'Entrata').map(m => m.amount));
  return `${[...days].map(([key, rows]) => `<p class="day"><span>${dayName(key)}</span><span class="num">${total(rows) ? money(total(rows)) : ''}</span></p><ul class="rows">${rows.map(movementRow).join('')}</ul>`).join('')}
    ${shown.length < list.length ? '<p class="apart"><button class="ghost" data-action="showMore">Mostra altri</button></p>' : ''}`;
}

const monthLabel = month => { const text = formatDate(month + '-01', { month: 'long', year: 'numeric' }); return text[0].toUpperCase() + text.slice(1); };

// The title with the button and, even when the filters are closed, what is being filtered.
export function filterBar() {
  const { search, filterMonth, filterAccount, filterCategory, filtersOpen } = state.view;
  const used = [search.trim() && `“${search.trim()}”`, filterMonth && monthLabel(filterMonth), filterAccount && accountById(filterAccount)?.name, filterCategory === 'transfers' ? 'Solo trasferimenti' : filterCategory && categoryById(filterCategory)?.name].filter(Boolean);
  return `<div class="title-row"><h1>Movimenti</h1><button class="filter-button" data-action="toggleFilters" aria-expanded="${filtersOpen}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h16M7 12h10M10 18h4"/></svg>Filtri${used.length ? `<span class="count">${used.length}</span>` : ''}</button></div>
    ${used.length ? `<p class="used small"><span>${esc(used.join(' · '))}</span><button class="link" data-action="clearFilters">Togli</button></p>` : ''}`;
}

export function movementsScreen() {
  const { view } = state;
  const months = [...new Set(movements().map(m => dayKey(m.occurred_at).slice(0, 7)))].map(m => [m, monthLabel(m)]);
  const categories = mainCategories().flatMap(c => [[c.id, c.name], ...subcategories(c.id).map(s => [s.id, `– ${s.name}`])]);
  return `<div class="pad"><div id="filter-bar">${filterBar()}</div>
    ${view.filtersOpen ? `<div class="filters"><label class="field">Cerca<input id="search" type="search" autocomplete="off" placeholder="es. supermercato" value="${esc(view.search)}"></label>
    <div class="grid2">
      <label class="field">Mese<select data-field="filter" data-column="filterMonth">${options([['', 'Tutti'], ...months], view.filterMonth)}</select></label>
      <label class="field">Conto<select data-field="filter" data-column="filterAccount">${options([['', 'Tutti'], ...state.accounts.map(a => [a.id, a.name])], view.filterAccount)}</select></label>
    </div>
    <label class="field">Categoria<select data-field="filter" data-column="filterCategory">${options([['', 'Tutte'], ['transfers', 'Solo trasferimenti'], ...categories], view.filterCategory)}</select></label></div>` : ''}
    <div id="movement-list">${movementList()}</div></div>`;
}
