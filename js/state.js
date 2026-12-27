// App state: the loaded data and what is on screen.
import { today } from './ui.js';

// value in the database → name on screen
export const ACCOUNT_TYPES = [['Liquido', 'Liquidità'], ['Emergenza', 'Riserva'], ['Investito', 'Investimenti']];
export const accountTypeName = id => ACCOUNT_TYPES.find(([type]) => type === id)[1];
export const KIND_NAMES = { Spesa: 'Uscita', Entrata: 'Entrata', Trasferimento: 'Trasferimento', Rettifica: 'Rettifica' };
export const UNITS = [['Giorno', 'giorni'], ['Settimana', 'settimane'], ['Mese', 'mesi'], ['Anno', 'anni']];

const emptyView = () => ({
  screen: 'home',          // home | movements | entry | analysis | settings | accounts | categories | recurring
  back: 'home',            // where the entry screen returns to
  draft: null,             // what is being added or edited
  adding: null,            // new category typed inside the entry screen: 'category' | 'subcategory'
  openId: null,            // open account, category or recurring transaction
  search: '', filterAccount: '', filterCategory: '', filterMonth: '', // movements
  shown: 60,               // how many movements are drawn
  section: 'categories',   // analysis: categories | trend | worth
  period: 'month', at: today().slice(0, 7), // month | year | all
  trendEnd: today().slice(0, 7), // last of the 12 months of the trend
  flow: 'Spesa', account: '', openCategory: null,
});

export const state = { signedIn: false, userId: null, email: '', userName: '', accounts: [], categories: [], recurring: [], transactions: [], transfers: [], view: emptyView() };
export const resetView = () => { state.view = emptyView(); };

export const accountById = id => state.accounts.find(a => a.id === id);
export const categoryById = id => state.categories.find(c => c.id === id);
export const mainCategories = () => state.categories.filter(c => !c.parent_id);
export const subcategories = id => state.categories.filter(c => c.parent_id === id);
export const active = list => list.filter(row => !row.archived_at);

// Something already used can only be archived: past movements still need it.
export const accountUsed = id => state.transactions.some(t => t.account_id === id) || state.transfers.some(t => t.from_account_id === id || t.to_account_id === id) || state.recurring.some(r => r.account_id === id);
export const categoryUsed = id => state.categories.some(c => c.parent_id === id) || state.transactions.some(t => t.category_id === id) || state.recurring.some(r => r.category_id === id);
