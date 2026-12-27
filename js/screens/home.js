// Net worth, what is due and the latest movements.
import { state, active, GROUPS, categoryById, accountById } from '../state.js';
import { balances, sum, movements, flows } from '../figures.js';
import { esc, money, moneyShort, today, dayName, formatDate } from '../ui.js';
import { movementRow, categoryIcon } from './movements.js';

export function homeScreen() {
  const values = balances(), month = today().slice(0, 7), { spent, income } = flows(month, '');
  // an archived account that still holds money stays visible, or the total would not add up
  const accounts = state.accounts.filter(a => !a.archived_at || Math.abs(values.get(a.id)) >= 0.01);
  const groups = GROUPS.map(name => [name, accounts.filter(a => a.account_group === name)]).filter(([, list]) => list.length);
  const due = active(state.recurring).filter(r => r.next_date <= today()), latest = movements().filter(m => Date.parse(m.occurred_at) <= Date.now()).slice(0, 10); // the phone shows 5
  return `
    <div class="hero"><p>Patrimonio</p><h1 class="num">${money(sum(values.values()))}</h1>
      <p class="small month">${formatDate(today(), { month: 'long' })}: ${moneyShort(spent)} di spese, ${moneyShort(income)} di entrate</p>
      ${groups.length > 1 ? `<div class="groups">${groups.map(([name, list]) => `<p>${name}<span class="num">${moneyShort(sum(list.map(a => values.get(a.id))))}</span></p>`).join('')}</div>` : ''}
    </div>
    <div class="pad columns">
      ${due.length ? `<div class="full"><h2 class="section">Da confermare</h2>${due.map(r => {
        const category = categoryById(r.category_id);
        return `<div class="card padded"><div style="display:flex;gap:13px;align-items:center">${categoryIcon(category)}<span style="flex:1"><b style="display:block">${esc(r.title || category?.name)}</b><span class="dim small">${dayName(r.next_date)} · ${esc(accountById(r.account_id)?.name)}</span></span><span class="num">${money(r.amount)}</span></div>
          <div class="due"><button class="ghost" data-action="advance" data-id="${r.id}" data-add="">Salta</button><button class="ghost" data-action="advance" data-id="${r.id}" data-add="1">Conferma</button></div></div>`;
      }).join('')}</div>` : ''}
      <div><h2 class="section">Conti</h2>
      <ul class="rows">${accounts.map(a => `<li><button data-action="showAccount" data-id="${a.id}"><span class="icon emoji" style="--group:${esc(a.color)}" aria-hidden="true">${esc([...a.name][0].toUpperCase())}</span><b>${esc(a.name)}</b><span class="num">${money(values.get(a.id))}</span></button></li>`).join('')}</ul></div>
      <div><div class="heading section"><h2>Ultimi movimenti</h2>${latest.length ? '<button class="link" data-action="go" data-id="movements">Vedi tutti</button>' : ''}</div>
      ${latest.length ? `<ul class="rows latest">${latest.map(movementRow).join('')}</ul>` : '<p class="dim" style="padding:0 4px">Tocca + per aggiungere il primo movimento.</p>'}</div>
    </div>`;
}
