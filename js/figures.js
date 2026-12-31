// Every calculation on the money: balances, net worth, totals by period and category.
import { state, categoryById, accountById, inNetWorth } from './state.js';
import { dayKey, dateOf } from './ui.js';

const cents = value => Math.round(value * 100);

// Planned movements (with a future date) do not count until their day comes.
const happened = row => Date.parse(row.occurred_at) <= Date.now();

// What arrives in the second account: almost always the same amount that left the first.
export const received = transfer => transfer.received_amount ?? transfer.amount;

export function balances(until = Infinity) {
  const totals = new Map(state.accounts.map(a => [a.id, 0]));
  const add = (id, value) => totals.set(id, (totals.get(id) ?? 0) + value);
  const counts = row => happened(row) && Date.parse(row.occurred_at) < until;
  for (const t of state.transactions) if (counts(t)) add(t.account_id, cents(t.amount));
  for (const t of state.transfers) if (counts(t)) { add(t.from_account_id, -cents(t.amount)); add(t.to_account_id, cents(received(t))); }
  for (const [id, value] of totals) totals.set(id, value / 100);
  return totals;
}
// Everything the user owns, without the accounts kept apart.
export const netWorth = until => { const values = balances(until); return sum(state.accounts.filter(inNetWorth).map(a => values.get(a.id))); };
export const sum = values => [...values].reduce((total, value) => total + cents(value), 0) / 100;

// Transactions and transfers together, the latest first.
export function movements() {
  return [...state.transactions.map(t => ({ ...t, type: t.kind })), ...state.transfers.map(t => ({ ...t, type: 'Trasferimento' }))]
    .sort((a, b) => Date.parse(b.occurred_at) - Date.parse(a.occurred_at));
}

// An expense paid with two accounts is made of two transactions: here they become one, with its parts.
export function joinSplits(list) {
  const joined = new Map(), result = [];
  for (const m of list) {
    const whole = m.split_id && joined.get(m.split_id);
    if (whole) { whole.parts.push(m); whole.amount = sum([whole.amount, m.amount]); continue; }
    const row = m.split_id ? { ...m, parts: [m] } : m;
    if (m.split_id) joined.set(m.split_id, row);
    result.push(row);
  }
  return result;
}

// ---------- Periods ---------- "2026-12" for a month, "2026" for a year, "" for everything
export const inPeriod = (row, period) => dayKey(row.occurred_at).startsWith(period);
export function shiftMonth(month, step) {
  const d = dateOf(month + '-01');
  d.setMonth(d.getMonth() + step);
  return dayKey(d).slice(0, 7);
}

// Without a chosen account, those kept apart from the net worth do not count here either.
const relevant = (account, spread, category) => {
  const rows = state.transactions.filter(t => t.kind !== 'Rettifica' && happened(t) && (account ? t.account_id === account : inNetWorth(accountById(t.account_id)))
    && (!category || t.category_id === category || categoryById(t.category_id)?.parent_id === category));
  return spread ? rows.flatMap(shares) : rows;
};

// An expense that covers several months, divided over them from its first month: covers_from counts from the month of the payment. Months still to come do not count yet.
export const coveredMonths = t => Array.from({ length: t.covers_months ?? 1 }, (_, i) => shiftMonth(dayKey(t.occurred_at).slice(0, 7), (t.covers_from ?? 0) + i));
function shares(t) {
  if (!t.covers_months) return [t];
  const total = cents(t.amount), share = Math.trunc(total / t.covers_months), rest = Math.abs(total % t.covers_months); // the first months take the leftover cents
  const now = dayKey(Date.now()).slice(0, 7), day = new Date(t.occurred_at).getDate();
  return coveredMonths(t).filter(month => month <= now).map((month, i) => {
    const [year, m] = month.split('-').map(Number), when = new Date(year, m - 1, Math.min(day, new Date(year, m, 0).getDate()), 12);
    return { ...t, amount: (share + (i < rest ? Math.sign(total) : 0)) / 100, occurred_at: when.toISOString() };
  });
}

function totals(rows) {
  const income = sum(rows.filter(t => t.kind === 'Entrata').map(t => t.amount));
  const spent = -sum(rows.filter(t => t.kind === 'Spesa').map(t => t.amount));
  return { income, spent, saved: sum([income, -spent]) };
}
export const flows = (period, account, spread, category) => totals(relevant(account, spread, category).filter(t => inPeriod(t, period)));

