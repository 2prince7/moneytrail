// The lists behind the movements: accounts, categories, recurring transactions.
import { state, active, accountById, categoryById, mainCategories, subcategories, accountUsed, categoryUsed, ACCOUNT_TYPES, accountTypeName, UNITS } from '../state.js';
import { balances, sum, monthlyAmount } from '../figures.js';
import { esc, tone, signed, backTo, money, moneyShort, options, amountText, formatDate, today } from '../ui.js';
import { categoryIcon, amountOf } from './movements.js';
import { accountIcon } from './home.js';
import { ICONS, iconLabel, iconSvg, COLORS } from '../choices.js';

const byArchived = (a, b) => !!a.archived_at - !!b.archived_at;
const page = (title, content) => `<div class="pad">${backTo('settings', 'Impostazioni')}<h1>${title}</h1>${content}</div>`;
const fold = (row, label) => { const open = state.view.openId === row.id; return `<button data-action="openRow" data-id="${row.id}" aria-expanded="${open}">${label}<span class="arrow" aria-hidden="true">${open ? '⌃' : '›'}</span></button>`; };
const edit = (table, column, label, control) => `<label class="field">${label}${control(`data-field="row" data-table="${table}" data-column="${column}"`)}</label>`;
const text = (value, extra = '') => attributes => `<input ${attributes} ${extra} autocomplete="off" value="${esc(value)}">`;

// A list that opens on a set of icons or colors. "attributes" go on every option.
const swatch = color => `<i class="swatch" style="background:${esc(color)}"></i>`;
const colorShown = color => `${swatch(color)}<span>${COLORS.find(([code]) => code === color)?.[1] ?? 'Attuale'}</span>`;
const iconShown = name => iconSvg(name) ? `${iconSvg(name)}<span>${iconLabel(name)}</span>` : '<span>Iniziale del nome</span>';
const choice = (label, shown, list, value, attributes) => `<div class="field">${label}<details class="choice"><summary>${shown(value)}</summary><div class="set">${list.map(id =>
  `<label title="${id ? (iconLabel(id) ?? COLORS.find(([code]) => code === id)?.[1]) : 'Iniziale del nome'}"><input type="radio" ${attributes} value="${id}" ${id === (value ?? '') ? 'checked' : ''}><span class="shown">${shown(id)}</span></label>`).join('')}</div></details></div>`;
const colorChoice = (value, attributes) => choice('Colore', colorShown, COLORS.map(([code]) => code), value, attributes);
const iconChoice = (value, attributes) => choice('Icona', iconShown, ['', ...ICONS], value, attributes);
const column = (table, name) => `name="${name}" data-field="row" data-table="${table}" data-column="${name}"`;

// Used rows can only be archived, unused ones can be deleted.
const footer = (table, row, used) => `<div class="actions" style="justify-content:space-between">
  <span class="actions" style="margin:0"><button class="ghost" data-action="moveRow" data-table="${table}" data-step="-1" aria-label="Sposta su">↑</button><button class="ghost" data-action="moveRow" data-table="${table}" data-step="1" aria-label="Sposta giù">↓</button></span>
  ${used ? `<button class="link" data-action="toggleArchive" data-table="${table}">${row.archived_at ? 'Riattiva' : 'Archivia'}</button>` : `<button class="link" data-action="deleteRow" data-table="${table}">Elimina</button>`}</div>
  ${used && !row.archived_at ? '<p class="dim small" style="margin-top:8px">Se archivi, i movimenti passati restano, ma non lo trovi più tra le scelte quando aggiungi.</p>' : ''}`;

