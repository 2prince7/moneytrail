// Reads the CSV that Cashew exports (outbox.csv) and prepares the rows for the database.
import { state } from './state.js';
import { dayKey } from './ui.js';

const COLUMNS = ['account', 'amount', 'amount unpaid', 'currency', 'title', 'note', 'date', 'type', 'category name', 'subcategory name', 'color', 'icon', 'extra', 'transaction id'];
const BALANCE_CATEGORY = 'Correzione saldo';
const EMOJI = {
  bank: '🏦', bill: '🧾', briefcase: '💼', 'car(2)': '🚗', 'cash-bill-dollar': '💵', charts: '📊', compass: '🧭', cutlery: '🍽️', dog: '🐶', earth: '🌍', gift: '🎁', golf: '⛳',
  'healthcare-and-medical': '💊', home2: '🏠', makeup: '💄', 'money-bag': '💰', 'organic-food': '🥕', 'piggy-bank': '🐷', 'portable-game-console': '🎮', shopping: '🛍️', 'shopping-cart': '🛒', target: '🎯', tie: '👔', tram: '🚊',
};
const UNIT = { day: 'Giorno', week: 'Settimana', month: 'Mese', year: 'Anno' };

// Fields may be quoted and hold commas, quotes ("") and new lines.
export function parseCsv(text) {
  const rows = [];
  let row = [], field = '', quoted = false;
  const endField = () => { row.push(field); field = ''; };
  const endRow = () => { endField(); if (row.length > 1 || row[0]) rows.push(row); row = []; };
  text = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c !== '"') field += c;
      else if (text[i + 1] === '"') { field += '"'; i++; }
      else quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === ',') endField();
    else if (c === '\n') endRow();
    else if (c !== '\r') field += c;
  }
  if (field || row.length) endRow();
  const [header = [], ...body] = rows;
  return { header, rows: body.map(values => Object.fromEntries(header.map((name, i) => [name, values[i] ?? '']))) };
}

const readTime = text => { const m = /^(\d{4})-(\d\d)-(\d\d)[ T](\d\d):(\d\d):(\d\d)/.exec(text); return m ? new Date(m[1], m[2] - 1, m[3], m[4], m[5], m[6]).getTime() : NaN; };
const cents = text => Math.round(Number(text) * 100);
const color = text => /^0x[0-9a-f]{8}$/i.test(text) ? '#' + text.slice(4).toLowerCase() : '#5f6b66';