// How many months the totals of a year are about: up to the current month (included), and from the first one with movements.
export function monthsOfYear(year) {
  const now = dayKey(Date.now()).slice(0, 7), first = state.transactions.filter(t => t.kind !== 'Rettifica' && happened(t)).reduce((min, t) => { const month = dayKey(t.occurred_at).slice(0, 7); return month < min ? month : min; }, now);
  const from = first.startsWith(year) ? +first.slice(5) : 1, to = now.startsWith(year) ? +now.slice(5) : 12;
  return Math.max(1, to - from + 1);
}

// Totals of the main categories, the largest first, each with its subcategories.
export function byCategory(period, kind, account, spread, only) {
  const totals = new Map();
  for (const t of relevant(account, spread, only)) {
    if (t.kind !== kind || !inPeriod(t, period)) continue;
    const category = categoryById(t.category_id), mainId = category?.parent_id ?? t.category_id;
    if (!totals.has(mainId)) totals.set(mainId, { id: mainId, total: 0, subs: new Map() });
    const main = totals.get(mainId), value = Math.abs(cents(t.amount));
    main.total += value;
    main.subs.set(t.category_id, (main.subs.get(t.category_id) ?? 0) + value);
  }
  const largest = (a, b) => b.total - a.total;
  return [...totals.values()].sort(largest).map(m => ({ id: m.id, total: m.total / 100, subs: [...m.subs].map(([id, total]) => ({ id, total: total / 100 })).sort(largest) }));
}

// Everything divided in years, a year in months. A month stays whole.
export function flowSteps(period, account, spread, category) {
  const rows = relevant(account, spread, category);
  const now = new Date().getFullYear(), first = Math.min(now, ...rows.map(t => new Date(t.occurred_at).getFullYear()));
  const periods = period.length === 7 ? [period] : period ? Array.from({ length: 12 }, (_, i) => `${period}-${String(i + 1).padStart(2, '0')}`) : Array.from({ length: now - first + 1 }, (_, i) => String(first + i));
  return periods.map(p => ({ period: p, ...totals(rows.filter(t => inPeriod(t, p))) }));
}

// Net worth at the end of every month, from the first movement to today.
export function netWorthHistory() {
  // how much each movement changes the net worth, in cents. A transfer changes it only if a different amount arrives or one account is kept apart.
  const counts = id => inNetWorth(accountById(id));
  const rows = [...state.transactions.filter(t => counts(t.account_id)).map(t => [t, cents(t.amount)]),
    ...state.transfers.map(t => [t, (counts(t.to_account_id) ? cents(received(t)) : 0) - (counts(t.from_account_id) ? cents(t.amount) : 0)])].filter(([row, value]) => value && happened(row));
  if (!rows.length) return [];
  const now = dayKey(Date.now()).slice(0, 7), changes = new Map();
  let first = now;
  for (const [row, value] of rows) {
    const month = dayKey(row.occurred_at).slice(0, 7);
    if (month < first) first = month;
    changes.set(month, (changes.get(month) ?? 0) + value);
  }
  const points = [];
  let total = 0;
  for (let month = first; month <= now; month = shiftMonth(month, 1)) {
    total += changes.get(month) ?? 0;
    points.push({ month, value: total / 100 });
  }
  return points;
}

const periodStart = period => +dateOf(period.length === 4 ? `${period}-01-01` : `${period}-01`);
// First moment after a period
export function periodEnd(period) {
  if (!period) return Infinity;
  const [year, month] = period.split('-').map(Number);
  return +(month ? new Date(year, month, 1) : new Date(year + 1, 0, 1));
}
// How the net worth changed in a period. For everything, it starts from the end of the first month.
export function netWorthChange(period) {
  const start = period ? netWorth(periodStart(period)) : netWorthHistory()[0]?.value ?? 0;
  const end = netWorth(periodEnd(period)), change = sum([end, -start]);
  return { start, end, change, ratio: Math.abs(start) >= 0.01 ? change / Math.abs(start) : null };
}

