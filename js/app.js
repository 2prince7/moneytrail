// Entry point: draws the current screen and reacts to taps and edits.
// Every button has data-action="name": the name matches a function in "actions".
import { state, resetView, active, homeParts, KIND_NAMES, accountById, categoryById, mainCategories, subcategories, accountUsed } from './state.js';
import { $, readAmount, amountText, dayKey, dateOf, today, formatDate, money, signed, toast, hideToast, runUndo, whenText } from './ui.js';
import { balances, sum, accountReturn, nextOccurrence, monthsCovered } from './figures.js';
import { TYPE_COLORS } from './choices.js';
import * as db from './db.js';
import * as storage from './storage.js';
import { readSelections, drawSelections } from './slide.js';
import { loginScreen, login } from './screens/login.js';
import { homeScreen } from './screens/home.js';
import { movementsScreen, movementList, filterBar } from './screens/movements.js';
import { entryScreen, shareText, dueText, splitText, splitAmounts, loadedVoucher, voucherAmount, voucherCount, loadText } from './screens/entry.js';
import { analysisScreen, movePeriod, pointAtChart, clearCharts } from './screens/analysis.js';
import { settingsScreen, homeSetupScreen, nameBadge } from './screens/settings.js';
import { accountsScreen, categoriesScreen, recurringScreen } from './screens/manage.js';
import './device.js';

const view = () => state.view;
const DESKTOP = matchMedia('(min-width: 1000px)'); // same width as in css/style.css

// ---------- Rendering ----------
const SCREENS = { home: homeScreen, movements: movementsScreen, entry: entryScreen, analysis: analysisScreen, settings: settingsScreen, accounts: accountsScreen, categories: categoriesScreen, recurring: recurringScreen, homeSetup: homeSetupScreen };
const TABS = [['home', 'Home', '<path d="M4 11l8-7 8 7v9h-5v-6H9v6H4z"/>'], ['movements', 'Movimenti', '<path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01"/>'], ['analysis', 'Analisi', '<path d="M5 20v-7M12 20V4M19 20v-11"/>'],
  ['settings', 'Impostazioni', '<path d="M9.9 5.3L10.1 2.4L13.9 2.4L14.1 5.3L15.3 5.8L17.5 3.9L20.1 6.5L18.2 8.7L18.7 9.9L21.6 10.1L21.6 13.9L18.7 14.1L18.2 15.3L20.1 17.5L17.5 20.1L15.3 18.2L14.1 18.7L13.9 21.6L10.1 21.6L9.9 18.7L8.7 18.2L6.5 20.1L3.9 17.5L5.8 15.3L5.3 14.1L2.4 13.9L2.4 10.1L5.3 9.9L5.8 8.7L3.9 6.5L6.5 3.9L8.7 5.8z"/><circle cx="12" cy="12" r="3"/>'], ['add']];
const INSIDE_SETTINGS = ['accounts', 'categories', 'recurring', 'homeSetup'];
let lastPlace = '';
function render() {
  const { screen } = view(), scroll = screen === lastPlace ? $('#screen').scrollTop : 0, selections = readSelections();
  $('#screen').innerHTML = !state.signedIn ? loginScreen() : SCREENS[screen]();
  $('#screen').scrollTop = scroll;
  lastPlace = screen;
  $('#tabs').hidden = !state.signedIn;
  $('#tabs').classList.toggle('while-adding', screen === 'entry'); // hidden on the phone, to leave room for the form
  const current = INSIDE_SETTINGS.includes(screen) ? 'settings' : screen;
  $('#tabs').innerHTML = '<p class="brand"><img src="icons/icon-192.png" alt="">Moneytrail</p>' + TABS.map(([id, label, icon]) => id === 'add'
    ? '<button class="add" data-action="add" aria-label="Aggiungi un movimento"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg><span>Aggiungi</span></button>'
    : `<button data-action="go" data-id="${id}" ${id === current ? 'aria-current="page"' : ''}><svg viewBox="0 0 24 24" aria-hidden="true">${icon}</svg>${label}</button>`).join('');
  drawSelections(selections);
  $('#splash').hidden = true;
}

// ---------- Deletions with undo ----------
// The row leaves the screen at once, but is deleted from the database
// only when the undo message is gone.
let pending = null;
function flushDelete() {
  if (!pending) return;
  clearTimeout(pending.timer);
  const { commit } = pending;
  pending = null;
  hideToast();
  commit();
}
function removeWithUndo(message, list, rows, table) {
  flushDelete();
  const removed = rows.map(row => { const index = list.indexOf(row); list.splice(index, 1); return { index, row }; });
  pending = { commit: () => db.deleteRows(table, rows.map(row => row.id)), timer: setTimeout(flushDelete, 6000) };
  toast(message, () => {
    clearTimeout(pending?.timer);
    pending = null;
    for (const { index, row } of removed.reverse()) list.splice(index, 0, row);
    render();
  });
}
document.addEventListener('visibilitychange', () => { if (document.hidden) flushDelete(); });

