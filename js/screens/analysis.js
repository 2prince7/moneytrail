// Income, spending, categories and net worth over time.
import { state, categoryById } from '../state.js';
import { flows, byCategory, monthlyFlows, netWorthHistory, shiftMonth } from '../figures.js';
import { $, esc, money, moneyShort, signed, options, segments, formatDate, today } from '../ui.js';
import { categoryIcon } from './movements.js';

const monthName = (month, options = { month: 'long', year: 'numeric' }) => formatDate(month + '-01', options);
const percent = (part, total) => `${Math.round(part / total * 100)}%`;

export const currentPeriod = () => ({ month: state.view.at, year: state.view.at.slice(0, 4), all: '' })[state.view.period];
export function movePeriod(step) {
  const { view } = state;
  view.at = shiftMonth(view.at, view.period === 'year' ? step * 12 : step);
}

export function analysisScreen() {
  const { view } = state, period = currentPeriod(), { income, spent, saved } = flows(period, view.account);
  const now = today().slice(0, 7), latest = view.period === 'month' ? view.at >= now : view.at.slice(0, 4) >= now.slice(0, 4);
  const title = view.period === 'month' ? monthName(view.at) : period;
  return `<div class="pad"><h1>Analisi</h1>
    <div class="controls">${segments('choosePeriod', [['month', 'Mese'], ['year', 'Anno'], ['all', 'Tutto']], view.period)}
    ${view.period === 'all' ? '' : `<div class="period"><button data-action="movePeriod" data-step="-1" aria-label="Periodo precedente">‹</button><h2>${title}</h2><button data-action="movePeriod" data-step="1" aria-label="Periodo successivo" ${latest ? 'disabled' : ''}>›</button></div>`}
    <div class="flows"><p>Entrate<span class="num">${moneyShort(income)}</span></p><p>Spese<span class="num">${moneyShort(spent)}</span></p><p>Risparmio<span class="num">${moneyShort(saved)}</span></p></div>
    <label class="field">Conto<select data-field="analysisAccount">${options([['', 'Tutti i conti'], ...state.accounts.map(a => [a.id, a.name])], view.account)}</select></label></div>
    <div class="columns"><div>${segments('chooseFlow', [['Spesa', 'Spese'], ['Entrata', 'Entrate']], view.flow)}
    ${categoryBars(period)}</div>
    <div>${monthsCard()}
    ${netWorthCard()}</div></div></div>`;
}

function categoryBars(period) {
  const { flow, account, openCategory } = state.view, list = byCategory(period, flow, account);
  if (!list.length) return `<p class="dim" style="padding:0 4px">Nessuna ${flow === 'Spesa' ? 'spesa' : 'entrata'} in questo periodo.</p>`;
  const total = list.reduce((n, c) => n + c.total, 0), largest = list[0].total;
  const track = value => `<span class="track"><i style="width:${Math.max(0.5, value / largest * 100)}%"></i></span>`;
  return `<ul class="rows bars">${list.map(c => {
    const category = categoryById(c.id), open = openCategory === c.id;
    return `<li style="display:block;padding:0"><button data-action="openBar" data-id="${c.id}" aria-expanded="${open}" style="display:flex;gap:13px;align-items:center">${categoryIcon(category)}<span style="flex:1">
        <span class="line"><span>${esc(category?.name)}</span><span class="dim small">${percent(c.total, total)}</span><span class="num">${money(c.total)}</span></span>${track(c.total)}</span></button>
      ${open ? `<div class="sub">${c.subs.map(s => `<button data-action="showCategory" data-id="${s.id}"><span class="line"><span>${s.id === c.id ? (c.subs.length > 1 ? 'Senza sottocategoria' : 'Vedi i movimenti') : esc(categoryById(s.id)?.name)}</span><span class="dim small">${percent(s.total, c.total)}</span><span class="num" style="font-size:15px">${money(s.total)}</span></span>${track(s.total)}</button>`).join('')}</div>` : ''}</li>`;
  }).join('')}</ul>`;
}

// ---------- Charts ----------
const W = 350, LEFT = 46, RIGHT = 344, TOP = 10, BOTTOM = 150, H = 172;
// Round numbers for the axis, never more than 5 lines
function scale(low, high) {
  const span = high - low || Math.abs(high) || 1, power = 10 ** Math.floor(Math.log10(span / 3));
  const step = [1, 2, 5, 10].map(n => n * power).find(n => span / n <= 4), from = Math.floor(low / step) * step, to = Math.ceil(high / step) * step || step;
  const ticks = [];
  for (let value = from; value <= to + step / 2; value += step) ticks.push(value);
  return { ticks, y: value => BOTTOM - (value - from) / (to - from) * (BOTTOM - TOP) };
}
const axisText = value => Math.abs(value) >= 1000 ? `${String(Math.round(value / 100) / 10).replace('.', ',')}k` : String(Math.round(value));
const grid = ({ ticks, y }) => ticks.map(t => `<line class="grid" x1="${LEFT}" x2="${RIGHT}" y1="${y(t)}" y2="${y(t)}"/><text x="${LEFT - 8}" y="${y(t) + 4}" text-anchor="end">${axisText(t)}</text>`).join('');
// a bar with a round top, standing on the zero line
const bar = (name, x, width, top) => { const h = BOTTOM - top, r = Math.min(3, h); return h < 0.5 ? '' : `<path class="${name}" d="M${x} ${BOTTOM}v${-(h - r)}q0 ${-r} ${r} ${-r}h${width - 2 * r}q${r} 0 ${r} ${r}v${h - r}z"/>`; };