// Where that change comes from: saved + gain + adjustments + between = change. For everything, the first month is left out here too.
// Opening balances and contributions paid in from outside are adjustments: nobody earned or saved them.
export function changeSources(period) {
  const first = period ? '' : netWorthHistory()[0]?.month, counts = id => inNetWorth(accountById(id));
  const within = row => happened(row) && (period ? inPeriod(row, period) : dayKey(row.occurred_at).slice(0, 7) > first);
  const rows = state.transactions.filter(t => within(t) && counts(t.account_id)), transfers = state.transfers.filter(within), total = list => sum(list.map(t => t.amount));
  const isGain = t => t.kind === 'Rettifica' && accountById(t.account_id)?.tracks_return && !t.is_opening && !t.is_contribution;
  return {
    saved: total(rows.filter(t => t.kind !== 'Rettifica')),
    gain: total(rows.filter(isGain)),
    adjustments: rows.filter(t => t.kind === 'Rettifica' && !isGain(t)),
    differences: sum(transfers.filter(t => counts(t.from_account_id) && counts(t.to_account_id)).flatMap(t => [received(t), -t.amount])),
    apart: sum(transfers.filter(t => counts(t.from_account_id) !== counts(t.to_account_id)).map(t => counts(t.to_account_id) ? received(t) : -t.amount)), // to and from the accounts kept apart
  };
}

// ---------- Return ----------
// Splits what happened to an account in a period: start + deposits + flows + gain = end.
export function accountReturn(accountId, period) {
  const rows = list => list.filter(row => happened(row) && inPeriod(row, period));
  const mine = rows(state.transactions).filter(t => t.account_id === accountId), adjustments = mine.filter(t => t.kind === 'Rettifica');
  const before = period ? balances(periodStart(period)).get(accountId) : 0;
  return {
    start: sum([before, ...adjustments.filter(t => t.is_opening).map(t => t.amount)]),
    deposits: sum([...rows(state.transfers).map(t => t.to_account_id === accountId ? received(t) : t.from_account_id === accountId ? -t.amount : 0), ...adjustments.filter(t => t.is_contribution).map(t => t.amount)]),
    flows: sum(mine.filter(t => t.kind !== 'Rettifica').map(t => t.amount)),
    gain: sum(adjustments.filter(t => !t.is_opening && !t.is_contribution).map(t => t.amount)),
    end: balances(periodEnd(period)).get(accountId),
  };
}
// Value of an account and money put in, at the end of every month from its first movement. The distance between them is the return.
export function accountHistory(accountId) {
  const mine = [...state.transactions.filter(t => t.account_id === accountId), ...state.transfers.filter(t => t.from_account_id === accountId || t.to_account_id === accountId)].filter(happened);
  const now = dayKey(Date.now()).slice(0, 7), first = mine.reduce((min, row) => { const month = dayKey(row.occurred_at).slice(0, 7); return month < min ? month : min; }, now);
  const points = [];
  let earned = 0;
  if (mine.length) for (let month = first; month <= now; month = shiftMonth(month, 1)) {
    const { gain, end } = accountReturn(accountId, month);
    earned = sum([earned, gain]);
    points.push({ month, value: end, paid: sum([end, -earned]) });
  }
  return points;
}
// When the value was last written by hand, or null.
export const lastUpdate = accountId => state.transactions.filter(t => t.account_id === accountId && t.kind === 'Rettifica' && happened(t))
  .reduce((last, t) => !last || Date.parse(t.occurred_at) > Date.parse(last) ? t.occurred_at : last, null);

// Without the total of the contributions, part of the growth could be new contributions: it cannot be called return.
export const returnKnown = account => !account.indirect_deposits || (!!account.contributions_updated_at && Date.parse(lastUpdate(account.id) ?? account.contributions_updated_at) <= Date.parse(account.contributions_updated_at));

// What a recurring transaction is worth in an average month.
const PER_MONTH = { Giorno: 365.25 / 12, Settimana: 365.25 / 84, Mese: 1, Anno: 1 / 12 };
export const monthlyAmount = r => Math.round(r.amount * PER_MONTH[r.unit] / r.every * 100) / 100;

// How many months one payment covers: the time until the next one. Null when there is nothing to divide.
export function monthsCovered({ every, unit }) {
  const months = Math.min(120, Math.round(every / PER_MONTH[unit]));
  return months > 1 ? months : null;
}

// Same rule as the database: dates are always counted from the first one.
export function nextOccurrence(r) {
  const [y, m, d] = r.start_date.split('-').map(Number), pad = n => String(n).padStart(2, '0');
  for (let n = 1; ; n++) {
    const step = n * r.every;
    let date;
    if (r.unit === 'Giorno') date = new Date(y, m - 1, d + step);
    else if (r.unit === 'Settimana') date = new Date(y, m - 1, d + step * 7);
    else {
      const months = r.unit === 'Mese' ? step : step * 12, last = new Date(y, m + months, 0).getDate();
      date = new Date(y, m - 1 + months, Math.min(d, last));
    }
    const key = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
    if (key > r.next_date) return key;
  }
}
