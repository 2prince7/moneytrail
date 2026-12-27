// The lists behind the movements: accounts, categories, recurring transactions, and the import.
import { state, active, accountById, categoryById, mainCategories, subcategories, accountUsed, categoryUsed, GROUPS, UNITS } from '../state.js';
import { balances } from '../figures.js';
import { esc, backTo, money, options, plural, amountText, formatDate, today } from '../ui.js';
import { categoryIcon } from './movements.js';

const byArchived = (a, b) => !!a.archived_at - !!b.archived_at;
const page = (title, content) => `<div class="pad">${backTo('settings', 'Impostazioni')}<h1>${title}</h1>${content}</div>`;
const fold = (row, label) => { const open = state.view.openId === row.id; return `<button data-action="openRow" data-id="${row.id}" aria-expanded="${open}">${label}<span aria-hidden="true">${open ? '⌃' : '›'}</span></button>`; };
const edit = (table, column, label, control) => `<label class="field">${label}${control(`data-field="row" data-table="${table}" data-column="${column}"`)}</label>`;
const text = (value, extra = '') => attributes => `<input ${attributes} ${extra} autocomplete="off" value="${esc(value)}">`;

// Used rows can only be archived, unused ones can be deleted.
const footer = (table, row, used) => `<div class="actions" style="justify-content:space-between">
  <span class="actions" style="margin:0"><button class="ghost" data-action="moveRow" data-table="${table}" data-step="-1" aria-label="Sposta su">↑</button><button class="ghost" data-action="moveRow" data-table="${table}" data-step="1" aria-label="Sposta giù">↓</button></span>
  ${used ? `<button class="link" data-action="toggleArchive" data-table="${table}">${row.archived_at ? 'Riattiva' : 'Archivia'}</button>` : `<button class="link" data-action="deleteRow" data-table="${table}">Elimina</button>`}</div>
  ${used && !row.archived_at ? '<p class="dim small" style="margin-top:8px">Se archivi, i movimenti passati restano, ma non lo trovi più tra le scelte quando aggiungi.</p>' : ''}`;

export function accountsScreen() {
  const values = balances();
  return page('Conti', `<ul class="rows" style="margin:16px 0 24px">${[...state.accounts].sort(byArchived).map(a => `<li class="fold">
      ${fold(a, `<span class="icon emoji" style="--group:${esc(a.color)}" aria-hidden="true">${esc([...a.name][0].toUpperCase())}</span><span class="${a.archived_at ? 'dim' : ''}"><b>${esc(a.name)}</b><span class="dim small">${a.account_group}${a.archived_at ? ' · Archiviato' : ''} · ${money(values.get(a.id))}</span></span>`)}
      ${state.view.openId === a.id ? `<div>${edit('account', 'name', 'Nome', text(a.name, 'maxlength="60"'))}
        <div class="grid2">${edit('account', 'account_group', 'Gruppo', at => `<select ${at}>${options(GROUPS.map(g => [g, g]), a.account_group)}</select>`)}${edit('account', 'color', 'Colore', text(a.color, 'type="color"'))}</div>
        <label class="field">Saldo reale<input data-field="realBalance" inputmode="text" autocomplete="off" value="${amountText(values.get(a.id))}"></label>
        <p class="dim small" style="margin-top:6px">Se lo cambi, la differenza viene registrata come rettifica e non entra nelle analisi.</p>
        ${footer('account', a, accountUsed(a.id))}</div>` : ''}</li>`).join('')}</ul>
    <h2 class="section">Nuovo conto</h2>
    <form class="card padded" data-form="newAccount"><label class="field" style="margin-top:0">Nome<input id="new-name" maxlength="60" autocomplete="off"></label>
      <div class="grid2"><label class="field">Gruppo<select id="new-group">${options(GROUPS.map(g => [g, g]))}</select></label><label class="field">Saldo di oggi<input id="new-balance" inputmode="text" autocomplete="off" placeholder="0"></label></div>
      <button class="main" style="margin-top:16px">Aggiungi conto</button></form>`);
}