const lastMonth = () => { const { period, at } = state.view, now = today().slice(0, 7); return period === 'all' ? now : period === 'month' ? at : at.slice(0, 4) === now.slice(0, 4) ? now : `${at.slice(0, 4)}-12`; };
const monthsReadout = m => `<b style="text-transform:capitalize">${monthName(m.month)}</b>: entrate ${money(m.income)}, spese ${money(m.spent)}`;

function monthsCard() {
  const months = monthlyFlows(lastMonth(), state.view.account), highest = Math.max(...months.map(m => Math.max(m.income, m.spent)));
  if (!highest) return '';
  const axis = scale(0, highest), slot = (RIGHT - LEFT) / 12, width = 8.5;
  return `<h2 class="section" style="margin-top:22px">Ultimi 12 mesi</h2><div class="card padded">
    <div class="legend"><span><i style="background:var(--in)"></i>Entrate</span><span><i style="background:var(--out)"></i>Spese</span></div>
    <p class="readout" id="months-readout">${monthsReadout(months.at(-1))}</p>
    <div class="chart" id="months"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Entrate e spese degli ultimi 12 mesi">${grid(axis)}
      <line class="cross" x1="0" x2="0" y1="${TOP}" y2="${BOTTOM}" visibility="hidden"/>
      ${months.map((m, i) => { const x = LEFT + slot * i + slot / 2; return `${bar('in', x - width - 1, width, axis.y(m.income))}${bar('out', x + 1, width, axis.y(m.spent))}<text x="${x}" y="${H - 4}" text-anchor="middle">${monthName(m.month, { month: 'narrow' })}</text>`; }).join('')}</svg></div></div>`;
}

const worthReadout = (points, i) => `<b style="text-transform:capitalize">${monthName(points[i].month)}</b>: ${money(points[i].value)}${i ? ` <span class="dim">(${signed(Math.round((points[i].value - points[i - 1].value) * 100) / 100)})</span>` : ''}`;
const pointX = (points, i) => LEFT + 6 + (RIGHT - LEFT - 12) * i / (points.length - 1);

function netWorthCard() {
  const points = netWorthHistory();
  if (points.length < 2) return '';
  const values = points.map(p => p.value), axis = scale(Math.min(...values), Math.max(...values)), xy = points.map((p, i) => [pointX(points, i), axis.y(p.value)]);
  const every = Math.ceil(points.length / 5);
  return `<h2 class="section" style="margin-top:22px">Patrimonio nel tempo</h2><div class="card padded">
    <p class="dim small">Tutti i conti, alla fine di ogni mese.</p><p class="readout" id="worth-readout">${worthReadout(points, points.length - 1)}</p>
    <div class="chart" id="worth"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Patrimonio alla fine di ogni mese">${grid(axis)}
      <line class="cross" x1="0" x2="0" y1="${TOP}" y2="${BOTTOM}" visibility="hidden"/><polyline points="${xy.map(p => p.join()).join(' ')}"/>
      <circle cx="${xy.at(-1)[0]}" cy="${xy.at(-1)[1]}" r="5"/>
      ${points.map((p, i) => (points.length - 1 - i) % every ? '' : `<text x="${xy[i][0]}" y="${H - 4}" text-anchor="${i === points.length - 1 ? 'end' : 'middle'}">${monthName(p.month, { month: 'short', year: '2-digit' })}</text>`).join('')}</svg></div></div>`;
}

// The value under the finger is written above the chart.
export function pointAtChart(event) {
  const chart = event.target.closest('.chart'), box = chart.getBoundingClientRect(), at = (event.clientX - box.left) / box.width * W;
  const index = (n, share) => Math.min(n - 1, Math.max(0, share));
  let x;
  if (chart.id === 'months') {
    const months = monthlyFlows(lastMonth(), state.view.account), slot = (RIGHT - LEFT) / 12, i = index(12, Math.floor((at - LEFT) / slot));
    x = LEFT + slot * (i + 0.5);
    $('#months-readout').innerHTML = monthsReadout(months[i]);
  } else {
    const points = netWorthHistory(), i = index(points.length, Math.round((at - LEFT - 6) / (RIGHT - LEFT - 12) * (points.length - 1)));
    x = pointX(points, i);
    $('#worth-readout').innerHTML = worthReadout(points, i);
    const last = chart.querySelector('circle'), [cx, cy] = chart.querySelector('polyline').getAttribute('points').split(' ')[i].split(',');
    last.setAttribute('cx', cx);
    last.setAttribute('cy', cy);
  }
  const cross = chart.querySelector('.cross');
  cross.setAttribute('x1', x);
  cross.setAttribute('x2', x);
  cross.setAttribute('visibility', 'visible');
}
