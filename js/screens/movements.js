// The list of everything recorded, with search and filters.
import { state, accountById, categoryById, mainCategories, subcategories } from '../state.js';
import { movements, joinSplits, coveredMonths, sum, balances, accountReturn, returnKnown, lastUpdate } from '../figures.js';
import { iconSvg } from '../choices.js';
import { option, dropdown, filterList, accountFilter, closedDropdown } from '../dropdown.js';
import { esc, tone, money, signed, returnPercent, dayKey, dayName, formatDate, dateOf, today } from '../ui.js';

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
    name = m.title || category?.name || (m.is_contribution ? 'Contributi versati' : m.is_opening ? 'Saldo iniziale' : accountById(m.account_id)?.tracks_return ? 'Aggiornamento valore' : 'Rettifica saldo');
    // paid with two accounts: how much with each. Seen from one account, only its part counts.
    const parts = m.parts?.length > 1 ? [...m.parts].sort((a, b) => a.amount - b.amount).map(p => `${accountById(p.account_id)?.name} ${money(-p.amount)}`).join(' + ') : accountById(m.account_id)?.name;
    details = [m.parts ? '' : main?.name, category?.name, parts].filter(Boolean).join(' · ');
    const whole = m.parts?.length === 1 ? sum(state.transactions.filter(t => t.split_id === m.split_id).map(t => t.amount)) : m.amount;
    if (whole !== m.amount) details += ` · parte di ${money(-whole)}`;
    if (m.covers_months) details += ` · copre ${m.covers_months} mesi`;
    value = m.kind === 'Rettifica' ? `<span class="num dim">${signed(m.amount)}</span>` : amountOf(m.amount);
  }
  return `<li><button data-action="edit" data-id="${m.id}">${icon}<span><b>${esc(name)}</b><span class="dim small">${esc(details + future)}</span></span>${value}</button></li>`;
}

// "Aggiornato il 5 ottobre, 83 giorni fa": stands out when the value is old.
export function updateAge(account) {
  const last = lastUpdate(account.id);
  if (!last) return { text: 'Valore mai aggiornato', old: true };
  const days = Math.round((dateOf(today()) - dateOf(dayKey(last))) / 86400000);
  // pension funds publish the value every three months
  return { text: `Aggiornato ${days === 0 ? 'oggi' : days === 1 ? 'ieri' : `${days} giorni fa`}`, old: days > (account.indirect_deposits ? 100 : 40) };
}
export const ageText = account => { const { text, old } = updateAge(account); return `<span class="small ${old ? 'old' : 'dim'}">${text}</span>`; };

export const gainName = account => returnKnown(account) ? 'Rendimento' : 'Crescita';
// Where the value of an account comes from: what was put in and what was earned.
export function returnParts(account, period) {
  const { start, deposits, flows, gain, end } = accountReturn(account.id, period), invested = sum([start, deposits, flows]);
  const part = (name, value, color = '') => `<p class="line"><span>${name}</span><span class="num ${color}">${value}</span></p>`;
  // a pension fund: everything put in so far, as its own statement shows it
  const wholeStory = !period && account.indirect_deposits && account.contributions_updated_at;
  return (wholeStory ? part('Contributi versati', money(sum([start, deposits]))) : part('Valore iniziale', money(start)) + part(account.indirect_deposits ? 'Contributi' : 'Versamenti', signed(deposits))) + (flows ? part('Entrate e uscite', signed(flows)) : '')
    + part(gainName(account), signed(gain), returnKnown(account) ? tone(gain) : '')
    // on the capital put in: starting value plus what was added, minus what was taken out
    + (returnKnown(account) && invested >= 0.01 ? part('Rendimento %', returnPercent(gain / invested), tone(gain)) : '') + (period ? part('Valore finale', money(end)) : '')
    + (returnKnown(account) ? '' : '<p class="dim small">Crescita = rendimento + eventuali nuovi contributi. Per calcolare il solo rendimento, aggiorna il valore indicando anche il totale contributi.</p>');
}