function categoryItem(c) {
  const subs = subcategories(c.id), open = state.view.openId === c.id;
  return `<li class="fold">${fold(c, `${categoryIcon(c)}<span class="${c.archived_at ? 'dim' : ''}"><b>${esc(c.name)}</b><span class="dim small">${c.archived_at ? 'Archiviata' : active(subs).map(s => esc(s.name)).join(', ') || 'Nessuna sottocategoria'}</span></span>`)}
    ${open ? `<div>${edit('category', 'name', 'Nome', text(c.name, 'maxlength="60"'))}
      <div class="grid2">${edit('category', 'icon', 'Icona (emoji)', text(c.icon, 'maxlength="8"'))}${edit('category', 'color', 'Colore', text(c.color, 'type="color"'))}</div>
      ${edit('category', 'is_income', 'Si usa per', at => `<select ${at}>${options([['', 'Spese'], ['1', 'Entrate']], c.is_income ? '1' : '')}</select>`)}
      <p class="label">Sottocategorie</p>
      ${[...subs].sort(byArchived).map(s => `<div class="inline"><input data-field="subcategory" data-id="${s.id}" aria-label="Nome della sottocategoria" maxlength="60" autocomplete="off" value="${esc(s.name)}"><button class="link" data-action="${categoryUsed(s.id) ? 'toggleArchive' : 'deleteRow'}" data-table="category" data-id="${s.id}">${categoryUsed(s.id) ? (s.archived_at ? 'Riattiva' : 'Archivia') : 'Elimina'}</button></div>`).join('')}
      <form class="inline" data-form="newSubcategory"><input id="new-subcategory" maxlength="60" autocomplete="off" aria-label="Nuova sottocategoria" placeholder="Nuova sottocategoria"><button class="ghost">Aggiungi</button></form>
      ${footer('category', c, categoryUsed(c.id))}</div>` : ''}</li>`;
}

export function categoriesScreen() {
  const list = [...mainCategories()].sort(byArchived), section = (title, rows) => rows.length ? `<h2 class="section">${title}</h2><ul class="rows" style="margin-bottom:18px">${rows.map(categoryItem).join('')}</ul>` : '';
  return page('Categorie', `<div style="height:8px"></div>${section('Spese', list.filter(c => !c.is_income))}${section('Entrate', list.filter(c => c.is_income))}
    <h2 class="section">Nuova categoria</h2>
    <form class="card padded" data-form="newCategory"><label class="field" style="margin-top:0">Nome<input id="new-name" maxlength="60" autocomplete="off"></label>
      <div class="grid2"><label class="field">Icona (emoji)<input id="new-icon" maxlength="8" autocomplete="off" placeholder="🐶"></label><label class="field">Colore<input id="new-color" type="color" value="#0f5a43"></label></div>
      <label class="field">Si usa per<select id="new-income">${options([['', 'Spese'], ['1', 'Entrate']])}</select></label>
      <button class="main" style="margin-top:16px">Aggiungi categoria</button></form>`);
}

export const describeRecurrence = r => { const [one, many] = UNITS.find(([id]) => id === r.unit); return r.every === 1 ? `Ogni ${one.toLowerCase()}` : `Ogni ${r.every} ${many}`; };

