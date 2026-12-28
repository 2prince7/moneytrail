// The lists behind the movements: accounts, categories, recurring transactions.
import { state, active, accountById, categoryById, mainCategories, subcategories, accountUsed, categoryUsed, typeOf, UNITS } from '../state.js';
import { balances, sum, monthlyAmount } from '../figures.js';
import { esc, tone, signed, backTo, money, moneyShort, options, amountText, formatDate, today, whenInput } from '../ui.js';
import { categoryIcon, amountOf } from './movements.js';
import { accountIcon } from './home.js';
import { ICONS, iconLabel, iconSvg, COLORS, TYPE_COLORS, colorName } from '../choices.js';

const byArchived = (a, b) => !!a.archived_at - !!b.archived_at;
const page = (title, content) => `<div class="pad">${backTo('settings', 'Impostazioni')}<h1>${title}</h1>${content}</div>`;
const fold = (row, label) => { const open = state.view.openId === row.id; return `<button data-action="openRow" data-id="${row.id}" aria-expanded="${open}">${label}<svg class="arrow" viewBox="0 0 12 12" aria-hidden="true"><path d="m4.5 2.5 3.5 3.5-3.5 3.5"/></svg></button>`; };
const edit = (table, column, label, control) => `<label class="field">${label}${control(`data-field="row" data-table="${table}" data-column="${column}"`)}</label>`;
const text = (value, extra = '') => attributes => `<input ${attributes} ${extra} autocomplete="off" value="${esc(value)}">`;

// A list that opens on a set of icons or colors. "attributes" go on every option.
const swatch = color => `<i class="swatch" style="background:${esc(color)}"></i>`;
const colorShown = color => `${swatch(color)}<span>${colorName(color) ?? 'Attuale'}</span>`;
const iconShown = name => iconSvg(name) ? `${iconSvg(name)}<span>${iconLabel(name)}</span>` : '<span>Iniziale del nome</span>';
const choice = (label, shown, list, value, attributes) => `<div class="field">${label}<details class="choice"><summary>${shown(value)}</summary><div class="set">${list.map(id =>
  `<label title="${id ? (iconLabel(id) ?? colorName(id)) : 'Iniziale del nome'}"><input type="radio" ${attributes} value="${id}" ${id === (value ?? '') ? 'checked' : ''}><span class="shown">${shown(id)}</span></label>`).join('')}</div></details></div>`;
const colorChoice = (value, attributes, colors = COLORS) => choice('Colore', colorShown, colors.map(([code]) => code), value, attributes);
const iconChoice = (value, attributes) => choice('Icona', iconShown, ['', ...ICONS], value, attributes);
const column = (table, name) => `name="${name}" data-field="row" data-table="${table}" data-column="${name}"`;

// Used rows can only be archived, unused ones can be deleted.
const footer = (table, row, used) => `<div class="actions" style="justify-content:space-between">
  <span class="actions" style="margin:0"><button class="ghost" data-action="moveRow" data-table="${table}" data-step="-1" aria-label="Sposta su">↑</button><button class="ghost" data-action="moveRow" data-table="${table}" data-step="1" aria-label="Sposta giù">↓</button></span>
  ${used ? `<button class="link" data-action="toggleArchive" data-table="${table}">${row.archived_at ? 'Riattiva' : 'Archivia'}</button>` : `<button class="link" data-action="deleteRow" data-table="${table}">Elimina</button>`}</div>
  ${used && !row.archived_at ? '<p class="dim small" style="margin-top:8px">Archiviando, i movimenti registrati restano nelle analisi. La voce non è più selezionabile nei nuovi movimenti.</p>' : ''}`;

const checkbox = (table, name, label, on) => `<label class="check"><input type="checkbox" data-field="row" data-table="${table}" data-column="${name}" ${on ? 'checked' : ''}>${label}</label>`;
const typeOptions = selected => options(state.accountTypes.map(t => [t.id, t.name]), selected);

// Behind the (i) next to "Versamenti indiretti"
const INDIRECT_INFO = `<details class="info"><summary aria-label="Come funzionano i versamenti indiretti"><i class="mark">i</i></summary><div class="small">
  <p>Per conti alimentati dall'esterno, senza trasferimenti da altri tuoi conti. Esempio: fondo pensione con contributi in busta paga.</p>
  <p>A ogni aggiornamento inserisci due dati, presi dall'estratto del fondo:</p>
  <ul><li><b>Valore di oggi:</b> controvalore attuale della posizione.</li><li><b>Totale contributi:</b> somma dei versamenti dall'inizio (quota tua, quota azienda, TFR).</li></ul>
  <p>L'app calcola:</p>
  <ul><li><b>Versamenti del periodo:</b> nuovo totale contributi − totale precedente.</li><li><b>Rendimento:</b> valore di oggi − totale contributi.</li></ul>
  <p>Esempio: valore 1.050 €, contributi 1.000 €, rendimento +50 €.</p>
  <p>Senza il totale contributi viene mostrata solo la crescita, che comprende rendimento e nuovi versamenti.</p>
  <p>Se disattivato, i versamenti sono i trasferimenti registrati verso il conto.</p></div></details>`;