export function accountsScreen() {
  const values = balances();
  return page('Conti', `<div class="columns"><ul class="rows" style="margin:16px 0 24px">${[...state.accounts].sort(byArchived).map(a => `<li class="fold">
      ${fold(a, `${accountIcon(a)}<span class="${a.archived_at ? 'dim' : ''}"><b>${esc(a.name)}</b><span class="dim small">${accountTypeName(a.account_group)}${a.archived_at ? ' · Archiviato' : ''} · ${money(values.get(a.id))}</span></span>`)}
      ${state.view.openId === a.id ? `<div>${edit('account', 'name', 'Nome', text(a.name, 'maxlength="60"'))}
        <div class="grid2">${edit('account', 'account_group', 'Tipo di conto', at => `<select ${at}>${options(ACCOUNT_TYPES, a.account_group)}</select>`)}${colorChoice(a.color, column('account', 'color'))}</div>
        <label class="field">Saldo reale<input data-field="realBalance" inputmode="text" autocomplete="off" value="${amountText(values.get(a.id))}"></label>
        <p class="dim small" style="margin-top:6px">Se lo cambi, la differenza viene registrata come rettifica e non entra nelle analisi.</p>
        ${footer('account', a, accountUsed(a.id))}</div>` : ''}</li>`).join('')}</ul>
    <div class="aside"><h2 class="section">Nuovo conto</h2>
    <form class="card padded" data-form="newAccount"><label class="field" style="margin-top:0">Nome<input id="new-name" maxlength="60" autocomplete="off"></label>
      <div class="grid2"><label class="field">Tipo di conto<select id="new-type">${options(ACCOUNT_TYPES)}</select></label><label class="field">Saldo di oggi<input id="new-balance" inputmode="text" autocomplete="off" placeholder="0"></label></div>
      <button class="main" style="margin-top:16px">Aggiungi conto</button></form></div></div>`);
}

function categoryItem(c) {
  const subs = subcategories(c.id), open = state.view.openId === c.id;
  return `<li class="fold">${fold(c, `${categoryIcon(c)}<span class="${c.archived_at ? 'dim' : ''}"><b>${esc(c.name)}</b><span class="dim small">${c.archived_at ? 'Archiviata' : active(subs).map(s => esc(s.name)).join(', ') || 'Nessuna sottocategoria'}</span></span>`)}
    ${open ? `<div>${edit('category', 'name', 'Nome', text(c.name, 'maxlength="60"'))}
      <div class="grid2">${iconChoice(c.icon, column('category', 'icon'))}${colorChoice(c.color, column('category', 'color'))}</div>
      ${edit('category', 'is_income', 'Si usa per', at => `<select ${at}>${options([['', 'Uscite'], ['1', 'Entrate']], c.is_income ? '1' : '')}</select>`)}
      <p class="label">Sottocategorie</p>
      ${[...subs].sort(byArchived).map(s => `<div class="inline sub-row"><input data-field="subcategory" data-id="${s.id}" aria-label="Nome della sottocategoria" maxlength="60" autocomplete="off" value="${esc(s.name)}"><button class="ghost" data-action="moveRow" data-table="category" data-id="${s.id}" data-step="-1" aria-label="Sposta su">↑</button><button class="ghost" data-action="moveRow" data-table="category" data-id="${s.id}" data-step="1" aria-label="Sposta giù">↓</button><button class="link" data-action="${categoryUsed(s.id) ? 'toggleArchive' : 'deleteRow'}" data-table="category" data-id="${s.id}">${categoryUsed(s.id) ? (s.archived_at ? 'Riattiva' : 'Archivia') : 'Elimina'}</button></div>`).join('')}
      <form class="inline" data-form="newSubcategory"><input id="new-subcategory" maxlength="60" autocomplete="off" aria-label="Nuova sottocategoria" placeholder="Nuova sottocategoria"><button class="ghost">Aggiungi</button></form>
      ${footer('category', c, categoryUsed(c.id))}</div>` : ''}</li>`;
}

export function categoriesScreen() {
  const list = [...mainCategories()].sort(byArchived), section = (title, rows) => rows.length ? `<h2 class="section">${title}</h2><ul class="rows" style="margin-bottom:18px">${rows.map(categoryItem).join('')}</ul>` : '';
  return page('Categorie', `<div style="height:8px"></div><div class="columns"><div>${section('Uscite', list.filter(c => !c.is_income))}${section('Entrate', list.filter(c => c.is_income))}</div>
    <div class="aside"><h2 class="section">Nuova categoria</h2>
    <form class="card padded" data-form="newCategory"><label class="field" style="margin-top:0">Nome<input id="new-name" maxlength="60" autocomplete="off"></label>
      <div class="grid2">${iconChoice('', 'name="new-icon"')}${colorChoice('#0f5a43', 'name="new-color"')}</div>
      <label class="field">Si usa per<select id="new-income">${options([['', 'Uscite'], ['1', 'Entrate']])}</select></label>
      <button class="main" style="margin-top:16px">Aggiungi categoria</button></form></div></div>`);
}