export function recurringScreen() {
  const list = [...state.recurring].sort((a, b) => byArchived(a, b) || a.next_date.localeCompare(b.next_date));
  if (!list.length) return page('Ricorrenti', '<p style="margin-top:12px">Qui trovi abbonamenti, affitto, stipendio e tutto ciò che si ripete. Per aggiungerne uno, tocca + e attiva "Si ripete".</p>');
  return page('Ricorrenti', `<p class="dim" style="margin:10px 4px 16px">Quando arriva il giorno, le confermi dalla Home. Per aggiungerne una, tocca + e attiva "Si ripete".</p>
    <ul class="rows">${list.map(r => {
      const category = categoryById(r.category_id);
      return `<li class="fold">${fold(r, `${categoryIcon(category)}<span class="${r.archived_at ? 'dim' : ''}"><b>${esc(r.title || category?.name)}</b><span class="dim small">${r.archived_at ? 'Terminata' : `${describeRecurrence(r)} · prossima il ${formatDate(r.next_date)}`} · ${money(r.amount)}</span></span>`)}
        ${state.view.openId === r.id ? `<div>${edit('recurring_transaction', 'title', 'Titolo', text(r.title, 'maxlength="120"'))}
          <div class="grid2">${edit('recurring_transaction', 'amount', 'Importo', text(amountText(Math.abs(r.amount)), 'inputmode="decimal"'))}
          ${edit('recurring_transaction', 'account_id', 'Conto', at => `<select ${at}>${options([...active(state.accounts), ...[accountById(r.account_id)].filter(a => a?.archived_at)].map(a => [a.id, a.name]), r.account_id)}</select>`)}
          ${edit('recurring_transaction', 'every', 'Ogni', text(r.every, 'inputmode="numeric"'))}${edit('recurring_transaction', 'unit', 'Periodo', at => `<select ${at}>${options(UNITS, r.unit)}</select>`)}</div>
          ${edit('recurring_transaction', 'next_date', 'Prossima data', text(r.next_date, `type="date" min="${today()}"`))}
          <div class="actions" style="justify-content:flex-end">${state.transactions.some(t => t.recurring_transaction_id === r.id) ? `<button class="link" data-action="toggleArchive" data-table="recurring_transaction">${r.archived_at ? 'Riattiva' : 'Termina'}</button>` : '<button class="link" data-action="deleteRow" data-table="recurring_transaction">Elimina</button>'}</div></div>` : ''}</li>`;
    }).join('')}</ul>`);
}

export function importScreen() {
  const { importing } = state.view;
  if (importing?.progress !== undefined) return page('Importa', `<div class="card padded" style="margin-top:16px" role="status"><b>Importazione in corso</b><p class="dim" style="margin-top:6px"><span id="import-progress">${importing.progress}</span> di ${importing.total} movimenti. Non chiudere l'app.</p></div>`);
  if (importing) {
    const { plan } = importing, line = (label, value) => `<li><span>${label}</span><span class="num">${value}</span></li>`;
    return page('Importa', `<p class="dim" style="margin:10px 4px 14px">Controlla prima di salvare. Il patrimonio deve essere uguale a quello che vedi in Cashew.</p>
      <ul class="rows">${line('Patrimonio nel file', money(plan.total))}${line('Spese ed entrate', plan.transactions.filter(t => t.kind !== 'Rettifica').length)}${line('Trasferimenti', plan.transfers.length)}${line('Rettifiche di saldo', plan.transactions.filter(t => t.kind === 'Rettifica').length)}
        ${line('Conti nuovi', plan.accounts.length)}${line('Categorie e sottocategorie nuove', plan.categories.length)}${line('Ricorrenti nuove', plan.recurring.length)}</ul>
      ${plan.loneTransfers ? `<p class="dim small" style="margin:12px 4px 0">${plural(plan.loneTransfers, 'trasferimento ha', 'trasferimenti hanno')} solo una delle due metà nel file: diventa una rettifica, così i saldi restano giusti.</p>` : ''}
      ${plan.unusedCategories.length ? `<p class="dim small" style="margin:12px 4px 0">Le categorie di esempio che non usi verranno tolte.</p>` : ''}
      <button class="main" style="margin-top:18px" data-action="runImport">Importa</button><p class="apart"><button class="link" data-action="cancelImport">Annulla</button></p>`);
  }
  return page('Importa', `<p style="margin:12px 4px 16px">Porta qui tutto lo storico di Cashew. Su Google Drive apri la cartella Cashew, scarica il file <b style="font-weight:650">outbox.csv</b> e poi sceglilo qui. Prima di salvare vedrai un riepilogo.</p>
    <label class="field">File CSV<input type="file" id="import-file" accept=".csv,text/csv" data-field="importFile" style="padding-top:11px"></label>
    <p class="dim small" style="margin:14px 4px 0">Puoi ripeterlo quando vuoi: i movimenti già importati vengono aggiornati, non duplicati. Se ne hai modificato uno qui, torna com'era in Cashew.</p>`);
}