function typeItem(t) {
  const used = state.accounts.filter(a => a.account_type_id === t.id);
  return `<li class="fold">${fold(t, `${swatch(t.color)}<span><b>${esc(t.name)}</b><span class="dim small">${used.map(a => esc(a.name)).join(', ') || 'Nessun conto'}${t.in_net_worth ? '' : ' · Fuori dal patrimonio'}</span></span>`)}
    ${state.view.openId === t.id ? `<div><div class="grid2">${edit('account_type', 'name', 'Nome', text(t.name, 'maxlength="40"'))}${colorChoice(t.color, column('account_type', 'color'), TYPE_COLORS)}</div>
      ${checkbox('account_type', 'in_net_worth', 'Conta nel patrimonio', t.in_net_worth)}
      <p class="dim small" style="margin-top:4px">Se disattivato, i conti di questo tipo sono esclusi da Home, patrimonio, entrate e uscite. Il saldo resta visibile in Analisi &gt; Patrimonio.</p>
      <div class="actions" style="justify-content:space-between"><span class="actions" style="margin:0"><button class="ghost" data-action="moveRow" data-table="account_type" data-step="-1" aria-label="Sposta su">↑</button><button class="ghost" data-action="moveRow" data-table="account_type" data-step="1" aria-label="Sposta giù">↓</button></span>
        ${used.length ? '' : '<button class="link" data-action="deleteRow" data-table="account_type">Elimina</button>'}</div></div>` : ''}</li>`;
}

// Vouchers are on when their value is written, or while waiting for it
const byVouchers = a => a.voucher_value || state.view.vouchersOf === a.id;