// ---------- Rows ----------
const newId = () => crypto.randomUUID();
const LISTS = { account_type: 'accountTypes', account: 'accounts', category: 'categories', recurring_transaction: 'recurring', transaction: 'transactions', transfer: 'transfers' };
const rowsOf = table => state[LISTS[table]];
const openRow = (table, id = view().openId) => rowsOf(table).find(row => row.id === id);
const reload = () => start(false);

// The transactions of an expense paid with two accounts: vouchers first, then the smaller part. Otherwise just the row.
const splitParts = row => row.split_id ? state.transactions.filter(t => t.split_id === row.split_id).sort((a, b) => !!accountById(b.account_id)?.voucher_value - !!accountById(a.account_id)?.voucher_value || b.amount - a.amount) : [row];

const sameName = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();
const siblings = (table, row) => table === 'category' ? state.categories.filter(c => c.parent_id === row.parent_id) : rowsOf(table);
const nameTaken = (table, row, name) => siblings(table, row).some(other => other.id !== row.id && sameName(other.name, name));

function insertCategory({ name, parent_id = null, is_income = false, color = '#0f5a43', icon = null }) {
  const row = { id: newId(), parent_id, name, is_income, color, icon, sort_order: Math.max(0, ...state.categories.map(c => c.sort_order)) + 1 };
  state.categories.push({ ...row, archived_at: null });
  db.insertRow('category', row);
  return row;
}
// Sets an account to its real balance: the difference becomes an adjustment, outside the analysis.
function adjustBalance(accountId, real) {
  const amount = Math.round((real - (balances().get(accountId) ?? 0)) * 100) / 100;
  if (!amount) return false;
  insertAdjustment(accountId, amount, { is_opening: !accountUsed(accountId) });
  return true;
}
function insertAdjustment(accountId, amount, kind, when = new Date().toISOString()) {
  const row = { id: newId(), account_id: accountId, category_id: null, recurring_transaction_id: null, kind: 'Rettifica', title: null, amount, note: null, is_opening: false, is_contribution: false, ...kind, occurred_at: when };
  state.transactions.unshift(row);
  db.insertRow('transaction', row);
}
// A pension fund: what the new contributions do not explain is the return.
function updatePension(account, value, contributions) {
  const { start, deposits } = accountReturn(account.id, ''), when = new Date().toISOString(), cents = n => Math.round(n * 100) / 100;
  const added = cents(contributions - start - deposits), gain = cents(value - balances().get(account.id) - added);
  if (added) insertAdjustment(account.id, added, { is_contribution: true }, when);
  if (gain) insertAdjustment(account.id, gain, {}, when);
  account.contributions_updated_at = when;
  db.updateRow('account', account.id, { contributions_updated_at: when });
}

// ---------- Adding and editing ----------
const readMonths = text => /^\d{1,3}$/.test(text.trim()) && +text >= 2 && +text <= 120 ? +text : undefined;
const timeOf = date => date.toTimeString().slice(0, 5);
function emptyDraft() {
  const accounts = active(state.accounts), last = accounts.find(a => a.id === storage.readLastAccount()) ?? accounts[0];
  return { type: 'Spesa', amount: '', differs: false, received: '', // differs: another amount arrives
    categoryId: null, title: '', accountId: last?.id, toId: accounts.find(a => a !== last)?.id, date: today(), time: timeOf(new Date()), note: '', repeat: false, every: '1', unit: 'Mese', spread: false, months: '12', coversFrom: '0',
    split: false, firstId: accounts.find(a => a.voucher_value)?.id ?? accounts.find(a => a !== last)?.id, firstAmount: '', vouchers: 1, // paid with two accounts. vouchers null = the first part is written as an amount
    autoTitle: storage.readAuto('autoTitle'), autoTransfer: storage.readAuto('autoTransfer') };
}
function draftFrom(row, transfer) {
  const date = new Date(row.occurred_at), adjustment = row.kind === 'Rettifica';
  const [first, second] = splitParts(row), paid = -first.amount, voucher = accountById(first.account_id)?.voucher_value, count = Math.round(paid / voucher);
  // vouchers of another value: the amount stays the one already registered
  const split = second && { split: true, amount: amountText(sum([paid, -second.amount])), firstId: first.account_id, accountId: second.account_id, firstAmount: amountText(paid), vouchers: voucher && Math.abs(count * voucher - paid) < .005 ? count : null };
  return { ...emptyDraft(), id: row.id, autoTitle: false, autoTransfer: transfer && row.title === transferTitle(row.from_account_id, row.to_account_id), type: transfer ? 'Trasferimento' : row.kind, amount: amountText(adjustment ? row.amount : Math.abs(row.amount)), differs: row.received_amount != null, received: amountText(row.received_amount), categoryId: row.category_id ?? null,
    title: row.title ?? '', accountId: transfer ? row.from_account_id : row.account_id, toId: row.to_account_id, date: dayKey(date), time: timeOf(date), note: row.note ?? '', spread: !!row.covers_months, months: String(row.covers_months ?? 12), coversFrom: String(row.covers_from ?? 0), ...split };
}