export const describeRecurrence = r => { const [one, many] = UNITS.find(([id]) => id === r.unit); return r.every === 1 ? `Ogni ${one.toLowerCase()}` : `Ogni ${r.every} ${many}`; };

export function recurringScreen() {
  const list = [...state.recurring].sort((a, b) => byArchived(a, b) || a.next_date.localeCompare(b.next_date));
  if (!list.length) return page('Ricorrenti', '<p style="margin-top:12px">Qui trovi abbonamenti, affitto, stipendio e tutto ciò che si ripete. Per aggiungerne uno, tocca + e attiva "Si ripete".</p>');
  const monthly = active(list).map(monthlyAmount), income = sum(monthly.filter(v => v > 0)), spent = -sum(monthly.filter(v => v < 0)), net = sum([income, -spent]);
  return page('Ricorrenti', `<div class="card padded this-month" style="margin-top:16px"><h2>In un mese</h2>
      <div class="flows"><p>Entrate<span class="num plus">${moneyShort(income)}</span></p><p>Uscite<span class="num minus">${moneyShort(spent)}</span></p><p>Differenza<span class="num ${tone(net)}">${moneyShort(net)}</span></p></div>
      <p class="dim small" style="margin-top:10px">Quanto pesano in media ogni mese. Una voce da 120 € all'anno conta 10 € al mese.</p></div>
    <p class="dim" style="margin:10px 4px 16px">Quando arriva il giorno, le confermi dalla Home. Per aggiungerne una, tocca + e attiva "Si ripete".</p>
    <ul class="rows">${list.map(r => {
      const category = categoryById(r.category_id);
      return `<li class="fold">${fold(r, `${categoryIcon(category)}<span class="${r.archived_at ? 'dim' : ''}"><b>${esc(r.title || category?.name)}</b><span class="dim small">${r.archived_at ? 'Terminata' : `${describeRecurrence(r)} · prossima il ${formatDate(r.next_date)}`}${r.archived_at || (r.every === 1 && r.unit === 'Mese') ? '' : ` · ${signed(monthlyAmount(r))} al mese`}</span></span>${amountOf(r.amount)}`)}
        ${state.view.openId === r.id ? `<div>${edit('recurring_transaction', 'title', 'Titolo', text(r.title, 'maxlength="120"'))}
          <div class="grid2">${edit('recurring_transaction', 'amount', 'Importo', text(amountText(Math.abs(r.amount)), 'inputmode="decimal"'))}
          ${edit('recurring_transaction', 'account_id', 'Conto', at => `<select ${at}>${options([...active(state.accounts), ...[accountById(r.account_id)].filter(a => a?.archived_at)].map(a => [a.id, a.name]), r.account_id)}</select>`)}
          ${edit('recurring_transaction', 'every', 'Ogni', text(r.every, 'inputmode="numeric"'))}${edit('recurring_transaction', 'unit', 'Periodo', at => `<select ${at}>${options(UNITS, r.unit)}</select>`)}</div>
          ${edit('recurring_transaction', 'next_date', 'Prossima data', text(r.next_date, `type="date" min="${today()}"`))}
          <div class="actions" style="justify-content:flex-end">${state.transactions.some(t => t.recurring_transaction_id === r.id) ? `<button class="link" data-action="toggleArchive" data-table="recurring_transaction">${r.archived_at ? 'Riattiva' : 'Termina'}</button>` : '<button class="link" data-action="deleteRow" data-table="recurring_transaction">Elimina</button>'}</div></div>` : ''}</li>`;
    }).join('')}</ul>`);
}
