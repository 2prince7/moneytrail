// Adding or editing a movement.
import { state, active, accountById, categoryById, mainCategories, subcategories, UNITS, KIND_NAMES } from '../state.js';
import { esc, money, amountText, readAmount, segments, today, formatDate, whenInput, backTo, TITLE } from '../ui.js';
import { nextOccurrence, shiftMonth, monthsCovered } from '../figures.js';
import { option, dropdown, closedDropdown, accountShown, choiceList, named } from '../dropdown.js';
import { iconSvg } from '../choices.js';
import { categoryIcon } from './movements.js';

const TYPES = ['Spesa', 'Entrata', 'Trasferimento'].map(id => [id, KIND_NAMES[id]]);
const newName = kind => state.view.adding === kind ? `<div class="inline"><input id="new-category" maxlength="60" autocomplete="off" placeholder="${kind === 'category' ? 'Nuova categoria' : 'Nuova sottocategoria'}"><button type="button" class="ghost" data-action="createCategory">Aggiungi</button></div>`
  : option('addCategory', kind, false, '<span class="icon accent" aria-hidden="true">+</span><span>Nuova</span>');

function categoryFields(d) {
  const chosen = categoryById(d.categoryId), main = categoryById(chosen?.parent_id ?? chosen?.id);
  // what is in use stays selectable even if it was archived later
  const list = mainCategories().filter(c => c === main || (!c.archived_at && c.is_income === (d.type === 'Entrata')));
  const subs = main ? subcategories(main.id).filter(c => !c.archived_at || c === chosen) : [];
  const shown = c => `${categoryIcon(c)}<span>${esc(c.name)}</span>`;
  return dropdown('category', 'Categoria', main ? shown(main) : '<span class="dim">Scegli</span>', () => list.map(c => option('pickCategory', c.id, c === main, shown(c))).join('') + `<div class="foot">${newName('category')}</div>`)
    + (main ? dropdown('subcategory', 'Sottocategoria', chosen === main ? '<span class="dim">Nessuna</span>' : `<span>${esc(chosen.name)}</span>`, () => subs.map(c => option('pickSubcategory', c.id, c === chosen, `<span>${esc(c.name)}</span>`)).join('')
      + `<div class="foot">${option('pickSubcategory', main.id, chosen === main, `<span class="icon none">${iconSvg('none')}</span><span>Nessuna</span>`)}${newName('subcategory')}</div>`)
      : closedDropdown('Sottocategoria', 'Nessuna'));
}
function accountField(name, label, selected) {
  const shown = a => a ? accountShown(a) : '<span class="dim">Scegli</span>';
  const accounts = [...active(state.accounts), ...[accountById(selected)].filter(a => a?.archived_at)];
  return dropdown(name, label, shown(accountById(selected)), () => accounts.map(a => option('pickAccount', a.id, a.id === selected, shown(a), `data-name="${name}"`)).join(''));
}

const monthText = (month, options = { month: 'long', year: 'numeric' }) => formatDate(month + '-01', options);
// The first covered month can be a little before or after the payment
function firstMonths(date) {
  const paid = (date || today()).slice(0, 7);
  return [-3, -2, -1, 0, 1, 2, 3].map(step => { const name = monthText(shiftMonth(paid, step)); return [String(step), name[0].toUpperCase() + name.slice(1)]; });
}