// With the option on, the title is written by the app: from the category, or from the accounts of a transfer.
const transferTitle = (fromId, toId) => `Trasferimento saldo da ${accountById(fromId)?.name} a ${accountById(toId)?.name}`;
const autoName = draft => draft.type === 'Trasferimento' ? 'autoTransfer' : 'autoTitle';
function fillTitle() {
  const { draft } = view();
  if (!draft[autoName(draft)]) return;
  if (draft.type !== 'Trasferimento') draft.title = categoryById(draft.categoryId)?.name ?? '';
  else draft.title = draft.accountId && draft.toId ? transferTitle(draft.accountId, draft.toId) : '';
}
function setCategory(id) {
  view().draft.categoryId = id;
  view().openList = view().adding = null;
  fillTitle();
}

function saveEntry() {
  const d = view().draft, transfer = d.type === 'Trasferimento', adjustment = d.type === 'Rettifica';
  const amount = readAmount(d.amount, { negative: adjustment });
  if (!amount) return toast('Scrivi un importo valido');
  if (!d.accountId) return toast('Prima aggiungi un conto nelle Impostazioni');
  if (transfer && (!d.toId || d.toId === d.accountId)) return toast('Scegli due conti diversi');
  const received = transfer && d.differs ? readAmount(d.received) : amount;
  if (!received) return toast('Controlla l\'importo accreditato');
  const split = d.type === 'Spesa' && d.split, { first, rest } = splitAmounts(d);
  if (split && (!d.firstId || d.firstId === d.accountId)) return toast('Scegli due conti diversi');
  if (split && !first) return toast('Scrivi l\'importo pagato con il primo conto');
  if (split && rest < 0) return toast('Il primo conto supera il totale della spesa');
  if (split && !rest) return toast('Il primo conto copre tutta la spesa: disattiva "Paga con due conti"');
  if (!transfer && !adjustment && !d.categoryId) return toast('Scegli una categoria');
  if (!adjustment && !d.title.trim()) { $('#what').focus(); return toast('Inserisci un titolo'); }
  if (!d.date || !d.time) return toast('Controlla data e ora');
  const every = Number(d.every);
  if (d.repeat && !(Number.isInteger(every) && every >= 1 && every <= 99)) return toast('La ripetizione va da 1 a 99');

  const covers = d.type !== 'Spesa' ? null : d.repeat ? monthsCovered({ every, unit: d.unit }) : d.spread ? readMonths(d.months) : null, from = covers && !d.repeat ? +d.coversFrom : 0;
  if (covers === undefined) return toast('I mesi coperti vanno da 2 a 120');

  const [hours, minutes] = d.time.split(':').map(Number), when = dateOf(d.date);
  when.setHours(hours, minutes);
  const common = { title: d.title.trim() || null, note: d.note.trim() || null, occurred_at: when.toISOString() };
  const table = transfer ? 'transfer' : 'transaction', value = d.type === 'Spesa' ? -amount : amount;
  const row = transfer ? { ...common, amount, received_amount: received === amount ? null : received, from_account_id: d.accountId, to_account_id: d.toId }
    : { ...common, amount: value, kind: d.type, account_id: d.accountId, category_id: adjustment ? null : d.categoryId, covers_months: covers, covers_from: from };
  let message = d.type === 'Trasferimento' ? 'Trasferimento salvato' : `${KIND_NAMES[d.type]} salvata`;

  const before = d.id ? splitParts(openRow(table, d.id)) : [];
  if (split) {
    const splitId = before[0]?.split_id ?? newId(), part = (id, account_id, amount) => ({ id, ...row, account_id, amount: -amount, split_id: splitId });
    // a movement already there keeps its row for the same account
    const same = before.find(t => t.account_id === d.accountId) ?? before.find(t => t.account_id !== d.firstId), other = before.find(t => t !== same);
    const parts = [part(other?.id ?? newId(), d.firstId, first), part(same?.id ?? newId(), d.accountId, rest)];
    for (const changed of parts) {
      const old = before.find(t => t.id === changed.id);
      if (old) Object.assign(old, changed); else state.transactions.unshift({ recurring_transaction_id: null, ...changed });
    }
    db.upsertRows(table, parts);
    if (!d.id) storage.writeLastAccount(d.accountId);
  } else if (d.id) {
    if (before[0].split_id) { // back to one account
      row.split_id = null;
      const others = before.filter(t => t.id !== d.id);
      state.transactions = state.transactions.filter(t => !others.includes(t));
      if (others.length) db.deleteRows(table, others.map(t => t.id));
    }
    Object.assign(openRow(table, d.id), row);
    db.updateRow(table, d.id, row);
  } else {
    let recurringId = null, later = false;
    if (d.repeat && !transfer) {
      const recurring = { id: newId(), account_id: d.accountId, category_id: d.categoryId, title: common.title, amount: value, every, unit: d.unit, start_date: d.date, next_date: d.date, covers_months: covers, covers_from: from };
      later = d.date > today(); // the first one is still to come: it will be confirmed on its day
      if (!later) recurring.next_date = nextOccurrence(recurring);
      state.recurring.push({ ...recurring, archived_at: null });
      db.insertRow('recurring_transaction', recurring);
      recurringId = recurring.id;
      message = `Salvata. La prossima è il ${formatDate(recurring.next_date)}`;
    }
    if (!later) {
      const added = { id: newId(), ...row, ...(!transfer && { recurring_transaction_id: recurringId }) };
      rowsOf(table).unshift(added);
      db.insertRow(table, added);
    }
    storage.writeLastAccount(d.accountId);
  }
  Object.assign(view(), { screen: view().back, draft: null, adding: null });
  toast(message);
  render();
}