// On top of the movements of an account that tracks its return
const valueCard = account => `<div class="card padded value-card"><div class="heading"><h2>${esc(account.name)}</h2>${ageText(account)}</div>
    <p class="num worth">${money(balances().get(account.id))}</p><div class="parts">${returnParts(account, '')}</div>
    ${account.indirect_deposits ? `<form data-form="updateValue"><div class="grid2"><label class="field">Valore di oggi<input id="new-value" inputmode="decimal" autocomplete="off" placeholder="0"></label>
      <label class="field">Totale contributi<input id="new-contributions" inputmode="decimal" autocomplete="off" placeholder="Fino a oggi"></label></div><button class="ghost wide">Aggiorna valore</button></form>`
    : '<form class="inline" data-form="updateValue"><input id="new-value" inputmode="decimal" autocomplete="off" aria-label="Valore di oggi in euro" placeholder="Valore di oggi"><button class="ghost">Aggiorna valore</button></form>'}</div>`;

export function found() {
  const { search, filterAccount, filterCategory, filterMonth, filterSpread } = state.view, text = search.trim().toLowerCase();
  return joinSplits(movements().filter(m => {
    const category = categoryById(m.category_id);
    if (filterMonth && !(filterSpread ? coveredMonths(m).some(month => month.startsWith(filterMonth)) : dayKey(m.occurred_at).startsWith(filterMonth))) return false;
    if (filterAccount && ![m.account_id, m.from_account_id, m.to_account_id].includes(filterAccount)) return false;
    if (filterCategory === 'transfers') { if (m.type !== 'Trasferimento') return false; }
    else if (filterCategory && m.category_id !== filterCategory && category?.parent_id !== filterCategory) return false;
    return !text || [m.title, m.note, category?.name].some(value => value?.toLowerCase().includes(text));
  }));
}

export function movementList() {
  const { search, filterAccount, filterCategory, filterMonth } = state.view, account = accountById(filterAccount);
  const card = account?.tracks_return && !search.trim() && !filterCategory && !filterMonth ? valueCard(account) : '';
  const list = found(), shown = list.slice(0, state.view.shown), days = new Map();
  if (!list.length) return `${card}<p class="dim" style="margin-top:20px">${state.transactions.length || state.transfers.length ? 'Nessun movimento trovato.' : 'Non hai ancora movimenti. Tocca + per aggiungere il primo.'}</p>`;
  for (const m of shown) { const key = dayKey(m.occurred_at); days.set(key, [...days.get(key) ?? [], m]); }
  const total = rows => sum(rows.filter(m => m.type === 'Spesa' || m.type === 'Entrata').map(m => m.amount));
  return `${card}${[...days].map(([key, rows]) => `<p class="day"><span>${dayName(key)}</span><span class="num">${total(rows) ? money(total(rows)) : ''}</span></p><ul class="rows">${rows.map(movementRow).join('')}</ul>`).join('')}
    ${shown.length < list.length ? '<p class="apart"><button class="ghost" data-action="showMore">Mostra altri</button></p>' : ''}`;
}

// a month, or a whole year
const monthLabel = month => { if (month.length === 4) return month; const text = formatDate(month + '-01', { month: 'long', year: 'numeric' }); return text[0].toUpperCase() + text.slice(1); };

// The title with the button and, even when the filters are closed, what is being filtered.
export const filterTitle = (title, used) => `<div class="title-row"><h1>${title}</h1><button class="filter-button" data-action="toggleFilters" aria-expanded="${state.view.filtersOpen}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h16M7 12h10M10 18h4"/></svg>Filtri${used.length ? `<span class="count">${used.length}</span>` : ''}</button></div>
    ${used.length ? `<p class="used small"><span>${esc(used.join(' · '))}</span><button class="link" data-action="clearFilters">Togli</button></p>` : ''}`;