export function accountsScreen() {
  const values = balances();
  return page('Conti', `<div class="columns"><div><ul class="rows" style="margin:16px 0 24px">${[...state.accounts].sort(byArchived).map(a => `<li class="fold">
      ${fold(a, `${accountIcon(a)}<span class="${a.archived_at ? 'dim' : ''}"><b>${esc(a.name)}</b><span class="dim small">${esc(typeOf(a)?.name)}${a.archived_at ? ' · Archiviato' : ''} · ${money(values.get(a.id))}</span></span>`)}
      ${state.view.openId === a.id ? `<div>${edit('account', 'name', 'Nome', text(a.name, 'maxlength="60"'))}
        <div class="grid2">${edit('account', 'account_type_id', 'Tipo di conto', at => `<select ${at}>${typeOptions(a.account_type_id)}</select>`)}${colorChoice(a.color, column('account', 'color'))}</div>
        ${checkbox('account', 'tracks_return', 'Segui il rendimento', a.tracks_return)}
        <p class="dim small" style="margin-top:4px">Per investimenti e conti con interessi. Le variazioni di valore sono registrate come rendimento, separate dai versamenti.</p>
        ${a.tracks_return ? `<div class="with-info">${checkbox('account', 'indirect_deposits', 'Versamenti indiretti', a.indirect_deposits)}${INDIRECT_INFO}</div>` : ''}
        ${a.tracks_return ? '' : `<label class="check"><input type="checkbox" data-field="vouchers" ${byVouchers(a) ? 'checked' : ''}>Conto a buoni</label>
        ${byVouchers(a) ? edit('account', 'voucher_value', 'Valore di un buono', text(amountText(a.voucher_value), 'inputmode="decimal" placeholder="es. 8"')) + '<p class="dim small" style="margin-top:6px">In "Paga con due conti" inserisci il numero di buoni invece dell\'importo. Un nuovo valore non modifica i movimenti già registrati.</p>' : ''}`}
        <label class="field">${a.tracks_return ? 'Valore attuale' : 'Saldo reale'}<input data-field="realBalance" inputmode="text" autocomplete="off" value="${amountText(values.get(a.id))}"></label>
        <p class="dim small" style="margin-top:6px">${a.indirect_deposits ? 'La differenza viene registrata come crescita. Per aggiornare anche i contributi: Analisi &gt; Patrimonio, apri il conto e tocca "Aggiorna valore".' : a.tracks_return ? 'La differenza rispetto al valore precedente viene registrata come rendimento.' : 'La differenza viene registrata come rettifica: modifica il patrimonio, ma non entra in entrate e uscite.'}</p>
        ${footer('account', a, accountUsed(a.id))}</div>` : ''}</li>`).join('')}</ul>
    <h2 class="section">Tipi di conto</h2><ul class="rows">${state.accountTypes.map(typeItem).join('')}</ul>
    <form class="inline new-type" data-form="newType"><input id="new-type-name" maxlength="40" autocomplete="off" aria-label="Nuovo tipo di conto" placeholder="Nuovo tipo di conto"><button class="ghost">Aggiungi</button></form></div>
    <div class="aside"><h2 class="section">Nuovo conto</h2>
    <form class="card padded" data-form="newAccount"><label class="field" style="margin-top:0">Nome<input id="new-name" maxlength="60" autocomplete="off"></label>
      <div class="grid2"><label class="field">Tipo di conto<select id="new-type">${typeOptions()}</select></label><label class="field">Saldo di oggi<input id="new-balance" inputmode="text" autocomplete="off" placeholder="0"></label></div>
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

const FIRST_MONTHS = [['-3', '3 mesi prima del pagamento'], ['-2', '2 mesi prima del pagamento'], ['-1', 'Mese prima del pagamento'], ['0', 'Mese del pagamento'], ['1', 'Mese dopo il pagamento'], ['2', '2 mesi dopo il pagamento'], ['3', '3 mesi dopo il pagamento']];
export const describeRecurrence = r => { const [one, many] = UNITS.find(([id]) => id === r.unit); return r.every === 1 ? `Ogni ${one.toLowerCase()}` : `Ogni ${r.every} ${many}`; };

export function recurringScreen() {
  const list = [...state.recurring].sort((a, b) => byArchived(a, b) || a.next_date.localeCompare(b.next_date));
  if (!list.length) return page('Ricorrenti', '<p style="margin-top:12px">Nessuna voce ricorrente. Per crearne una (abbonamento, affitto, stipendio), tocca + e attiva "Si ripete".</p>');
  const monthly = active(list).map(monthlyAmount), income = sum(monthly.filter(v => v > 0)), spent = -sum(monthly.filter(v => v < 0)), net = sum([income, -spent]);
  return page('Ricorrenti', `<div class="card padded this-month" style="margin-top:16px"><h2>In un mese</h2>
      <div class="flows"><p>Entrate<span class="num plus">${moneyShort(income)}</span></p><p>Uscite<span class="num minus">${moneyShort(spent)}</span></p><p>Differenza<span class="num ${tone(net)}">${moneyShort(net)}</span></p></div></div>
    <p class="dim" style="margin:10px 4px 16px">Alla scadenza ogni voce compare in Home e viene registrata solo dopo la conferma. Per crearne una, tocca + e attiva "Si ripete".</p>
    <ul class="rows">${list.map(r => {
      const category = categoryById(r.category_id);
      return `<li class="fold">${fold(r, `${categoryIcon(category)}<span class="${r.archived_at ? 'dim' : ''}"><b>${esc(r.title || category?.name)}</b><span class="dim small">${r.archived_at ? 'Terminata' : `${describeRecurrence(r)} · prossima il ${formatDate(r.next_date)}`}${r.archived_at || (r.every === 1 && r.unit === 'Mese') ? '' : ` · ${signed(monthlyAmount(r))} al mese`}</span></span>${amountOf(r.amount)}`)}
        ${state.view.openId === r.id ? `<div>${edit('recurring_transaction', 'title', 'Titolo', text(r.title, 'maxlength="120"'))}
          <div class="grid2">${edit('recurring_transaction', 'amount', 'Importo', text(amountText(Math.abs(r.amount)), 'inputmode="decimal"'))}
          ${edit('recurring_transaction', 'account_id', 'Conto', at => `<select ${at}>${options([...active(state.accounts), ...[accountById(r.account_id)].filter(a => a?.archived_at)].map(a => [a.id, a.name]), r.account_id)}</select>`)}
          ${edit('recurring_transaction', 'every', 'Ogni', text(r.every, 'inputmode="numeric"'))}${edit('recurring_transaction', 'unit', 'Periodo', at => `<select ${at}>${options(UNITS, r.unit)}</select>`)}</div>
          ${edit('recurring_transaction', 'next_date', 'Prossima data', at => whenInput('date', `${at} min="${today()}"`, r.next_date))}
          ${r.amount < 0 ? edit('recurring_transaction', 'covers_months', 'Mesi coperti da ogni pagamento', text(r.covers_months, 'inputmode="numeric" placeholder="Solo il mese in cui paghi"')) : ''}
          ${r.covers_months ? edit('recurring_transaction', 'covers_from', 'Primo mese coperto', at => `<select ${at}>${options(FIRST_MONTHS, String(r.covers_from ?? 0))}</select>`) : ''}
          <div class="actions" style="justify-content:flex-end">${state.transactions.some(t => t.recurring_transaction_id === r.id) ? `<button class="link" data-action="toggleArchive" data-table="recurring_transaction">${r.archived_at ? 'Riattiva' : 'Termina'}</button>` : '<button class="link" data-action="deleteRow" data-table="recurring_transaction">Elimina</button>'}</div></div>` : ''}</li>`;
    }).join('')}</ul>`);
}
