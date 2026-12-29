// Lists that open under their field, drawn by the app: the ones of the phone all look different.
// Only one is open at a time: its name is in state.view.openList.
import { state } from './state.js';
import { esc } from './ui.js';

export const option = (action, id, selected, content, extra = '') => `<button type="button" data-action="${action}" data-id="${id}" ${extra} aria-pressed="${selected}">${content}</button>`;
export function dropdown(name, label, shown, list) {
  const open = state.view.openList === name;
  return `<div class="field">${label}<button type="button" class="chosen" data-action="openList" data-id="${name}" aria-expanded="${open}">${shown}</button>${open ? `<div class="menu">${list()}</div>` : ''}</div>`;
}
export const closedDropdown = (label, text) => `<div class="field">${label}<button type="button" class="chosen" disabled><span class="dim">${text}</span></button></div>`;

export const accountShown = account => `<i class="swatch" style="background:${esc(account.color)}"></i><span>${esc(account.name)}</span>`;

// A filter: "column" is the value of state.view that it changes, "rows" are [id, content]. The first row is the one that filters nothing.
export const filterList = (column, label, rows, selected, name = column) =>
  dropdown(name, label, (rows.find(([id]) => id === selected) ?? rows[0])[1], () => rows.map(([id, content]) => option('pickFilter', id, id === selected, content, `data-column="${column}"`)).join(''));
export const accountFilter = (column, all) => filterList(column, 'Conto', [['', `<span>${all}</span>`], ...state.accounts.map(a => [a.id, accountShown(a)])], state.view[column]);
