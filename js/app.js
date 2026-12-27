// Entry point: draws the current screen and reacts to taps and edits.
// Every button has data-action="name": the name matches a function in "actions".
import { state, resetView, active, accountById, categoryById, mainCategories, subcategories } from './state.js';
import { $, readAmount, amountText, dayKey, dateOf, today, formatDate, toast, hideToast, runUndo } from './ui.js';
import { balances, nextOccurrence } from './figures.js';
import * as db from './db.js';
import * as storage from './storage.js';
import { planImport } from './cashew.js';
import { loginScreen, login } from './screens/login.js';
import { homeScreen } from './screens/home.js';
import { movementsScreen, movementList } from './screens/movements.js';
import { entryScreen } from './screens/entry.js';
import { analysisScreen, movePeriod, pointAtChart } from './screens/analysis.js';
import { settingsScreen } from './screens/settings.js';
import { accountsScreen, categoriesScreen, recurringScreen, importScreen } from './screens/manage.js';

const view = () => state.view;

// ---------- Rendering ----------
const SCREENS = { home: homeScreen, movements: movementsScreen, entry: entryScreen, analysis: analysisScreen, settings: settingsScreen, accounts: accountsScreen, categories: categoriesScreen, recurring: recurringScreen, import: importScreen };
const TABS = [['home', 'Home', '<path d="M4 11l8-7 8 7v9h-5v-6H9v6H4z"/>'], ['movements', 'Movimenti', '<path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01"/>'], ['add'], ['analysis', 'Analisi', '<path d="M5 20v-7M12 20V4M19 20v-11"/>'],
  ['settings', 'Impostazioni', '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>']];
const INSIDE_SETTINGS = ['accounts', 'categories', 'recurring', 'import'];
let lastPlace = '';
function render() {
  const { screen } = view(), scroll = screen === lastPlace ? $('#screen').scrollTop : 0;
  $('#screen').innerHTML = !state.signedIn ? loginScreen() : SCREENS[screen]();
  $('#screen').scrollTop = scroll;
  lastPlace = screen;
  $('#tabs').hidden = !state.signedIn || screen === 'entry';
  const current = INSIDE_SETTINGS.includes(screen) ? 'settings' : screen;
  $('#tabs').innerHTML = TABS.map(([id, label, icon]) => id === 'add'
    ? '<button class="add" data-action="add" aria-label="Aggiungi un movimento"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg></button>'
    : `<button data-action="go" data-id="${id}" ${id === current ? 'aria-current="page"' : ''}><svg viewBox="0 0 24 24" aria-hidden="true">${icon}</svg>${label}</button>`).join('');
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
function removeWithUndo(message, list, row, table) {
  flushDelete();
  const index = list.indexOf(row);
  list.splice(index, 1);
  pending = { commit: () => db.deleteRow(table, row.id), timer: setTimeout(flushDelete, 6000) };
  toast(message, () => {
    clearTimeout(pending?.timer);
    pending = null;
    list.splice(index, 0, row);
    render();
  });
}
document.addEventListener('visibilitychange', () => { if (document.hidden) flushDelete(); });

// ---------- Rows ----------
const newId = () => crypto.randomUUID();
const LISTS = { account: 'accounts', category: 'categories', recurring_transaction: 'recurring', transaction: 'transactions', transfer: 'transfers' };
const rowsOf = table => state[LISTS[table]];
const openRow = (table, id = view().openId) => rowsOf(table).find(row => row.id === id);
const reload = () => start(false);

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
  const row = { id: newId(), account_id: accountId, category_id: null, recurring_transaction_id: null, kind: 'Rettifica', title: null, amount, note: null, occurred_at: new Date().toISOString() };
  state.transactions.unshift(row);
  db.insertRow('transaction', row);
  return true;
}

// ---------- Adding and editing ----------
const timeOf = date => date.toTimeString().slice(0, 5);
function emptyDraft() {
  const accounts = active(state.accounts), last = accounts.find(a => a.id === storage.readLastAccount()) ?? accounts[0];
  return { type: 'Spesa', amount: '', received: '', categoryId: null, title: '', accountId: last?.id, toId: accounts.find(a => a !== last)?.id, date: today(), time: timeOf(new Date()), note: '', repeat: false, every: '1', unit: 'Mese' };
}
function draftFrom(row, transfer) {
  const date = new Date(row.occurred_at), adjustment = row.kind === 'Rettifica';
  return { ...emptyDraft(), id: row.id, type: transfer ? 'Trasferimento' : row.kind, amount: amountText(adjustment ? row.amount : Math.abs(row.amount)), received: amountText(row.received_amount), categoryId: row.category_id ?? null,
    title: row.title ?? '', accountId: transfer ? row.from_account_id : row.account_id, toId: row.to_account_id, date: dayKey(date), time: timeOf(date), note: row.note ?? '' };
}

