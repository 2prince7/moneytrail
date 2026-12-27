// Settings: accounts, categories, recurring transactions, import, colors, logout.
import { state, active, mainCategories } from '../state.js';
import { esc, plural, segments } from '../ui.js';

const THEMES = [['auto', 'Automatico'], ['light', 'Chiaro'], ['dark', 'Scuro']];
const tile = (id, title, text, icon) => `<button class="tile" data-action="go" data-id="${id}">
  <span class="icon accent" aria-hidden="true"><svg viewBox="0 0 24 24">${icon}</svg></span><b>${title}</b><span class="dim small">${text}</span></button>`;

export const settingsScreen = () => `<div class="pad"><h1>Impostazioni</h1>
  <div class="tiles" style="margin-top:16px">
    ${tile('accounts', 'Conti', plural(active(state.accounts).length, 'conto', 'conti'), '<path d="M3 7h16a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM3 7l12-3v3M16 13.5h.5"/>')}
    ${tile('categories', 'Categorie', `${plural(active(mainCategories()).length, 'categoria', 'categorie')} e le loro sottocategorie`, '<path d="M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z"/>')}
    ${tile('recurring', 'Ricorrenti', plural(active(state.recurring).length, 'voce attiva', 'voci attive'), '<path d="M4 11a8 8 0 0 1 14-4l2 2M20 4v5h-5M20 13a8 8 0 0 1-14 4l-2-2M4 20v-5h5"/>')}
    ${tile('import', 'Importa', 'Lo storico da Cashew', '<path d="M12 3v12M7 10l5 5 5-5M4 20h16"/>')}
  </div>
  <h2 class="section">Tema</h2>${segments('chooseTheme', THEMES, window.theme.choice).replace('class="segments"', 'class="segments" style="margin-top:0"')}
  <p class="apart"><span class="dim small">${esc(state.email)}</span><br><button class="link" data-action="logout">Esci dall'account</button></p></div>`;
