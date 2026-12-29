// Net worth, the current month, what is due and the latest movements. The user chooses the parts to show in the settings (state.home). Accounts kept apart from the net worth are not here.
import { state, active, inNetWorth, categoryById, accountById } from '../state.js';
import { balances, netWorth, sum, movements, joinSplits, flows, netWorthChange } from '../figures.js';
import { esc, money, moneyShort, signedPercent, tone, today, dayName, formatDate } from '../ui.js';
import { movementRow, categoryIcon, amountOf } from './movements.js';

export const accountIcon = a => `<span class="icon" style="--group:${esc(a.color)}" aria-hidden="true">${esc([...a.name][0].toUpperCase())}</span>`;

export function homeScreen() {
  const show = state.home, values = balances(), month = today().slice(0, 7), { spent, income, saved } = flows(month, '');
  // an archived account that still holds money stays visible, or the total would not add up
  const accounts = state.accounts.filter(inNetWorth).filter(a => !a.archived_at || Math.abs(values.get(a.id)) >= 0.01);
  const types = state.accountTypes.map(t => [t.name, accounts.filter(a => a.account_type_id === t.id)]).filter(([, list]) => list.length);
  const due = active(state.recurring).filter(r => r.next_date <= today()), latest = joinSplits(movements().filter(m => Date.parse(m.occurred_at) <= Date.now() && [m.account_id, m.from_account_id, m.to_account_id].some(id => id && inNetWorth(accountById(id))))).slice(0, 10); // the phone shows 5
  const change = (period, label) => { const c = netWorthChange(period); return c.ratio === null ? '' : `<span><b class="${tone(c.change)}">${signedPercent(c.ratio)}</b> ${label}</span>`; };
  const flow = (id, label, value, color) => `<button data-action="openAnalysis" data-section="categories" data-flow="${id}">${label}<span class="num ${color}">${moneyShort(value)}</span></button>`;
  return `<div class="pad columns home">
      <button class="hero${show.month ? '' : ' full'}" data-action="openAnalysis" data-section="worth"><p>Patrimonio</p><h1 class="num">${moneyShort(netWorth())}</h1>
        ${show.changes ? `<p class="small changes">${change(month, 'questo mese')}${change(month.slice(0, 4), 'quest\'anno')}</p>` : ''}
        ${show.types && types.length > 1 ? `<div class="groups">${types.map(([name, list]) => `<p>${esc(name)}<span class="num">${moneyShort(sum(list.map(a => values.get(a.id))))}</span></p>`).join('')}</div>` : ''}</button>
      ${show.month ? `<div class="card padded this-month"><h2 class="month">${formatDate(today(), { month: 'long', year: 'numeric' })}</h2>
        <div class="flows">${flow('Entrata', 'Entrate', income, 'plus')}${flow('Spesa', 'Uscite', spent, 'minus')}<button data-action="openAnalysis" data-section="trend">Risparmio<span class="num ${tone(saved)}">${moneyShort(saved)}</span></button></div></div>` : ''}
      ${due.length ? `<div class="full"><h2 class="section">Da confermare</h2>${due.map(r => {
        const category = categoryById(r.category_id);
        return `<div class="card padded"><div style="display:flex;gap:13px;align-items:center">${categoryIcon(category)}<span style="flex:1"><b style="display:block">${esc(r.title || category?.name)}</b><span class="dim small">${dayName(r.next_date)} · ${esc(accountById(r.account_id)?.name)}</span></span>${amountOf(r.amount)}</div>
          <div class="due"><button class="ghost" data-action="advance" data-id="${r.id}" data-add="">Salta</button><button class="ghost" data-action="advance" data-id="${r.id}" data-add="1">Conferma</button></div></div>`;
      }).join('')}</div>` : ''}
      ${show.accounts ? `<div${show.latest ? '' : ' class="full"'}><h2 class="section">Conti</h2>
      <ul class="rows">${accounts.map(a => `<li><button data-action="showAccount" data-id="${a.id}">${accountIcon(a)}<b>${esc(a.name)}</b><span class="num">${money(values.get(a.id))}</span></button></li>`).join('')}</ul></div>` : ''}
      ${show.latest ? `<div${show.accounts ? '' : ' class="full"'}><div class="heading section"><h2>Ultimi movimenti</h2>${latest.length ? '<button class="link" data-action="go" data-id="movements">Vedi tutti</button>' : ''}</div>
      ${latest.length ? `<ul class="rows latest">${latest.map(movementRow).join('')}</ul>` : '<p class="dim" style="padding:0 4px">Tocca + per aggiungere il primo movimento.</p>'}</div>` : ''}
    </div>`;
}
