// App state: the loaded data and what is on screen.
import { today } from './ui.js';

// value in the database → name on screen
export const KIND_NAMES = { Spesa: 'Uscita', Entrata: 'Entrata', Trasferimento: 'Trasferimento', Rettifica: 'Rettifica' };
export const UNITS = [['Giorno', 'giorni'], ['Settimana', 'settimane'], ['Mese', 'mesi'], ['Anno', 'anni']];

// The parts of the Home that can be switched off, with their names in the settings. "types" starts off.
export const HOME_PARTS = [['changes', 'Percentuali del patrimonio'], ['types', 'Divisione del patrimonio'], ['month', 'Info mensili'], ['accounts', 'Conti'], ['latest', 'Ultimi movimenti']];
export const homeParts = saved => ({ changes: true, types: false, month: true, accounts: true, latest: true, ...saved });

const emptyView = () => ({
  screen: 'home',          // home | movements | entry | analysis | settings | accounts | categories | recurring | homeSetup
  back: 'home',            // where the entry screen returns to
  draft: null,             // what is being added or edited
  openList: null,          // open list, see js/dropdown.js
  adding: null,            // new category typed inside the entry screen: 'category' | 'subcategory'
  openId: null,            // open account, category or recurring transaction
  search: '', filterAccount: '', filterCategory: '', filterMonth: '', filterSpread: false, filtersOpen: false, // movements. filterMonth: 2026-12, or 2026 for the whole year
  filterYear: '',          // the year on show while choosing the month
  shown: 60,               // how many movements are drawn
  section: 'categories',   // analysis: categories | trend | worth
  period: 'month', at: today().slice(0, 7), // month | year | all
  flow: 'Spesa', account: '', category: '', openCategory: null, // category: also a subcategory
  sourcesOpen: false, adjustmentsOpen: false, // net worth: where the change comes from, and its adjustments
  spread: false,           // expenses that cover several months: false = when paid, true = divided over the months
});

export const state = { signedIn: false, userId: null, email: '', userName: '', home: homeParts(), accountTypes: [], accounts: [], categories: [], recurring: [], transactions: [], transfers: [], view: emptyView() };
export const resetView = () => { state.view = emptyView(); };

export const typeOf = account => state.accountTypes.find(t => t.id === account?.account_type_id);
export const inNetWorth = account => typeOf(account)?.in_net_worth ?? true; // a pension fund, for example, is kept apart
export const accountById = id => state.accounts.find(a => a.id === id);
export const categoryById = id => state.categories.find(c => c.id === id);
export const mainCategories = () => state.categories.filter(c => !c.parent_id);
export const subcategories = id => state.categories.filter(c => c.parent_id === id);
export const active = list => list.filter(row => !row.archived_at);

// Something already used can only be archived: past movements still need it.
export const accountUsed = id => state.transactions.some(t => t.account_id === id) || state.transfers.some(t => t.from_account_id === id || t.to_account_id === id) || state.recurring.some(r => r.account_id === id);
export const categoryUsed = id => state.categories.some(c => c.parent_id === id) || state.transactions.some(t => t.category_id === id) || state.recurring.some(r => r.category_id === id);
