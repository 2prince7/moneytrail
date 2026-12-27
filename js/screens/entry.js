// Adding or editing a movement.
import { state, active, accountById, categoryById, mainCategories, subcategories, UNITS, KIND_NAMES } from '../state.js';
import { esc, options, segments, today, whenInput } from '../ui.js';
import { categoryIcon } from './movements.js';

const TYPES = ['Spesa', 'Entrata', 'Trasferimento'].map(id => [id, KIND_NAMES[id]]);
// what is in use stays selectable even if it was archived later
const accountOptions = selected => options([...active(state.accounts), ...[accountById(selected)].filter(a => a?.archived_at)].map(a => [a.id, a.name]), selected);

function categoryPicker(d) {
  const chosen = categoryById(d.categoryId), mainId = chosen?.parent_id ?? chosen?.id, income = d.type === 'Entrata';
  const main = mainCategories().filter(c => c.id === mainId || (!c.archived_at && c.is_income === income));
  const subs = mainId ? subcategories(mainId).filter(c => !c.archived_at || c.id === d.categoryId) : [];
  const newName = kind => state.view.adding === kind ? `<div class="inline"><input id="new-category" maxlength="60" autocomplete="off" aria-label="Nome" placeholder="${kind === 'category' ? 'Nuova categoria' : 'Nuova sottocategoria'}"><button type="button" class="ghost" data-action="createCategory">Aggiungi</button></div>` : '';
  const chosenButton = (label, id, content) => `<div class="field">${label}<button type="button" class="chosen" data-action="reopen" data-id="${id}">${content}</button></div>`;
  if (!mainId || d.picking === 'category') return `<p class="label">Categoria</p>
    <div class="pick">${main.map(c => `<button type="button" data-action="pickCategory" data-id="${c.id}" aria-pressed="${c.id === mainId}">${categoryIcon(c)}${esc(c.name)}</button>`).join('')}
      <button type="button" data-action="addCategory" data-id="category"><span class="icon accent" aria-hidden="true">+</span>Nuova</button></div>${newName('category')}`;
  // once chosen, the lists close and only the names stay: a tap opens them again
  const mainButton = chosenButton('Categoria', 'category', `${categoryIcon(categoryById(mainId))}<span>${esc(categoryById(mainId).name)}</span>`);
  return d.picking === 'subcategory' ? `${mainButton}<p class="label">Sottocategoria</p><div class="chips tight">${subs.map(c => `<button type="button" data-action="pickSubcategory" data-id="${c.id}" aria-pressed="${c.id === d.categoryId}">${esc(c.name)}</button>`).join('')}
      <button type="button" data-action="addCategory" data-id="subcategory">+ Nuova</button></div>${newName('subcategory')}`
    : `<div class="grid2">${mainButton}${chosenButton('Sottocategoria', 'subcategory', `<span class="${chosen.parent_id ? '' : 'dim'}">${chosen.parent_id ? esc(chosen.name) : 'Nessuna'}</span>`)}</div>`;
}

export function entryScreen() {
  const { draft: d, back } = state.view, titles = [...new Set(state.transactions.map(t => t.title).filter(Boolean))].slice(0, 300);
  const field = (name, label, content) => `<label class="field">${label}${content}</label>`;
  const adjustment = d.type === 'Rettifica', transfer = d.type === 'Trasferimento';
  return `<form class="pad narrow" data-form="entry"><button type="button" class="back" data-action="go" data-id="${back}">‹ Annulla</button>
    ${d.id ? `<h1>${adjustment ? 'Rettifica saldo' : KIND_NAMES[d.type]}</h1>` : ''}
    ${adjustment || (d.id && transfer) ? '' : segments('chooseType', d.id ? TYPES.slice(0, 2) : TYPES, d.type)}
    <div class="amount ${{ Spesa: 'minus', Entrata: 'plus' }[d.type] ?? ''}"><input id="amount" data-draft="amount" inputmode="${adjustment ? 'text' : 'decimal'}" autocomplete="off" aria-label="Importo in euro" placeholder="0" value="${esc(d.amount)}"><span>€</span></div>
    ${transfer || adjustment ? '' : `<div id="picker">${categoryPicker(d)}</div>`}
    ${field('title', 'Titolo', `<input id="title" data-draft="title" list="titles" maxlength="120" autocomplete="off" placeholder="${d.autoTitle ? 'Nome della categoria' : 'Facoltativo'}" value="${esc(d.title)}">`)}<datalist id="titles">${titles.map(t => `<option value="${esc(t)}">`).join('')}</datalist>
    ${d.id || transfer ? '' : `<label class="check"><input type="checkbox" id="auto-title" data-draft="autoTitle" ${d.autoTitle ? 'checked' : ''}>Usa la categoria come titolo</label>`}
    <div class="grid2">
      ${transfer ? field('accountId', 'Dal conto', `<select data-draft="accountId">${accountOptions(d.accountId)}</select>`) + field('toId', 'Al conto', `<select data-draft="toId">${accountOptions(d.toId)}</select>`)
        : field('accountId', 'Conto', `<select data-draft="accountId">${accountOptions(d.accountId)}</select>`)}
      ${field('date', 'Data', whenInput('date', 'data-draft="date" required', d.date))}
      ${field('time', 'Ora', whenInput('time', 'data-draft="time" required', d.time))}
    </div>
    ${transfer ? field('received', 'Importo accreditato', `<input data-draft="received" inputmode="decimal" autocomplete="off" placeholder="Uguale all'importo" value="${esc(d.received)}">`) + '<p class="dim small" style="margin-top:6px">Compilalo solo se non coincide con l\'importo inviato.</p>' : ''}
    ${field('note', 'Nota', `<input data-draft="note" maxlength="500" autocomplete="off" placeholder="Facoltativa" value="${esc(d.note)}">`)}
    ${d.id || transfer ? '' : `<label class="check"><input type="checkbox" data-draft="repeat" ${d.repeat ? 'checked' : ''}>Si ripete</label>
      ${d.repeat ? `<div class="grid2">${field('every', 'Ogni', `<input data-draft="every" inputmode="numeric" value="${esc(d.every)}">`)}${field('unit', 'Periodo', `<select data-draft="unit">${options(UNITS, d.unit)}</select>`)}</div>
        <p class="dim small" style="margin-top:8px">${d.date > today() ? 'La troverai nella Home da confermare quando arriva il giorno.' : 'Questa viene salvata subito. Le prossime le troverai nella Home, da confermare.'}</p>` : ''}`}
    <button class="main" style="margin-top:22px">Salva</button>
    ${d.id ? '<p class="apart"><button type="button" class="link" data-action="deleteMovement">Elimina</button></p>' : ''}</form>`;
}