// ---------- Button actions ----------
// The analysis of one category starts with its subcategories in sight
const filteredCategory = () => { const category = categoryById(view().category); return category?.parent_id ?? category?.id ?? null; };
const actions = {
  undo: runUndo,
  logout() { flushDelete(); db.auth.signOut({ scope: 'local' }); },
  retry() { start(); return false; }, // false = do not redraw now
  go({ id }) {
    const { screen } = view();
    Object.assign(view(), { screen: id, draft: null, adding: null, openId: null });
    if (id === 'movements' && screen !== 'entry') Object.assign(view(), { search: '', filterAccount: '', filterCategory: '', filterMonth: '', filterSpread: false, filtersOpen: false, shown: 60 });
  },
  chooseTheme({ id }) { window.theme.choose(id); },

  // Movements
  add() { Object.assign(view(), { back: view().screen === 'entry' ? 'home' : view().screen, screen: 'entry', draft: emptyDraft() }); if (DESKTOP.matches) setTimeout(() => $('#amount')?.focus()); },
  edit({ id }) {
    const transfer = openRow('transfer', id), row = transfer ?? openRow('transaction', id);
    Object.assign(view(), { back: view().screen, screen: 'entry', draft: draftFrom(row, !!transfer) });
  },
  toggleFilters() { view().filtersOpen = !view().filtersOpen; },
  clearFilters() { if (view().screen === 'analysis') return void Object.assign(view(), { account: '', category: '', openCategory: null, ...(view().category && { flow: 'Spesa' }) }); Object.assign(view(), { search: '', filterAccount: '', filterCategory: '', filterMonth: '', filterSpread: false, shown: 60 }); },
  showMore() { view().shown += 100; },
  showAccount({ id }) { actions.go({ id: 'movements' }); view().filterAccount = id; },
  showCategory({ id }) {
    const { period, at, account, spread } = view();
    actions.go({ id: 'movements' });
    Object.assign(view(), { filterCategory: id, filterAccount: account, filterMonth: { month: at, year: at.slice(0, 4) }[period] ?? '', filterSpread: spread && period !== 'all' });
  },
  deleteMovement() {
    const { draft, back } = view(), table = draft.type === 'Trasferimento' ? 'transfer' : 'transaction';
    removeWithUndo('Movimento eliminato', rowsOf(table), splitParts(openRow(table, draft.id)), table);
    Object.assign(view(), { screen: back, draft: null });
  },

  // Entry screen
  chooseType({ id }) { if (view().draft[autoName(view().draft)]) view().draft.title = ''; Object.assign(view().draft, { type: id, ...(id === 'Trasferimento' && { repeat: false }) }); setCategory(null); },
  pickCategory({ id }) {
    const { categoryId } = view().draft, current = categoryById(categoryId), same = (current?.parent_id ?? current?.id) === id;
    setCategory(same ? categoryId : id);
  },
  stepVouchers({ step }) { const { draft } = view(); draft.vouchers = Math.max(1, draft.vouchers + Number(step)); },
  stepLoad({ step }) { // from an amount that is not a whole number of vouchers, to the nearest one in that direction
    const { draft } = view(), voucher = loadedVoucher(draft), exact = (readAmount(draft.amount) ?? 0) / voucher;
    const count = voucherCount(draft, voucher) || (step > 0 ? Math.floor(exact) : Math.ceil(exact));
    draft.amount = voucherAmount(String(count + Number(step)), voucher);
  },
  pickSubcategory({ id }) { setCategory(id); },
  pickAccount({ id, name }) { Object.assign(view().draft, { [name]: id, ...(name === 'firstId' && { vouchers: 1 }) }); view().openList = null; fillTitle(); },
  openList({ id }) {
    Object.assign(view(), { openList: view().openList === id ? null : id, adding: null });
    if (id === 'filterMonth') view().filterYear = (view().filterMonth || today()).slice(0, 4);
    setTimeout(() => {
      const menu = $('.menu'), chosen = menu?.querySelector('[aria-pressed=true]:not(.foot *)');
      if (chosen) menu.scrollTop = chosen.offsetTop - menu.clientHeight / 2; // a long list opens where the choice is
      menu?.scrollIntoView({ block: 'nearest' });
    });
  },
  moveYear({ step }) { view().filterYear = String(+view().filterYear + Number(step)); },
  pickFilter({ id, column }) {
    Object.assign(view(), { [column]: id, openList: null, shown: 60 });
    if (column === 'category') Object.assign(view(), { flow: categoryById(id)?.is_income ? 'Entrata' : 'Spesa', openCategory: filteredCategory() });
  },
  addCategory({ id }) { view().adding = view().adding === id ? null : id; setTimeout(() => $('#new-category')?.focus()); },
  createCategory() {
    const { draft, adding } = view(), name = $('#new-category').value.trim(), chosen = categoryById(draft.categoryId);
    const main = adding === 'subcategory' ? categoryById(chosen.parent_id ?? chosen.id) : null, list = main ? subcategories(main.id) : mainCategories();
    if (!name) { toast('Scrivi il nome'); return false; }
    const existing = list.find(c => sameName(c.name, name));
    if (existing) { toast(existing.archived_at ? 'Esiste già, ma è archiviata. Riattivala nelle Impostazioni.' : 'Esiste già'); return false; }
    setCategory(insertCategory({ name, parent_id: main?.id, is_income: draft.type === 'Entrata', color: main?.color }).id);
  },

  // Recurring transactions
  advance({ id, add }) {
    flushDelete();
    const recurring = openRow('recurring_transaction', id), date = recurring.next_date;
    recurring.next_date = nextOccurrence(recurring);
    db.advanceRecurring(id, date, !!add).then(reload).then(() => toast(add ? 'Movimento aggiunto' : 'Saltata'), async error => {
      console.error(error);
      recurring.next_date = date;
      render();
      toast('Non salvato. Controlla la connessione e riprova.');
    });
  },

  // Analysis
  // From the trend: a year opens its months, a month opens its categories
  openStep({ id }) {
    const now = today().slice(0, 7), at = id.length === 4 ? `${id}-${view().at.slice(5)}` : id;
    Object.assign(view(), { at: at > now ? now : at, openCategory: filteredCategory() }, id.length === 4 ? { period: 'year' } : { period: 'month', section: 'categories' });
    $('#screen').scrollTop = 0;
  },
  chooseSection({ id }) { Object.assign(view(), { section: id, openCategory: id === 'worth' ? null : filteredCategory(), sourcesOpen: false, adjustmentsOpen: false }); $('#screen').scrollTop = 0; },
  // from the Home or from one month of the trend: always starts from a known period
  openAnalysis({ section, flow = 'Spesa', at = today().slice(0, 7) }) {
    const account = view().screen === 'analysis' ? view().account : '';
    actions.go({ id: 'analysis' });
    Object.assign(view(), { section, flow, at, account, period: 'month', openCategory: null, category: '', filtersOpen: false, spread: false });
    $('#screen').scrollTop = 0;
  },
  choosePeriod({ id }) { Object.assign(view(), { period: id, openCategory: view().section === 'worth' ? null : filteredCategory() }); if (view().at > today().slice(0, 7)) view().at = today().slice(0, 7); },
  movePeriod({ step }) { movePeriod(+step); view().openCategory = null; },
  chooseSpread({ id }) { view().spread = !!id; },
  chooseFlow({ id }) { Object.assign(view(), { flow: id, openCategory: null }); },
  openSources() { Object.assign(view(), { sourcesOpen: !view().sourcesOpen, adjustmentsOpen: false }); },
  openAdjustments() { view().adjustmentsOpen = !view().adjustmentsOpen; },
  openBar({ id }) { view().openCategory = view().openCategory === id ? null : id; },

  // Accounts, categories and recurring transactions
  openRow({ id }) { view().openId = view().openId === id ? null : id; },
  moveRow({ table, step, id }) {
    // moves among the rows shown together, then numbers the whole list again
    const row = openRow(table, id), list = rowsOf(table), group = list.filter(r => !r.archived_at === !row.archived_at && (table !== 'category' || (r.parent_id === row.parent_id && r.is_income === row.is_income)));
    const other = group[group.indexOf(row) + +step];
    if (!other) return;
    const from = list.indexOf(row), to = list.indexOf(other);
    list[from] = other;
    list[to] = row;
    db.saveOrder(table, list);
  },
  toggleArchive({ table, id }) {
    const row = openRow(table, id), before = row.archived_at;
    const set = value => { row.archived_at = value; db.updateRow(table, row.id, { archived_at: value }); };
    set(before ? null : new Date().toISOString());
    toast(before ? 'Riattivato' : table === 'recurring_transaction' ? 'Terminata' : 'Archiviato', () => { set(before); render(); });
  },
  deleteRow({ table, id }) {
    const row = openRow(table, id);
    removeWithUndo(`Eliminato: ${row.name ?? row.title ?? 'voce ricorrente'}`, rowsOf(table), [row], table);
  },
};

