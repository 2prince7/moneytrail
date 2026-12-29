// All communication with Supabase lives in this file.
import { SUPABASE_URL, SUPABASE_KEY } from './config.js';

const client = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { detectSessionInUrl: false } });
export const auth = client.auth;

// supabase-js returns errors instead of throwing them. Here they become exceptions.
async function run(query) {
  const { data, error } = await query;
  if (error) throw error;
  return data;
}

// supabase-js keeps the login here. Without signal it cannot renew an expired
// token and reports "no session", even if the user is still logged in.
export function storedUser() {
  try { return JSON.parse(localStorage.getItem(`sb-${new URL(SUPABASE_URL).hostname.split('.')[0]}-auth-token`))?.user ?? null; } catch { return null; }
}

// The name belongs to the account, so it is the same on every device.
export async function saveUserName(name) {
  const { error } = await auth.updateUser({ data: { name } });
  if (error) throw error;
}

// Which parts the Home shows: they belong to the account too.
export async function saveHome(home) {
  const { error } = await auth.updateUser({ data: { home } });
  if (error) throw error;
}

// Supabase answers with 1000 rows at most: longer tables are read in pages.
const PAGE = 1000;
async function readAll(table, columns) {
  const rows = [];
  for (;;) {
    const page = await run(client.from(table).select(columns).order('occurred_at', { ascending: false }).order('id').range(rows.length, rows.length + PAGE - 1));
    rows.push(...page);
    if (page.length < PAGE) return rows;
  }
}

const readLists = () => Promise.all([
  run(client.from('account_type').select('id, name, color, in_net_worth, sort_order').order('sort_order').order('name')),
  run(client.from('account').select('id, name, account_type_id, tracks_return, indirect_deposits, contributions_updated_at, voucher_value, color, sort_order, archived_at').order('sort_order').order('name')),
  run(client.from('category').select('id, parent_id, name, is_income, color, icon, sort_order, archived_at').order('sort_order').order('name')),
]);

export async function loadAll() {
  const [lists, recurring, transactions, transfers] = await Promise.all([
    readLists(),
    run(client.from('recurring_transaction').select('id, account_id, category_id, title, amount, every, unit, start_date, next_date, covers_months, covers_from, archived_at').order('next_date')),
    readAll('transaction', 'id, account_id, category_id, recurring_transaction_id, kind, title, amount, note, is_opening, is_contribution, covers_months, covers_from, split_id, occurred_at'),
    readAll('transfer', 'id, from_account_id, to_account_id, title, amount, received_amount, note, occurred_at'),
  ]);
  let [accountTypes, accounts, categories] = lists;
  if (!accounts.length && !categories.length) { // first login
    await run(client.rpc('create_starting_data'));
    [accountTypes, accounts, categories] = await readLists();
  }
  return { accountTypes, accounts, categories, recurring, transactions, transfers };
}

// ---------- Saves ----------
// Queued one after the other, so they arrive in the order they were made.
let queue = Promise.resolve();
let saving = 0;
let onError = () => {}, onSaved = () => {};
export const onSaveError = handler => { onError = handler; };
export const onAllSaved = handler => { onSaved = handler; }; // the queue is empty and nothing failed
function save(job) {
  saving++;
  queue = queue.then(job).then(() => { if (--saving === 0) onSaved(); }, error => { saving--; return onError(error); });
  return queue;
}

export const insertRow = (table, row) => save(() => run(client.from(table).insert(row)));
export const updateRow = (table, id, changes) => save(() => run(client.from(table).update(changes).eq('id', id)));
// More rows in one request: all of them or none. They must have the same columns.
export const upsertRows = (table, rows) => save(() => run(client.from(table).upsert(rows)));
export const deleteRows = (table, ids) => save(() => run(client.from(table).delete().in('id', ids)));

// Saves the new position of the rows that moved, and only those.
export const saveOrder = (table, list) => {
  const moved = [];
  list.forEach((row, i) => { if (row.sort_order !== i + 1) { row.sort_order = i + 1; moved.push([row.id, i + 1]); } });
  return save(() => Promise.all(moved.map(([id, sort_order]) => run(client.from(table).update({ sort_order }).eq('id', id)))));
};

// Adds the next occurrence of a recurring transaction, or skips it. The database moves the date forward.
export const advanceRecurring = (id, date, add) => run(client.rpc('advance_recurring', { p_id: id, p_date: date, p_add: add }));