// One expense paid with two accounts: how much with the first, the rest with the other
export function splitAmounts({ amount, firstId, firstAmount, vouchers }) {
  const total = readAmount(amount) ?? 0, voucher = vouchers ? accountById(firstId)?.voucher_value : null;
  const first = voucher ? Math.round(voucher * vouchers * 100) / 100 : readAmount(firstAmount) ?? 0;
  return { total, first, voucher, rest: Math.round((total - first) * 100) / 100 };
}
export function splitText(d) {
  const { total, first, rest, voucher } = splitAmounts(d), over = total && rest < 0 ? 'Supera il totale della spesa' : '';
  return [voucher ? `${d.vouchers} × ${money(voucher)} = ${money(first)}` : '', over].filter(Boolean).join('. ');
}
function splitFields(d) {
  const { rest, voucher } = splitAmounts(d);
  const step = (by, label, sign) => `<button type="button" data-action="stepVouchers" data-step="${by}" aria-label="${label}" ${d.vouchers + by < 1 ? 'disabled' : ''}>${sign}</button>`;
  return `<div class="grid2 lists pay">${accountField('firstId', 'Primo conto', d.firstId)}
      ${voucher ? `<div class="field">Numero di buoni<div class="stepper">${step(-1, 'Un buono in meno', '−')}<b class="num">${d.vouchers}</b>${step(1, 'Un buono in più', '+')}</div></div>`
    : `<label class="field">Importo<input data-draft="firstAmount" inputmode="decimal" autocomplete="off" placeholder="0" value="${esc(d.firstAmount)}"></label>`}
      <p class="dim small" id="split">${splitText(d)}</p>
      ${accountField('accountId', 'Secondo conto', d.accountId)}<div class="field">Resto<output id="rest" class="num">${money(Math.max(0, rest))}</output></div></div>`;
}

// Loading an account of vouchers, with an income or a transfer: the number of vouchers and the amount follow each other.
export const loadedVoucher = d => accountById({ Entrata: d.accountId, Trasferimento: !d.differs && d.toId }[d.type])?.voucher_value;
export const voucherAmount = (count, voucher) => /^[1-9]\d{0,3}$/.test(count) ? amountText(Math.round(count * voucher * 100) / 100) : '';
export function voucherCount({ amount }, voucher) { // 0 = the amount is not a whole number of vouchers
  const value = readAmount(amount) ?? 0, count = Math.round(value / voucher);
  return Math.abs(count * voucher - value) < .005 ? count : 0;
}
export function loadText(d) {
  const voucher = loadedVoucher(d), count = voucherCount(d, voucher);
  return count ? `${count} × ${money(voucher)} = ${money(readAmount(d.amount))}` : '';
}
function loadFields(d) {
  const count = voucherCount(d, loadedVoucher(d));
  const step = (by, label, sign) => `<button type="button" data-action="stepLoad" data-step="${by}" aria-label="${label}">${sign}</button>`;
  return `<div class="field">Numero di buoni<div class="stepper">${step(-1, 'Un buono in meno', '−')}<input id="count" class="num" data-draft="count" inputmode="numeric" autocomplete="off" aria-label="Numero di buoni" maxlength="4" placeholder="0" value="${count || ''}">${step(1, 'Un buono in più', '+')}</div></div><p class="dim small" id="load">${loadText(d)}</p>`;
}

// "Quota mensile: 62,50 € × 6 mesi, da luglio 2026 a dicembre 2026" and the next date of a recurring one: updated while typing
export function shareText({ amount, months, date, coversFrom, repeat, every, unit }) {
  if (repeat) [months, coversFrom] = [monthsCovered({ every, unit }), 0]; // a recurring expense covers the time until the next one
  const value = readAmount(amount), count = Number(months);
  if (!value || !Number.isInteger(count) || count < 2 || count > 120) return '';
  const first = shiftMonth((date || today()).slice(0, 7), +coversFrom), last = shiftMonth(first, count - 1);
  return `Quota mensile: ${money(value / count)} × ${count} mesi, da ${monthText(first, first.slice(0, 4) === last.slice(0, 4) ? { month: 'long' } : undefined)} a ${monthText(last)}`;
}
export function dueText({ date, every, unit }) {
  const count = Number(every);
  if (!date || !Number.isInteger(count) || count < 1 || count > 99) return '';
  const first = date > today(), due = first ? date : nextOccurrence({ start_date: date, next_date: date, every: count, unit });
  return `${first ? 'Prima' : 'Prossima'} scadenza: ${formatDate(due, { day: 'numeric', month: 'long', year: 'numeric' })}, da confermare in Home`;
}