// Tapping elsewhere closes the open list. The rest of the form is not redrawn, so the tapped field keeps the focus.
function closeList() {
  if (!view().openList) return;
  view().openList = view().adding = null;
  $('.menu')?.remove();
  $('.chosen[aria-expanded=true]')?.setAttribute('aria-expanded', 'false');
}
document.addEventListener('keydown', event => {
  if (event.key === 'Escape') { closeList(); closeChoices(); }
  if (event.key === 'Enter' && event.target.id === 'new-category') { event.preventDefault(); $('[data-action=createCategory]').click(); }
});

document.addEventListener('click', event => {
  const button = event.target.closest('[data-action]');
  if (!event.target.closest('.menu, .chosen')) closeList();
  if (!button || button.disabled) return;
  const { action, ...data } = button.dataset;
  if (actions[action](data) === false) return;
  render();
});

// The lists of the forms: a tap elsewhere closes them, and once open they come in sight.
const closeChoices = except => document.querySelectorAll('.list[open]').forEach(list => { if (list !== except) list.open = false; });
document.addEventListener('click', event => closeChoices(event.target.closest('.list')));
document.addEventListener('toggle', ({ target }) => {
  if (!target.open || !target.matches('.list')) return;
  const set = target.querySelector('.set'), chosen = set.querySelector(':checked')?.parentElement;
  if (chosen) set.scrollTop = chosen.offsetTop - set.clientHeight / 2;
  set.scrollIntoView({ block: 'nearest' });
}, true);

