// Small helpers shared by all screens.

export const $ = selector => document.querySelector(selector);

// Every text typed by the user goes through here before reaching the HTML.
export const esc = text => String(text ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');

// Safari ignores autocomplete="off" and offers "AutoFill Contact" on fields that look like contact data. No id or label may
// read as a name or a title: these two carry an invisible character (word joiner) that splits the word for Safari only.
export const NAME = 'No\u2060me', TITLE = 'Ti\u2060tolo';

// 1234.5 → "1.234,50 €"
const euro = new Intl.NumberFormat('it-IT', { style: 'currency', currency: 'EUR', useGrouping: 'always' });
const euroShort = new Intl.NumberFormat('it-IT', { style: 'currency', currency: 'EUR', useGrouping: 'always', maximumFractionDigits: 0 });
const fixed = value => Math.abs(value) < 0.005 ? 0 : value; // never "-0,00"
export const money = value => euro.format(fixed(value));
export const moneyShort = value => euroShort.format(Math.abs(value) < 0.5 ? 0 : value);
export const signed = value => (value > 0 ? '+' : '') + money(value);
// 0.0825 → "+8,3%"
const percentText = new Intl.NumberFormat('it-IT', { style: 'percent', minimumFractionDigits: 1, maximumFractionDigits: 1, signDisplay: 'exceptZero' });
export const signedPercent = ratio => ratio === null ? '–' : percentText.format(ratio).replace(/\s/g, '');
const returnText = new Intl.NumberFormat('it-IT', { style: 'percent', minimumFractionDigits: 2, maximumFractionDigits: 2, signDisplay: 'exceptZero' });
export const returnPercent = ratio => returnText.format(ratio).replace(/\s/g, ''); // interests can be very small: two decimals
export const tone = value => Math.abs(value) < 0.005 ? '' : value > 0 ? 'plus' : 'minus'; // green or red

// Reads "12,50", "12.50" or "1.234,50". Not a valid amount → undefined.
export function readAmount(text, { negative = false } = {}) {
  let clean = String(text).replace(/[\s€]/g, '').replace('−', '-');
  if (clean.includes(',')) clean = clean.replace(/\./g, '').replace(',', '.');
  else if (/^-?\d{1,3}(\.\d{3})+$/.test(clean)) clean = clean.replace(/\./g, '');
  if (!/^-?\d+(\.\d{0,2})?$/.test(clean)) return undefined;
  const value = Number(clean);
  return Math.abs(value) < 1e9 && (negative || value >= 0) ? value : undefined;
}
export const amountText = value => value == null ? '' : value.toFixed(2).replace('.', ',').replace(',00', '');

// ---------- Dates ----------
const pad = n => String(n).padStart(2, '0');
// "2026-12-27", in the time zone of the phone
export const dayKey = time => { const d = new Date(time); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
export const today = () => dayKey(Date.now());
export const dateOf = key => { const [y, m, d] = key.split('-').map(Number); return new Date(y, m - 1, d); };
export const formatDate = (key, options = { day: 'numeric', month: 'long' }) => dateOf(key).toLocaleDateString('it-IT', options);
export function dayName(key) {
  const days = Math.round((dateOf(today()) - dateOf(key)) / 86400000);
  if (days === 0) return 'Oggi';
  if (days === 1) return 'Ieri';
  if (days === -1) return 'Domani';
  const text = formatDate(key, { weekday: 'long', day: 'numeric', month: 'long', ...(dateOf(key).getFullYear() !== new Date().getFullYear() && { year: 'numeric' }) });
  return text[0].toUpperCase() + text.slice(1);
}

// Date and time fields. Browsers write them in the language of the device, so our own text covers them.
export const whenText = (type, value) => !value ? 'Scegli' : type === 'time' ? value : formatDate(value, { day: 'numeric', month: 'short', year: 'numeric' });
export const whenInput = (type, attributes, value) => `<span class="when"><span>${whenText(type, value)}</span><input type="${type}" ${attributes} value="${esc(value)}"></span>`;

// The way back stays in sight while the page scrolls
export const backTo = (screen, label) => `<div class="top-bar"><button type="button" class="back" data-action="go" data-id="${screen}">‹ ${label}</button></div>`;
export const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
export const segments = (action, list, selected) => `<div class="segments">${list.map(([id, label]) =>
  `<button type="button" data-action="${action}" data-id="${id}" aria-pressed="${id === selected}">${label}</button>`).join('')}</div>`;

// Bottom message, with an undo button when a function is passed.
let timer, undoAction;
export function toast(message, onUndo) {
  undoAction = onUndo;
  $('#toast').innerHTML = `<span>${esc(message)}</span>${onUndo ? '<button data-action="undo">Annulla</button>' : ''}`;
  $('#toast').hidden = false;
  clearTimeout(timer);
  timer = setTimeout(hideToast, onUndo ? 6000 : 3500);
}
export function hideToast() { $('#toast').hidden = true; undoAction = null; }
export function runUndo() { const action = undoAction; hideToast(); action?.(); }