function saveEntry() {
  const d = view().draft, transfer = d.type === 'Trasferimento', adjustment = d.type === 'Rettifica';
  const amount = readAmount(d.amount, { negative: adjustment });
  if (!amount) return toast('Scrivi un importo valido');
  if (!d.accountId) return toast('Prima aggiungi un conto nelle Impostazioni');
  if (transfer && (!d.toId || d.toId === d.accountId)) return toast('Scegli due conti diversi');
  const received = transfer && d.received.trim() ? readAmount(d.received) : amount;
  if (!received) return toast('Controlla l\'importo arrivato');
  if (!transfer && !adjustment && !d.categoryId) return toast('Scegli una categoria');
  if (!d.date || !d.time) return toast('Controlla data e ora');
  const every = Number(d.every);
  if (d.repeat && !(Number.isInteger(every) && every >= 1 && every <= 99)) return toast('La ripetizione va da 1 a 99');

  const [hours, minutes] = d.time.split(':').map(Number), when = dateOf(d.date);
  when.setHours(hours, minutes);
  const common = { title: d.title.trim() || null, note: d.note.trim() || null, occurred_at: when.toISOString() };
  const table = transfer ? 'transfer' : 'transaction', value = d.type === 'Spesa' ? -amount : amount;
  const row = transfer ? { ...common, amount, received_amount: received === amount ? null : received, from_account_id: d.accountId, to_account_id: d.toId }
    : { ...common, amount: value, kind: d.type, account_id: d.accountId, category_id: adjustment ? null : d.categoryId };
  let message = d.type === 'Trasferimento' ? 'Trasferimento salvato' : `${d.type} salvata`;

  if (d.id) {
    Object.assign(openRow(table, d.id), row);
    db.updateRow(table, d.id, row);
  } else {
    let recurringId = null, later = false;
    if (d.repeat && !transfer) {
      const recurring = { id: newId(), account_id: d.accountId, category_id: d.categoryId, title: common.title, amount: value, every, unit: d.unit, start_date: d.date, next_date: d.date };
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
const actions = {
  undo: runUndo,
  logout() { flushDelete(); db.auth.signOut({ scope: 'local' }); },
  retry() { start(); return false; }, // false = do not redraw now
  go({ id }) {
    const { screen } = view();
    Object.assign(view(), { screen: id, draft: null, adding: null, openId: null, importing: null });
    if (id === 'movements' && screen !== 'entry') Object.assign(view(), { search: '', filterAccount: '', filterCategory: '', filterMonth: '', shown: 60 });
  },
  chooseTheme({ id }) { window.theme.choose(id); },

  // Movements
  add() { Object.assign(view(), { back: ['entry', 'import'].includes(view().screen) ? 'home' : view().screen, screen: 'entry', draft: emptyDraft() }); },
  edit({ id }) {
    const transfer = openRow('transfer', id), row = transfer ?? openRow('transaction', id);
    Object.assign(view(), { back: view().screen, screen: 'entry', draft: draftFrom(row, !!transfer) });
  },
  showMore() { view().shown += 100; },
  showAccount({ id }) { actions.go({ id: 'movements' }); view().filterAccount = id; },
  showCategory({ id }) {
    const { period, at, account } = view();
    actions.go({ id: 'movements' });
    Object.assign(view(), { filterCategory: id, filterAccount: account, filterMonth: period === 'month' ? at : '' });
  },
  deleteMovement() {
    const { draft, back } = view(), table = draft.type === 'Trasferimento' ? 'transfer' : 'transaction';
    removeWithUndo('Movimento eliminato', rowsOf(table), openRow(table, draft.id), table);
    Object.assign(view(), { screen: back, draft: null });
  },

  // Entry screen
  chooseType({ id }) { Object.assign(view().draft, { type: id, categoryId: null, ...(id === 'Trasferimento' && { repeat: false }) }); view().adding = null; },
  pickCategory({ id }) {
    const { draft } = view(), current = categoryById(draft.categoryId);
    draft.categoryId = (current?.parent_id ?? current?.id) === id ? null : id;
    view().adding = null;
  },
  pickSubcategory({ id }) { const { draft } = view(); draft.categoryId = draft.categoryId === id ? categoryById(id).parent_id : id; },
  addCategory({ id }) { view().adding = view().adding === id ? null : id; setTimeout(() => $('#new-category')?.focus()); },
  createCategory() {
    const { draft, adding } = view(), name = $('#new-category').value.trim(), chosen = categoryById(draft.categoryId);
    const main = adding === 'subcategory' ? categoryById(chosen.parent_id ?? chosen.id) : null, list = main ? subcategories(main.id) : mainCategories();
    if (!name) { toast('Scrivi il nome'); return false; }
    const existing = list.find(c => sameName(c.name, name));
    if (existing) { toast(existing.archived_at ? 'Esiste già, ma è archiviata. Riattivala nelle Impostazioni.' : 'Esiste già'); return false; }
    draft.categoryId = insertCategory({ name, parent_id: main?.id, is_income: draft.type === 'Entrata', color: main?.color }).id;
    view().adding = null;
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
  choosePeriod({ id }) { Object.assign(view(), { period: id, openCategory: null }); if (view().at > today().slice(0, 7)) view().at = today().slice(0, 7); },
  movePeriod({ step }) { movePeriod(+step); view().openCategory = null; },
  chooseFlow({ id }) { Object.assign(view(), { flow: id, openCategory: null }); },
  openBar({ id }) { view().openCategory = view().openCategory === id ? null : id; },

  // Accounts, categories and recurring transactions
  openRow({ id }) { view().openId = view().openId === id ? null : id; },
  moveRow({ table, step }) {
    // moves among the rows shown together, then numbers the whole list again
    const row = openRow(table), list = rowsOf(table), group = list.filter(r => !r.archived_at === !row.archived_at && (table !== 'category' || (r.parent_id === row.parent_id && r.is_income === row.is_income)));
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
    removeWithUndo(`Eliminato: ${row.name ?? row.title ?? 'voce ricorrente'}`, rowsOf(table), row, table);
  },

  // Import
  cancelImport() { view().importing = null; },
  runImport() { runImport(view().importing.plan); },
};

document.addEventListener('click', event => {
  const button = event.target.closest('[data-action]');
  if (!button || button.disabled) return;
  const { action, ...data } = button.dataset;
  if (actions[action](data) === false) return;
  render();
});

// ---------- Edited fields ----------
// Saved as soon as you leave the field. An invalid value is reverted.
const READ = { // text of the field → value of the column. undefined = not valid
  amount: (text, row) => { const value = readAmount(text); return value ? (row.amount < 0 ? -value : value) : undefined; },
  every: text => /^[1-9]\d?$/.test(text) ? +text : undefined,
  next_date: text => text || undefined,
  is_income: text => !!text,
  icon: text => text || null,
  title: text => text || null,
  name: text => text || undefined,
};

const fields = {
  filter(input) { view()[input.dataset.column] = input.value; view().shown = 60; $('#movement-list').innerHTML = movementList(); },
  analysisAccount(input) { view().account = input.value; render(); },
  row(input) {
    const { table, column } = input.dataset, row = openRow(table), text = input.value.trim(), value = READ[column] ? READ[column](text, row) : text;
    if (value === undefined) { toast('Valore non valido'); return render(); }
    if (column === 'name' && nameTaken(table, row, value)) { toast('Questo nome esiste già'); return render(); }
    const changes = { [column]: value };
    if (column === 'next_date') changes.start_date = value; // the following dates are counted from the new one
    if (column === 'every' || column === 'unit') changes.start_date = row.next_date;
    if (table === 'category' && (column === 'color' || column === 'is_income'))
      for (const sub of subcategories(row.id)) { sub[column] = value; db.updateRow('category', sub.id, { [column]: value }); }
    Object.assign(row, changes);
    db.updateRow(table, row.id, changes);
    render();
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
  async importFile(input) {
    const [file] = input.files;
    if (!file) return;
    try { view().importing = { plan: planImport(await file.text()) }; } catch (error) { console.error(error); toast(error.message); }
    render();
  },
};

document.addEventListener('change', event => {
  const { target } = event;
  if (target.dataset.draft) editDraft(target, true);
  else fields[target.dataset.field]?.(target);
});
document.addEventListener('input', event => {
  const { target } = event;
  if (target.dataset.draft) return editDraft(target, false);
  if (target.id !== 'search') return;
  Object.assign(view(), { search: target.value, shown: 60 });
  $('#movement-list').innerHTML = movementList();
});

// The entry form is copied into the draft while you type, so redrawing never loses anything.
function editDraft(input, finished) {
  const { draft } = view(), name = input.dataset.draft;
  draft[name] = input.type === 'checkbox' ? input.checked : input.value;
  if (!finished) return;
  if (name === 'repeat' || (name === 'date' && draft.repeat)) return render();
  // a title already used brings back its category
  if (name === 'title' && !draft.id && !draft.categoryId && draft.type !== 'Trasferimento') {
    const before = state.transactions.find(t => t.kind === draft.type && t.title && sameName(t.title, draft.title) && !categoryById(t.category_id)?.archived_at);
    if (before) { draft.categoryId = before.category_id; render(); }
  }
}

// The charts follow the finger or the mouse.
for (const type of ['pointerdown', 'pointermove'])
  document.addEventListener(type, event => { if (event.target.closest('.chart')) pointAtChart(event); });

// ---------- Forms ----------
const forms = {
  login,
  entry: saveEntry,
  newAccount() {
    const name = $('#new-name').value.trim(), text = $('#new-balance').value.trim(), balance = text ? readAmount(text, { negative: true }) : 0;
    if (!name) return toast('Scrivi il nome del conto');
    if (nameTaken('account', {}, name)) return toast('Questo conto esiste già');
    if (balance === undefined) return toast('Controlla il saldo');
    const row = { id: newId(), name, account_group: $('#new-group').value, color: '#0f5a43', sort_order: Math.max(0, ...state.accounts.map(a => a.sort_order)) + 1 };
    state.accounts.push({ ...row, archived_at: null });
    db.insertRow('account', row);
    adjustBalance(row.id, balance);
    toast(`${name} aggiunto`);
    render();
  },
  newCategory() {
    const name = $('#new-name').value.trim();
    if (!name) return toast('Scrivi il nome della categoria');
    if (nameTaken('category', { parent_id: null }, name)) return toast('Questa categoria esiste già');
    insertCategory({ name, icon: $('#new-icon').value.trim() || null, color: $('#new-color').value, is_income: !!$('#new-income').value });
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

// ---------- Import ----------
// Every step can be repeated safely: if the signal drops halfway, the next try completes it.
async function runImport(plan) {
  flushDelete();
  view().importing = { progress: 0, total: plan.transactions.length + plan.transfers.length };
  render();
  const step = done => { view().importing.progress += done; if ($('#import-progress')) $('#import-progress').textContent = view().importing.progress; };
  let message = 'Importazione completata';
  try {
    await db.insertRows('account', plan.accounts);
    await db.insertRows('category', plan.categories.filter(c => !c.parent_id));
    await db.insertRows('category', plan.categories.filter(c => c.parent_id));
    await db.upsertImported('transaction', plan.transactions, step);
    await db.upsertImported('transfer', plan.transfers, step);
    await db.insertRows('recurring_transaction', plan.recurring);
    for (const id of plan.unusedCategories) await db.deleteRow('category', id);
  } catch (error) {
    console.error(error);
    message = 'Importazione interrotta. Controlla la connessione e scegli di nuovo il file.';
  }
  Object.assign(view(), { importing: null, screen: message === 'Importazione completata' ? 'home' : 'import' });
  await start();
  toast(message);
}

// ---------- Startup ----------
const cacheData = () => {
  const { userId, accounts, categories, recurring, transactions, transfers } = state;
  storage.writeCache({ userId, accounts, categories, recurring, transactions, transfers });
};
db.onAllSaved(() => { if (!pending) cacheData(); });

const failAfter = ms => new Promise((_, fail) => setTimeout(fail, ms, new Error('Slow connection')));

// If the signal is missing or too slow, the copy on the phone is used instead.
async function load() {
  const saved = storage.readCache(), copy = saved?.userId === state.userId ? saved : null, download = db.loadAll();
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
  Object.assign(state, { userId, email: user?.email ?? '', signedIn: !!userId, accounts: [], categories: [], recurring: [], transactions: [], transfers: [] });
  resetView();
  // outside the callback: supabase-js does not accept other calls inside it
  if (userId) setTimeout(start);
  else {
    if (event === 'SIGNED_OUT') { storage.writeCache(null); storage.writeLastAccount(null); }
    render();
  }
});

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(error => console.error(error));