// On the computer the calendar opens from the whole field, not only from its small icon.
document.addEventListener('click', ({ target }) => { if (target.closest('.when')) try { target.showPicker(); } catch { /* not available: the field still works */ } });

// ---------- Edited fields ----------
// Saved as soon as you leave the field. An invalid value is reverted.
const READ = { // text of the field → value of the column. undefined = not valid
  amount: (text, row) => { const value = readAmount(text); return value ? (row.amount < 0 ? -value : value) : undefined; },
  voucher_value: text => { if (!text) return null; const value = readAmount(text); return value > 0 && value < 10000 ? value : undefined; },
  every: text => /^[1-9]\d?$/.test(text) ? +text : undefined,
  next_date: text => text || undefined,
  is_income: text => !!text,
  in_net_worth: (text, row, input) => input.checked,
  tracks_return: (text, row, input) => input.checked,
  indirect_deposits: (text, row, input) => input.checked,
  icon: text => text || null,
  title: text => text || undefined,
  name: text => text || undefined,
};

let homeSaves = Promise.resolve(); // one after the other, so the last tap wins
const fields = {
  async userName(input) {
    const before = state.userName, name = input.value.trim();
    const show = value => { state.userName = value; if ($('#shown-as')) { $('#shown-as').value = value; $('#name-badge').innerHTML = nameBadge(value); } };
    show(name);
    try { await db.saveUserName(name); } catch (error) {
      console.error(error);
      show(before);
      toast('Nome non salvato. Controlla la connessione e riprova.');
    }
  },
  homePart(input) {
    const { part } = input.dataset, on = input.checked;
    state.home[part] = on;
    homeSaves = homeSaves.then(() => db.saveHome(state.home)).catch(error => {
      console.error(error);
      state.home[part] = !on;
      if (view().screen !== 'entry') render();
      toast('Modifica non salvata. Controlla la connessione e riprova.');
    });
  },
  row(input) {
    const { table, column } = input.dataset, row = openRow(table), text = input.value.trim(), value = READ[column] ? READ[column](text, row, input) : text;
    if (value === undefined) { toast('Valore non valido'); return render(); }
    if (column === 'name' && nameTaken(table, row, value)) { toast('Questo nome esiste già'); return render(); }
    const changes = { [column]: value };
    if (column === 'tracks_return' && value) changes.voucher_value = null;
    if (column === 'next_date') changes.start_date = value; // the following dates are counted from the new one
    if (column === 'every' || column === 'unit') Object.assign(changes, { start_date: row.next_date, covers_months: row.amount < 0 ? monthsCovered({ ...row, ...changes }) : null, covers_from: 0 });
    if (table === 'category' && (column === 'color' || column === 'is_income'))
      for (const sub of subcategories(row.id)) { sub[column] = value; db.updateRow('category', sub.id, { [column]: value }); }
    Object.assign(row, changes);
    db.updateRow(table, row.id, changes);
    render();
  },
  vouchers(input) { // on: the account becomes one of vouchers when the value is written
    const row = openRow('account');
    view().vouchersOf = input.checked ? row.id : null;
    if (!input.checked && row.voucher_value) { row.voucher_value = null; db.updateRow('account', row.id, { voucher_value: null }); }
    render();
    if (input.checked) $('[data-column=voucher_value]').focus();
  },
  subcategory(input) {
    const row = categoryById(input.dataset.id), name = input.value.trim();
    if (!name || nameTaken('category', row, name)) { toast(name ? 'Questo nome esiste già' : 'Il nome non può essere vuoto'); return render(); }
    row.name = name;
    db.updateRow('category', row.id, { name });
    render();
  },
  realBalance(input) {
    const real = readAmount(input.value, { negative: true });
    if (real === undefined) toast('Scrivi un importo valido');
    else if (adjustBalance(view().openId, real)) toast('Saldo aggiornato');
    render();
  },
};