export function entryScreen() {
  const { draft: d, back } = state.view;
  const field = (name, label, content) => `<label class="field">${label}${content}</label>`;
  const adjustment = d.type === 'Rettifica', transfer = d.type === 'Trasferimento', split = d.type === 'Spesa' && d.split;
  return `<form class="pad narrow" data-form="entry">${backTo(back, 'Annulla')}
    ${d.id ? `<h1>${adjustment ? 'Rettifica saldo' : KIND_NAMES[d.type]}</h1>` : ''}
    ${adjustment || (d.id && transfer) ? '' : segments('chooseType', d.id ? TYPES.slice(0, 2) : TYPES, d.type)}
    <div class="amount ${{ Spesa: 'minus', Entrata: 'plus' }[d.type] ?? ''}"><input id="amount" data-draft="amount" inputmode="${adjustment ? 'text' : 'decimal'}" autocomplete="off" aria-label="Importo in euro" placeholder="0" value="${esc(d.amount)}"><span>€</span></div>
    ${field('title', TITLE, `<input id="what" data-draft="title" maxlength="120" autocomplete="off" placeholder="${!transfer && d.autoTitle ? 'Come la categoria' : adjustment ? 'Facoltativo' : 'Obbligatorio'}" value="${esc(d.title)}">`)}
    ${transfer ? `<label class="check"><input type="checkbox" id="auto-title" data-draft="autoTransfer" ${d.autoTransfer ? 'checked' : ''}>Usa i conti come titolo</label>`
      : d.id ? '' : `<label class="check"><input type="checkbox" id="auto-title" data-draft="autoTitle" ${d.autoTitle ? 'checked' : ''}>Usa la categoria come titolo</label>`}
    <div class="grid2 lists">${transfer ? accountField('accountId', 'Dal conto', d.accountId) + accountField('toId', 'Al conto', d.toId) : (adjustment ? '' : categoryFields(d)) + (split ? '' : accountField('accountId', 'Conto', d.accountId))}</div>
    ${loadedVoucher(d) ? loadFields(d) : ''}
    ${d.type === 'Spesa' ? `<label class="check"><input type="checkbox" data-draft="split" ${d.split ? 'checked' : ''}>Paga con due conti</label>${split ? splitFields(d) : ''}` : ''}
    ${transfer ? `<label class="check"><input type="checkbox" data-draft="differs" ${d.differs ? 'checked' : ''}>Importo accreditato diverso</label>${d.differs ? field('received', 'Importo accreditato', `<input data-draft="received" inputmode="decimal" autocomplete="off" placeholder="0" value="${esc(d.received)}">`) + '<p class="dim small" style="margin-top:6px">La differenza modifica il patrimonio, ma non entra in entrate e uscite.</p>' : ''}` : ''}
    <div class="grid2">
      ${field('date', 'Data', whenInput('date', 'data-draft="date" required', d.date))}
      ${field('time', 'Ora', whenInput('time', 'data-draft="time" required', d.time))}
    </div>
    ${field('note', 'Nota', `<input data-draft="note" maxlength="500" autocomplete="off" placeholder="Facoltativa" value="${esc(d.note)}">`)}
    ${d.id || transfer || split ? '' : `<label class="check"><input type="checkbox" data-draft="repeat" ${d.repeat ? 'checked' : ''}>Si ripete</label>
      ${d.repeat ? `<div class="grid2">${field('every', 'Ogni', `<input data-draft="every" inputmode="numeric" value="${esc(d.every)}">`)}${choiceList('Periodo', named(UNITS), d.unit, 'name="unit" data-draft="unit"')}</div>
        <p class="dim small" id="due" style="margin-top:8px">${dueText(d)}</p>${d.type === 'Spesa' ? `<p class="dim small" id="share">${shareText(d)}</p>` : ''}` : ''}`}
    ${d.type === 'Spesa' && !d.repeat ? `<label class="check"><input type="checkbox" data-draft="spread" ${d.spread ? 'checked' : ''}>Copre più mesi</label>
      ${d.spread ? `<div class="grid2">${field('months', 'Quanti mesi', `<input data-draft="months" inputmode="numeric" value="${esc(d.months)}">`)}${choiceList('Primo mese coperto', named(firstMonths(d.date)), d.coversFrom, 'name="coversFrom" data-draft="coversFrom"')}</div><p class="dim small" id="share" style="margin-top:8px">${shareText(d)}</p>` : ''}` : ''}
    ${d.id ? '<p class="apart"><button type="button" class="link" data-action="deleteMovement">Elimina</button></p>' : ''}
    <div class="save-bar"><button class="main">Salva</button></div></form>`;
}