export const categoryPath = id => { const category = categoryById(id); return [categoryById(category?.parent_id)?.name, category?.name].filter(Boolean).join(' › '); };
export function filterBar() {
  const { search, filterMonth, filterSpread, filterAccount, filterCategory } = state.view;
  const used = [search.trim() && `“${search.trim()}”`, filterMonth && monthLabel(filterMonth) + (filterSpread ? ' (anche ripartite)' : ''), filterAccount && accountById(filterAccount)?.name, filterCategory === 'transfers' ? 'Trasferimenti' : filterCategory && categoryPath(filterCategory)].filter(Boolean);
  return filterTitle('Movimenti', used);
}

// The filter holds one id, of a category or of a subcategory: the second list only shows those of the chosen category.
export function categoryFilters(column, others = []) {
  const selected = state.view[column], main = categoryById(selected)?.parent_id ?? selected, subs = categoryById(main) ? subcategories(main) : [];
  const named = c => [c.id, `${categoryIcon(c)}<span>${esc(c.name)}</span>`], plain = c => [c.id, `<span>${esc(c.name)}</span>`];
  // two groups, in the order chosen in the settings, the archived ones last as there
  const group = (title, isIncome) => { const list = mainCategories().filter(c => c.is_income === isIncome).sort((a, b) => !!a.archived_at - !!b.archived_at); return list.length ? [[null, title], ...list.map(named)] : []; };
  return filterList(column, 'Categoria', [['', '<span>Tutte</span>'], ...others, ...group('Uscite', false), ...group('Entrate', true)], main)
    + (subs.length ? filterList(column, 'Sottocategoria', [[main, '<span>Tutte</span>'], ...subs.map(plain)], selected, `${column}-sub`) : closedDropdown('Sottocategoria', categoryById(main) ? 'Nessuna' : 'Tutte'));
}

// The filter holds a month or a whole year. One year at a time, so the list never grows.
function monthFilter() {
  const { filterMonth, filterYear } = state.view, months = new Set(movements().map(m => dayKey(m.occurred_at).slice(0, 7)));
  const years = [today(), ...months].map(month => +month.slice(0, 4)), year = +filterYear;
  const pick = (id, text) => option('pickFilter', id, id === filterMonth, text, `data-column="filterMonth" ${id.length === 7 && id !== filterMonth && !months.has(id) ? 'disabled' : ''}`);
  const move = (step, label, sign, end) => `<button type="button" data-action="moveYear" data-step="${step}" aria-label="${label}" ${end ? 'disabled' : ''}>${sign}</button>`;
  return dropdown('filterMonth', 'Periodo', `<span>${filterMonth ? monthLabel(filterMonth) : 'Tutto'}</span>`, () => `<div class="period">${move(-1, 'Anno precedente', '‹', year <= Math.min(...years))}<h2>${year}</h2>${move(1, 'Anno successivo', '›', year >= Math.max(...years))}</div>
    <div class="months">${Array.from({ length: 12 }, (_, i) => { const id = `${year}-${String(i + 1).padStart(2, '0')}`; return pick(id, `<span>${formatDate(id + '-01', { month: 'short' })}</span>`); }).join('')}</div>
    <div class="whole">${pick(String(year), `<span>Tutto il ${year}</span>`)}${pick('', '<span>Tutto</span>')}</div>`);
}

export function movementsScreen() {
  const { view } = state;
  return `<div class="pad"><div id="filter-bar">${filterBar()}</div>
    ${view.filtersOpen ? `<div class="filters"><label class="field">Cerca<input id="search" type="search" autocomplete="off" placeholder="es. supermercato" value="${esc(view.search)}"></label>
    <div class="grid2 lists">${monthFilter()}${accountFilter('filterAccount', 'Tutti')}</div>
    <div class="grid2 lists">${categoryFilters('filterCategory', [['transfers', `${symbol('arrow-left-right')}<span>Trasferimenti</span>`]])}</div></div>` : ''}
    <div id="movement-list">${movementList()}</div></div>`;
}