document.addEventListener('change', event => {
  const { target } = event;
  const choice = target.closest('.choice');
  if (choice) { // a list shows what was picked and closes
    choice.querySelector('summary').innerHTML = target.nextElementSibling.innerHTML;
    choice.open = false;
  }
  if (target.dataset.draft) editDraft(target, true);
  else fields[target.dataset.field]?.(target);
});
document.addEventListener('input', event => {
  const { target } = event;
  if (target.closest('.when')) target.previousElementSibling.textContent = whenText(target.type, target.value);
  if (target.dataset.draft) return editDraft(target, false);
  if (target.id !== 'search') return;
  Object.assign(view(), { search: target.value, shown: 60 });
  $('#movement-list').innerHTML = movementList();
  $('#filter-bar').innerHTML = filterBar();
});

// The entry form is copied into the draft while you type, so redrawing never loses anything.
function editDraft(input, finished) {
  const { draft } = view(), name = input.dataset.draft;
  draft[name] = input.type === 'checkbox' ? input.checked : input.value;
  if (name === 'title' && draft[autoName(draft)]) { // written by hand: this time it is not filled
    draft[autoName(draft)] = false;
    $('#auto-title').checked = false;
  }
  if ($('#load')) {
    const voucher = loadedVoucher(draft);
    if (name === 'count') $('#amount').value = draft.amount = voucherAmount(input.value.trim(), voucher);
    if (name === 'amount') $('#count').value = voucherCount(draft, voucher) || '';
    $('#load').textContent = loadText(draft);
  }
  if ($('#split')) { $('#split').textContent = splitText(draft); $('#rest').textContent = money(Math.max(0, splitAmounts(draft).rest)); }
  if ($('#share')) $('#share').textContent = shareText(draft);
  if ($('#due')) $('#due').textContent = dueText(draft);
  if (!finished) return;
  if (name === 'split' && draft.split) {
    draft.repeat = false;
    if (draft.firstId === draft.accountId) draft.accountId = active(state.accounts).find(a => a.id !== draft.firstId)?.id;
  }
  if (name === autoName(draft)) {
    if (!draft.id) storage.writeAuto(name, draft[name]);
    draft.title = ''; // switched off, the title written by the app goes away
    fillTitle();
    return render();
  }
  if (name === 'differs') { render(); return $('[data-draft=received]')?.focus(); }
  if (['repeat', 'spread', 'split'].includes(name) || (name === 'date' && (draft.repeat || draft.spread))) return render();
  // a title already used brings back its category
  if (name === 'title' && !draft.id && !draft.categoryId && draft.type !== 'Trasferimento') {
    const before = state.transactions.find(t => t.kind === draft.type && t.title && sameName(t.title, draft.title) && !categoryById(t.category_id)?.archived_at);
    if (before) { draft.categoryId = before.category_id; render(); }
  }
}

// The charts follow the finger or the mouse.
for (const type of ['pointerdown', 'pointermove'])
  document.addEventListener(type, event => {
    const chart = event.target.closest?.('.chart');
    clearCharts(chart);
    if (chart) pointAtChart(event);
  });
document.documentElement.addEventListener('pointerleave', event => { if (event.pointerType === 'mouse') clearCharts(); });