// Works out everything the import will do, without saving. Throws an Error with a message for the user.
export function planImport(text) {
  const { header, rows } = parseCsv(text);
  const missing = COLUMNS.filter(name => !header.includes(name));
  if (missing.length) throw new Error(`Questo file non ha le colonne attese (${missing.join(', ')}). Usa il file outbox.csv che Cashew salva su Google Drive.`);
  if (!rows.length) throw new Error('Il file è vuoto.');
  rows.forEach((r, i) => {
    r.time = readTime(r.date);
    r.cents = r.amount === '' ? null : cents(r.amount);
    if (Number.isNaN(r.time) || Number.isNaN(r.cents) || !r['transaction id'] || !r.account) throw new Error(`Non riesco a leggere la riga ${i + 2} del file. Non è stato importato nulla.`);
    if (r.currency && r.currency !== 'EUR') throw new Error('Il file contiene conti in altre valute. Per ora Moneytrail gestisce solo l\'euro.');
  });

  const plan = { accounts: [], categories: [], recurring: [], transactions: [], transfers: [], unusedCategories: [], loneTransfers: 0 };
  const newId = () => crypto.randomUUID();

  // Accounts, matched by name
  const accountIds = new Map(state.accounts.map(a => [a.name, a.id]));
  let order = state.accounts.length;
  for (const { account } of rows) if (!accountIds.has(account)) {
    const row = { id: newId(), name: account, sort_order: ++order };
    plan.accounts.push(row);
    accountIds.set(account, row.id);
  }

  // Categories and subcategories, matched by name
  const isBalance = r => r['category name'] === BALANCE_CATEGORY;
  const key = (main, sub = '') => `${main}\n${sub}`, categoryIds = new Map();
  for (const c of state.categories) {
    const main = c.parent_id && state.categories.find(p => p.id === c.parent_id);
    categoryIds.set(main ? key(main.name, c.name) : key(c.name), c.id);
  }
  const incomeRows = new Map();
  for (const r of rows) incomeRows.set(r['category name'], (incomeRows.get(r['category name']) ?? 0) + (Number(r.amount || r['amount unpaid']) > 0 ? 1 : -1));
  order = state.categories.length;
  const used = new Set();
  const categoryId = r => {
    const main = r['category name'] || 'Senza categoria', sub = r['subcategory name'];
    if (!categoryIds.has(key(main))) {
      const row = { id: newId(), parent_id: null, name: main, is_income: incomeRows.get(r['category name']) > 0, color: color(r.color), icon: r.emoji || EMOJI[r.icon] || null, sort_order: ++order };
      plan.categories.push(row);
      categoryIds.set(key(main), row.id);
    }
    const parent_id = categoryIds.get(key(main));
    used.add(parent_id);
    if (!sub || sub === main) return parent_id;
    if (!categoryIds.has(key(main, sub))) {
      const parent = [...plan.categories, ...state.categories].find(c => c.id === parent_id);
      const row = { id: newId(), parent_id, name: sub, is_income: parent.is_income, color: parent.color, icon: null, sort_order: ++order };
      plan.categories.push(row);
      categoryIds.set(key(main, sub), row.id);
    }
    used.add(categoryIds.get(key(main, sub)));
    return categoryIds.get(key(main, sub));
  };

  // Cashew keeps a transfer as two rows, one out and one in: here they become one.
  const paid = rows.filter(r => r.cents), inside = new Set();
  for (const r of paid) if (isBalance(r) && r.note.startsWith('Saldo trasferito')) inside.add(r);
  const ins = [...inside].filter(r => r.cents > 0), paired = new Set();
  const pair = matches => {
    for (const out of inside) {
      if (out.cents > 0 || paired.has(out)) continue;
      const apart = r => Math.abs(r.time - out.time);
      const match = ins.filter(r => !paired.has(r) && r.account !== out.account && r.note === out.note && matches(r, out, apart(r))).sort((a, b) => apart(a) - apart(b))[0];
      if (!match) continue;
      paired.add(out).add(match);
      const from_account_id = accountIds.get(out.account), to_account_id = accountIds.get(match.account), occurred_at = new Date(out.time).toISOString();
      plan.transfers.push({ cashew_id: out['transaction id'], from_account_id, to_account_id, title: out.title || null, amount: -out.cents / 100, note: null, occurred_at });
      // A few cents may be missing on one side: the difference is kept, so every balance stays the same as in Cashew.
      const difference = match.cents + out.cents;
      if (difference) plan.transactions.push({ cashew_id: match['transaction id'], account_id: to_account_id, category_id: null, kind: 'Rettifica', title: 'Differenza su trasferimento', amount: difference / 100, note: null, occurred_at });
    }
  };
  const same = (r, out) => r.cents === -out.cents;
  pair((r, out, apart) => same(r, out) && apart <= 2000); // the two halves are one second apart
  pair((r, out, apart) => apart <= 2000);
  pair((r, out, apart) => same(r, out) && apart <= 86400000); // or were moved later, within the day

  for (const r of paid) {
    if (paired.has(r)) continue;
    const adjustment = isBalance(r);
    if (inside.has(r)) plan.loneTransfers++;
    plan.transactions.push({
      cashew_id: r['transaction id'], account_id: accountIds.get(r.account), category_id: adjustment ? null : categoryId(r),
      kind: adjustment ? 'Rettifica' : r.cents < 0 ? 'Spesa' : 'Entrata', title: r.title || null, amount: r.cents / 100, note: r.note || null, occurred_at: new Date(r.time).toISOString(),
    });
  }

  // Not paid yet: the next occurrence of a subscription
  for (const r of rows) {
    const amount = cents(r['amount unpaid']), every = /^repeat every (\d+) (day|week|month|year)/.exec(r.extra);
    if (r.cents !== null || !amount || !every || isBalance(r)) continue;
    const row = { account_id: accountIds.get(r.account), category_id: categoryId(r), title: r.title || null, amount: amount / 100, every: +every[1], unit: UNIT[every[2]], start_date: dayKey(r.time), next_date: dayKey(r.time) };
    if (!state.recurring.some(old => old.title === row.title && old.account_id === row.account_id)) plan.recurring.push({ id: newId(), ...row });
  }

  // On the first import, the example categories that are not needed go away.
  if (!state.transactions.length && !state.recurring.length)
    plan.unusedCategories = state.categories.filter(c => !used.has(c.id) && !state.categories.some(s => s.parent_id === c.id)).map(c => c.id);

  plan.total = paid.reduce((total, r) => total + (r.time <= Date.now() ? r.cents : 0), 0) / 100;
  return plan;
}