// ---------- Forms ----------
const forms = {
  login,
  entry: saveEntry,
  newAccount(form) {
    const name = $('#new-item').value.trim(), text = $('#new-balance').value.trim(), balance = text ? readAmount(text, { negative: true }) : 0;
    if (!name) return toast('Scrivi il nome del conto');
    if (nameTaken('account', {}, name)) return toast('Questo conto esiste già');
    if (balance === undefined) return toast('Controlla il saldo');
    const type = form.elements['new-type']?.value;
    if (!type) return toast('Prima aggiungi un tipo di conto');
    const row = { id: newId(), name, account_type_id: type, tracks_return: false, indirect_deposits: false, contributions_updated_at: null, color: '#0f5a43', sort_order: Math.max(0, ...state.accounts.map(a => a.sort_order)) + 1 };
    state.accounts.push({ ...row, archived_at: null });
    db.insertRow('account', row);
    adjustBalance(row.id, balance);
    toast(`${name} aggiunto`);
    render();
  },
  newType() {
    const name = $('#new-type-text').value.trim();
    if (!name) return toast('Scrivi il nome del tipo di conto');
    if (nameTaken('account_type', {}, name)) return toast('Questo tipo esiste già');
    // used by the chart of the net worth
    const color = TYPE_COLORS.map(([code]) => code).find(code => !state.accountTypes.some(t => t.color === code)) ?? TYPE_COLORS[0][0];
    const row = { id: newId(), name, color, in_net_worth: true, sort_order: Math.max(0, ...state.accountTypes.map(t => t.sort_order)) + 1 };
    state.accountTypes.push(row);
    db.insertRow('account_type', { ...row });
    toast(`${name} aggiunto`);
    render();
  },
  // The value seen today at the bank or on the statement: what deposits do not explain is the return.
  updateValue() {
    const id = view().filterAccount, value = readAmount($('#new-value').value), first = !accountUsed(id);
    if (value === undefined) return toast('Scrivi un importo valido');
    if ($('#new-contributions')?.value.trim()) {
      const contributions = readAmount($('#new-contributions').value);
      if (contributions === undefined) return toast('Controlla il totale dei contributi');
      updatePension(accountById(id), value, contributions);
      toast(`Aggiornato. Rendimento totale: ${signed(accountReturn(id, '').gain)}`);
      return render();
    }
    const difference = Math.round((value - balances().get(id)) * 100) / 100;
    if (!adjustBalance(id, value)) return toast('Il valore è già questo');
    toast(first ? 'Valore iniziale salvato' : `${accountById(id).indirect_deposits ? 'Crescita registrata' : 'Rendimento registrato'}: ${signed(difference)}`);
    render();
  },
  newCategory(form) {
    const name = $('#new-item').value.trim();
    if (!name) return toast('Scrivi il nome della categoria');
    if (nameTaken('category', { parent_id: null }, name)) return toast('Questa categoria esiste già');
    insertCategory({ name, icon: form.elements['new-icon'].value || null, color: form.elements['new-color'].value, is_income: !!form.elements['new-income'].value });
    toast(`${name} aggiunta`);
    render();
  },
  newSubcategory() {
    const main = categoryById(view().openId), name = $('#new-subcategory').value.trim();
    if (!name) return toast('Scrivi il nome della sottocategoria');
    if (nameTaken('category', { parent_id: main.id }, name)) return toast('Questa sottocategoria esiste già');
    insertCategory({ name, parent_id: main.id, is_income: main.is_income, color: main.color });
    render();
  },
};
document.addEventListener('submit', event => {
  event.preventDefault();
  forms[event.target.dataset.form]?.(event.target);
});

// ---------- Startup ----------
const cacheData = () => {
  const { userId, accountTypes, accounts, categories, recurring, transactions, transfers } = state;
  storage.writeCache({ userId, accountTypes, accounts, categories, recurring, transactions, transfers });
};
db.onAllSaved(() => { if (!pending) cacheData(); });

const failAfter = ms => new Promise((_, fail) => setTimeout(fail, ms, new Error('Slow connection')));

// If the signal is missing or too slow, the copy on the phone is used instead.
async function load() {
  const saved = storage.readCache(), copy = saved?.userId === state.userId && saved.accountTypes ? saved : null, download = db.loadAll();
  try {
    Object.assign(state, await (copy ? Promise.race([download, failAfter(10000)]) : download));
    cacheData();
  } catch (error) {
    download.catch(() => {});
    if (!copy) throw error;
    Object.assign(state, copy);
    setTimeout(() => toast('Senza connessione: vedi gli ultimi dati salvati'));
  }
}
async function start(splash = true) {
  if (splash) { $('#tabs').hidden = true; $('#splash').hidden = false; }
  try {
    await load();
    render();
  } catch (error) {
    console.error(error);
    $('#splash').hidden = true;
    $('#screen').innerHTML = `<div class="pad"><h1>Dati non disponibili</h1><p style="margin:12px 0 18px">Non riesco a leggere i tuoi dati. Controlla la connessione e riprova.</p><button class="main" data-action="retry">Riprova</button></div>`;
  }
}

// When a save fails, reload from the database, so the screen always shows what is really saved.
db.onSaveError(async error => {
  console.error(error);
  await start();
  toast('Modifica non salvata. Controlla la connessione e riprova.');
});

db.auth.onAuthStateChange((event, session) => {
  const user = session?.user ?? (event === 'SIGNED_OUT' ? null : db.storedUser()), userId = user?.id ?? null;
  if (userId === state.userId && event !== 'INITIAL_SESSION') return; // e.g. automatic token refresh
  Object.assign(state, { userId, email: user?.email ?? '', userName: user?.user_metadata?.name ?? '', home: homeParts(user?.user_metadata?.home), signedIn: !!userId, accountTypes: [], accounts: [], categories: [], recurring: [], transactions: [], transfers: [] });
  resetView();
  // outside the callback: supabase-js does not accept other calls inside it
  if (userId) setTimeout(start);
  else {
    if (event === 'SIGNED_OUT') { storage.writeCache(null); storage.writeLastAccount(null); }
    render();
  }
});

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(error => console.error(error));
