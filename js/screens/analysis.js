// Analysis, from the general to the detail. Three sections:
// categories (period → category → subcategory → movements), trend (years → months), net worth (type of account → accounts).
import { state, accountById, categoryById, inNetWorth } from '../state.js';
import { flows, byCategory, monthsOfYear, flowSteps, netWorthHistory, netWorthChange, changeSources, balances, accountReturn, accountHistory, returnKnown, periodEnd, sum, shiftMonth } from '../figures.js';
import { esc, money, moneyShort, signed, signedPercent, returnPercent, tone, plural, segments, formatDate, today } from '../ui.js';
import { categoryIcon, filterTitle, categoryPath, categoryFilters, ageText, returnParts, gainName } from './movements.js';
import { accountFilter } from '../dropdown.js';
import { accountIcon } from './home.js';

const monthName = (month, options = { month: 'long', year: 'numeric' }) => formatDate(month + '-01', options);
const shortMonth = month => monthName(month, { month: 'short', year: 'numeric' });
const percent = (part, total) => `${Math.round(part / total * 100)}%`;
const thisMonth = () => today().slice(0, 7);

const currentPeriod = () => ({ month: state.view.at, year: state.view.at.slice(0, 4), all: '' })[state.view.period];
export function movePeriod(step) {
  const { view } = state;
  view.at = shiftMonth(view.at, view.period === 'year' ? step * 12 : step);
}

const SECTIONS = { categories: categoriesSection, trend: trendSection, worth: worthSection };
export function analysisScreen() {
  if (state.view.category && !categoryById(state.view.category)) state.view.category = ''; // deleted meanwhile
  // the net worth has no filters: their place stays empty, so nothing moves when the section changes
  return `<div class="pad"><div id="filter-bar" ${state.view.section === 'worth' ? 'class="unused"' : ''}>${filterTitle('Analisi', [state.view.account && accountById(state.view.account)?.name, state.view.category && categoryPath(state.view.category)].filter(Boolean))}</div>
  ${segments('chooseSection', [['categories', 'Categorie'], ['trend', 'Andamento'], ['worth', 'Patrimonio']], state.view.section).replace('segments', 'segments sections')}
  ${SECTIONS[state.view.section]()}</div>`;
}

// ---------- Controls ----------
const stepper = (title, last) => `<div class="period"><button data-action="movePeriod" data-step="-1" aria-label="Periodo precedente">‹</button><h2>${title}</h2><button data-action="movePeriod" data-step="1" aria-label="Periodo successivo" ${last ? 'disabled' : ''}>›</button></div>`;
function periodControls() {
  const { period, at } = state.view, now = thisMonth(), last = period === 'month' ? at >= now : at.slice(0, 4) >= now.slice(0, 4);
  return segments('choosePeriod', [['month', 'Mese'], ['year', 'Anno'], ['all', 'Tutto']], period) + (period === 'all' ? '' : stepper(period === 'month' ? monthName(at) : at.slice(0, 4), last));
}
const filters = () => !state.view.filtersOpen ? '' : `<div class="filters"><div class="lists">${accountFilter('account', 'Tutti i conti')}</div>
    <div class="grid2 lists">${categoryFilters('category')}</div></div>`;
// Expenses with "Copre più mesi": all in the month of the payment, or divided over the months they cover
const spreadChoice = () => `<div class="mode">${segments('chooseSpread', [['', 'Effettivo'], ['1', 'Ripartito']], state.view.spread ? '1' : '')}</div>
  ${state.view.spread ? `<p class="dim small hint">${state.transactions.some(t => t.covers_months) ? 'Le spese che coprono più mesi sono ripartite in quote mensili, a partire dal primo mese coperto.' : 'Nessuna spesa da ripartire. Attiva "Copre più mesi" quando aggiungi o modifichi una spesa.'}</p>` : ''}`;
// Filled as much as the percentage written next to it
const track = (value, total, color = '') => `<span class="track"><i style="width:${Math.min(100, Math.max(0, value / total * 100 || 0))}%${color && `;background:${color}`}"></i></span>`;
const line = (name, share, value, small) => `<span class="line"><span>${name}</span><span class="dim small">${share}</span><span class="num"${small ? ' style="font-size:15px"' : ''}>${money(value)}</span></span>`;

// ---------- Categories ----------
// With a category chosen: its total, the average of a month and how much it weighs on the whole
function categoryTotals(total) {
  const { flow, account, spread, period: view } = state.view, period = currentPeriod(), all = flows(period, account, spread), whole = flow === 'Spesa' ? all.spent : all.income;
  const color = flow === 'Spesa' ? 'minus' : 'plus';
  return `<div class="flows ${view === 'year' ? '' : 'pair'}"><p>Totale<span class="num ${color}">${moneyShort(total)}</span></p>${view === 'year' ? `<p>Media al mese<span class="num ${color}">${moneyShort(total / monthsOfYear(period))}</span></p>` : ''}
    <p>Sul totale ${flow === 'Spesa' ? 'uscite' : 'entrate'}<span class="num">${whole ? percent(total, whole) : '–'}</span></p></div>`;
}
// In the view of a year: "80,12 € al mese" next to the bar
const averageText = value => `${Math.abs(value) < 100 ? money(value) : moneyShort(value)}/mese`;
const barLine = (value, total, color, months) => months ? `<span class="with-average">${track(value, total, color)}<span class="dim small num">${averageText(value / months)}</span></span>` : track(value, total, color);

// The year at a glance: what an average month looks like
function averageMonth(months, income, spent) {
  const saved = sum([income, -spent]);
  return `<div class="card padded this-month average"><div class="heading"><h2>Mese medio</h2>${income > 0 ? `<span class="small dim">Tasso di risparmio <b class="num ${tone(saved)}">${percent(saved, income)}</b></span>` : ''}</div>
      <div class="flows"><p>Entrate<span class="num plus">${moneyShort(income / months)}</span></p><p>Uscite<span class="num minus">${moneyShort(spent / months)}</span></p><p>Risparmio<span class="num ${tone(saved)}">${moneyShort(saved / months)}</span></p></div></div>`;
}

function categoriesSection() {
  const { flow, account, category: only, openCategory, spread } = state.view, period = currentPeriod(), { income, spent } = flows(period, account, spread, only), list = byCategory(period, flow, account, spread, only);
  const choice = (id, label, value, color) => `<button data-action="chooseFlow" data-id="${id}" aria-pressed="${flow === id}">${label}<span class="num ${color}">${moneyShort(value)}</span></button>`;
  const total = flow === 'Spesa' ? spent : income, color = flow === 'Spesa' ? 'var(--out)' : 'var(--in)';
  const months = state.view.period === 'year' ? monthsOfYear(period) : 0;
  return `<div class="controls">${filters()}${periodControls()}${spreadChoice()}</div>
    ${only ? categoryTotals(total) : `<div class="flows two">${choice('Spesa', 'Uscite', spent, 'minus')}${choice('Entrata', 'Entrate', income, 'plus')}</div>`}
    ${months && !only && (income || spent) ? averageMonth(months, income, spent) : ''}
    ${list.length ? `<ul class="rows bars">${list.map(c => {
      const category = categoryById(c.id), open = openCategory === c.id;
      return `<li><button data-action="openBar" data-id="${c.id}" aria-expanded="${open}">${categoryIcon(category)}<span>${line(esc(category?.name), percent(c.total, total), c.total)}${barLine(c.total, total, color, months)}</span></button>
        ${open ? `<div class="sub">${c.subs.map(s => `<button data-action="showCategory" data-id="${s.id}">${line(s.id === c.id && c.subs.length > 1 ? 'Nessuna sottocategoria' : esc(categoryById(s.id)?.name), percent(s.total, c.total), s.total, true)}${barLine(s.total, c.total, color, months)}</button>`).join('')}</div>` : ''}</li>`;
    }).join('')}</ul>` : `<p class="dim" style="padding:0 4px">Nessuna ${flow === 'Spesa' ? 'uscita' : 'entrata'} in questo periodo.</p>`}`;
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

// A soft line through all the points. It never goes above or below the values next to it, so it shows no peak that does not exist.
function curve(points) {
  const slopes = points.slice(1).map(([x, y], i) => (y - points[i][1]) / (x - points[i][0]));
  const tangents = points.map((_, i) => {
    const before = slopes[i - 1] ?? slopes[i], after = slopes[i] ?? before;
    return before * after <= 0 ? 0 : 2 * before * after / (before + after);
  });
  return points.slice(1).reduce((path, [x, y], i) => {
    const [fromX, fromY] = points[i], third = (x - fromX) / 3;
    return `${path}C${[fromX + third, fromY + tangents[i] * third, x - third, y - tangents[i + 1] * third, x, y].map(n => n.toFixed(2)).join()}`;
  }, `M${points[0].join()}`);
}
// A slice of the ring, from and to in turns. The corners are round because the shape is drawn smaller and its thick outline fills the rest.
function slicePath(from, to) {
  const INNER = 39, OUTER = 55, GAP = 2, turn = 2 * Math.PI, length = (to - from) * turn * INNER;
  const round = Math.max(0.3, Math.min(4, (length - GAP) / 2 - 0.1)), at = (radius, angle) => `${(60 + radius * Math.cos(angle)).toFixed(2)} ${(60 + radius * Math.sin(angle)).toFixed(2)}`;
  const side = radius => { const cut = Math.min((GAP / 2 + round) / radius, (to - from) * turn / 2 - 0.001); return [from * turn + cut, to * turn - cut]; };
  const outer = OUTER - round, inner = INNER + round, [a, b] = side(outer), [c, d] = side(inner);
  return `d="M${at(outer, a)}A${outer} ${outer} 0 ${+(b - a > Math.PI)} 1 ${at(outer, b)}L${at(inner, d)}A${inner} ${inner} 0 ${+(d - c > Math.PI)} 0 ${at(inner, c)}z" stroke-width="${2 * round}"`;
}

// ---------- Trend ----------
const steps = () => flowSteps(currentPeriod(), state.view.account, state.view.spread, state.view.category);
const stepName = s => s.period.length === 4 ? s.period : shortMonth(s.period);
const stepLetter = s => s.period.length === 4 ? s.period : state.view.period === 'month' ? shortMonth(s.period) : monthName(s.period, { month: 'narrow' });
const stepReadout = s => `<b class="month">${stepName(s)}</b>${shownFlows().map(([, name, key]) => `<span>${name} ${money(s[key])}</span>`).join('')}`;
// Both, or only the one of the chosen category
const shownFlows = () => [['in', 'Entrate', 'income', 'Entrata'], ['out', 'Uscite', 'spent', 'Spesa']].filter(([, , , kind]) => !state.view.category || kind === state.view.flow);

function trendSection() {
  const { period, account, spread, category } = state.view, { income, spent, saved } = flows(currentPeriod(), account, spread, category), list = steps(), shown = shownFlows();
  const highest = Math.max(...list.map(s => Math.max(s.income, s.spent))), axis = scale(0, highest), slot = (RIGHT - LEFT) / list.length, width = Math.min(list.length < 3 ? 36 : 18, slot * 0.34);
  const cells = s => `<b class="month">${stepName(s)}</b>${shown.map(([, , key]) => `<span class="num">${moneyShort(s[key])}</span>`).join('')}${category ? '' : `<span class="num ${tone(s.saved)}">${moneyShort(s.saved)}</span>`}`;
  return `<div class="controls">${filters()}${periodControls()}${spreadChoice()}</div>
    ${category ? categoryTotals(shown[0][2] === 'spent' ? spent : income) : `<div class="flows"><p>Entrate<span class="num plus">${moneyShort(income)}</span></p><p>Uscite<span class="num minus">${moneyShort(spent)}</span></p><p>Risparmio<span class="num ${tone(saved)}">${moneyShort(saved)}</span></p></div>`}
    ${highest ? `<div class="columns"><div class="card padded">
      <div class="legend">${shown.map(([color, name]) => `<span><i style="background:var(--${color})"></i>${category ? esc(categoryPath(category)) : name}</span>`).join('')}</div>
      <div class="chart" id="steps"><p class="tip" hidden></p><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Entrate e uscite nel periodo">${grid(axis)}
        <line class="cross" x1="0" x2="0" y1="${TOP}" y2="${BOTTOM}" visibility="hidden"/>
        ${list.map((s, i) => { const x = LEFT + slot * i + slot / 2; return `${shown.map(([color, , key], n) => bar(color, category ? x - width / 2 : n ? x + 1 : x - width - 1, width, axis.y(s[key]))).join('')}<text x="${x}" y="${H - 4}" text-anchor="middle">${stepLetter(s)}</text>`; }).join('')}</svg></div></div>
    <ul class="rows table ${category ? 'single' : ''}"><li class="dim small"><span>${period === 'all' ? 'Anno' : 'Mese'}</span>${shown.map(([, name]) => `<span>${name}</span>`).join('')}${category ? '' : '<span>Risparmio</span>'}</li>
      ${list.filter(s => s.income || s.spent).map(s => `<li><button data-action="openStep" data-id="${s.period}">${cells(s)}</button></li>`).join('')}</ul></div>`
    : '<p class="dim" style="padding:0 4px">Nessun movimento in questo periodo.</p>'}`;
}

// ---------- Net worth ----------
const worthReadout = (points, i) => `<b class="month">${monthName(points[i].month)}</b><span>${money(points[i].value)}</span>${i ? `<span>${signed(Math.round((points[i].value - points[i - 1].value) * 100) / 100)} sul mese prima</span>` : ''}`;
const pointX = (points, i) => LEFT + 6 + (RIGHT - LEFT - 12) * i / Math.max(1, points.length - 1);

function worthSection() {
  const period = currentPeriod(), { start, end, change, ratio } = netWorthChange(period);
  return `<div class="controls two">${periodControls()}</div>
    <div class="flows four"><p>Inizio periodo<span class="num">${moneyShort(start)}</span></p><p>Fine periodo<span class="num">${moneyShort(end)}</span></p>
      <p>Variazione<span class="num ${tone(change)}">${change > 0 ? '+' : ''}${moneyShort(change)}</span></p><p>Variazione %<span class="num ${tone(change)}">${signedPercent(ratio)}</span></p></div>
    <div class="columns"><div>${sourcesCard(period, change)}${compositionCard(period)}</div><div>${historyCard()}${returnsCard(period)}${apartCards(period)}</div></div>`;
}

// What the change is made of. Closed at first, and so are the adjustments inside it.
const arrow = '<svg class="arrow" viewBox="0 0 12 12" aria-hidden="true"><path d="m4.5 2.5 3.5 3.5-3.5 3.5"/></svg>';
const amountLine = (name, value) => `<p class="line"><span>${name}</span><span class="num ${tone(value)}">${signed(value)}</span></p>`;
function sourcesCard(period, change) {
  const { saved, gain, adjustments, differences, apart } = changeSources(period), { sourcesOpen, adjustmentsOpen } = state.view;
  if (![saved, gain, differences, apart].some(Boolean) && !adjustments.length) return '';
  const optional = (name, value) => value ? amountLine(name, value) : '', adjusted = sum(adjustments.map(t => t.amount));
  return `<div class="card sources"><button data-action="openSources" aria-expanded="${sourcesOpen}"><h3>Da dove arriva la variazione</h3>${arrow}</button>
    ${sourcesOpen ? `<div class="inside">${amountLine('Risparmio', saved)}${optional('Rendimento', gain)}
      ${adjustments.length ? `<button class="line" data-action="openAdjustments" aria-expanded="${adjustmentsOpen}"><span>Rettifiche${arrow}</span><span class="num ${tone(adjusted)}">${signed(adjusted)}</span></button>
      ${adjustmentsOpen ? `<div class="detail">${adjustmentLines(adjustments)}</div>` : ''}` : ''}
      ${optional('Differenze nei trasferimenti', differences)}${optional('Da e verso conti esclusi', apart)}
      <div class="total">${amountLine('Variazione', change)}</div></div>` : ''}</div>`;
}
// The largest ones with a name. The others, and those without a title, are added up in the last line.
const NAMED = 6;
function adjustmentLines(list) {
  const nameOf = t => t.title || (t.is_opening ? `Saldo iniziale ${accountById(t.account_id)?.name}` : t.is_contribution ? 'Contributi versati' : '');
  const named = list.filter(nameOf).sort((a, b) => Math.abs(b.amount) - Math.abs(a.amount)).slice(0, NAMED), others = list.filter(t => !named.includes(t));
  return named.map(t => amountLine(esc(nameOf(t)), t.amount)).join('')
    + (others.length ? amountLine(named.length ? others.length === 1 ? 'Altra correzione' : `Altre ${others.length} correzioni` : plural(others.length, 'correzione', 'correzioni'), sum(others.map(t => t.amount))) : '');
}

function compositionCard(period) {
  const values = balances(periodEnd(period)), { openCategory } = state.view;
  const types = state.accountTypes.filter(t => t.in_net_worth).map(({ id, name, color }) => {
    const accounts = state.accounts.filter(a => a.account_type_id === id && Math.abs(values.get(a.id)) >= 0.01).sort((a, b) => values.get(b.id) - values.get(a.id));
    return { id, name, accounts, color, total: sum(accounts.map(a => values.get(a.id))) };
  }).filter(t => t.accounts.length);
  if (!types.length) return '<p class="dim" style="padding:0 4px">Nessun saldo in questo periodo.</p>';
  const slices = types.filter(t => t.total > 0), whole = sum(slices.map(t => t.total)), share = value => value > 0 && whole ? percent(value, whole) : '';
  let from = 0;
  const ring = slices.map(t => {
    const start = from, title = `<title>${esc(t.name)}: ${money(t.total)} (${share(t.total)})</title>`, same = `data-action="openBar" data-id="${t.id}" stroke="${t.color}"`;
    from += t.total / whole;
    return slices.length > 1 ? `<path ${same} fill="${t.color}" ${slicePath(start, from)}>${title}</path>` : `<circle ${same} cx="60" cy="60" r="47">${title}</circle>`;
  }).join('');
  return `<div class="card padded"><h3>Com'è composto</h3>
      <div class="donut"><svg viewBox="0 0 120 120" role="img" aria-label="Patrimonio per tipo di conto">${ring}</svg><p><span class="dim small">Totale</span><span class="num">${moneyShort(sum(types.map(t => t.total)))}</span></p></div></div>
    <ul class="rows bars">${types.map(t => {
      const open = openCategory === t.id;
      return `<li><button data-action="openBar" data-id="${t.id}" aria-expanded="${open}"><i class="dot" style="background:${t.color}"></i><span>${line(esc(t.name), share(t.total), t.total)}</span></button>
        ${open ? `<div class="sub">${t.accounts.map(a => `<button data-action="showAccount" data-id="${a.id}">${line(esc(a.name), share(values.get(a.id)), values.get(a.id), true)}${track(values.get(a.id), whole, t.color)}</button>`).join('')}</div>` : ''}</li>`;
    }).join('')}</ul>`;
}

// Accounts that track their return: the value, and how much of it was put in or earned in the period.
function accountRows(accounts, period) {
  return `<ul class="rows bars">${accounts.map(a => {
    if (!a.tracks_return) return `<li><button data-action="showAccount" data-id="${a.id}">${accountIcon(a)}<span>${line(esc(a.name), '', balances(periodEnd(period)).get(a.id))}</span></button></li>`;
    const { gain, end } = accountReturn(a.id, period), open = state.view.openCategory === a.id;
    return `<li><button data-action="openBar" data-id="${a.id}" aria-expanded="${open}">${accountIcon(a)}<span>${line(esc(a.name), '', end)}<span class="line small"><span class="dim">${gainName(a)}</span><span class="num ${gainName(a) === 'Rendimento' ? tone(gain) : ''}">${signed(gain)}</span></span></span></button>
      ${open ? `<div class="sub parts">${accountChart(a)}${returnParts(a, period)}
        <p class="line update">${ageText(a)}<button class="ghost" data-action="showAccount" data-id="${a.id}">Aggiorna valore</button></p></div>` : ''}</li>`;
  }).join('')}</ul>`;
}
const shownAccounts = test => state.accounts.filter(a => test(a) && (!a.archived_at || Math.abs(balances().get(a.id)) >= 0.01));
const sectionTitle = (name, value) => `<div class="heading section"><h2>${name}</h2>${value}</div>`;
// The return of a whole section, next to its title: "+824,14 € · +7,15%"
function totalReturn(accounts, period) {
  const followed = accounts.filter(a => a.tracks_return), returns = followed.map(a => accountReturn(a.id, period));
  const gain = sum(returns.map(r => r.gain)), invested = sum(returns.flatMap(r => [r.start, r.deposits, r.flows])), known = followed.every(returnKnown);
  if (!followed.length) { const values = balances(periodEnd(period)); return `<span class="num">${money(sum(accounts.map(a => values.get(a.id))))}</span>`; }
  return `<span class="num ${known ? tone(gain) : ''}">${signed(gain)}${known && invested >= 0.01 ? ` · ${returnPercent(gain / invested)}` : ''}</span>`;
}
function returnsCard(period) {
  const accounts = shownAccounts(a => a.tracks_return && inNetWorth(a));
  return accounts.length ? sectionTitle('Rendimento', totalReturn(accounts, period)) + accountRows(accounts, period) : '';
}
const APART_INFO = `<p>Conti esclusi dal conteggio del patrimonio.</p>
  <p>Per includerli: Impostazioni &gt; Conti &gt; Tipi di conto, attiva "Conta nel patrimonio".</p>`;
// One section for each type that does not count in the net worth, e.g. the pension fund
function apartCards(period) {
  return state.accountTypes.filter(t => !t.in_net_worth).map(t => {
    const accounts = shownAccounts(a => a.account_type_id === t.id);
    return accounts.length ? `<details class="info section"><summary aria-label="${esc(t.name)}: perché è separata"><h2>${esc(t.name)}</h2><i class="mark">i</i>${totalReturn(accounts, period)}</summary><div class="small">${APART_INFO}</div></details>${accountRows(accounts, period)}` : '';
  }).join('');
}

// Lines over the months, with the names of some of them below. The first value is the main line, the others are behind it.
function lineChart(attributes, label, points, values) {
  const all = values.flatMap(of => points.map(of)), axis = scale(Math.min(...all), Math.max(...all)), every = Math.ceil(points.length / 5);
  const [main, ...others] = values.map(of => points.map((p, i) => [pointX(points, i), axis.y(of(p))]));
  const dataPoints = xy => `data-points="${xy.map(p => p.join()).join(' ')}"`, dot = (xy, name, r) => `<circle class="${name}" cx="${xy.at(-1)[0]}" cy="${xy.at(-1)[1]}" r="${r}"/>`;
  return `<div class="chart" ${attributes}><p class="tip" hidden></p><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${label}">${grid(axis)}
      <line class="cross" x1="0" x2="0" y1="${TOP}" y2="${BOTTOM}" visibility="hidden"/>${others.map(xy => `<path class="curve paid" d="${curve(xy)}" ${dataPoints(xy)}/>`).join('')}<path class="curve" d="${curve(main)}" ${dataPoints(main)}/>
      ${others.map(xy => dot(xy, 'paid', 6)).join('')}${dot(main, '', 6)}
      ${points.map((p, i) => (points.length - 1 - i) % every ? '' : `<text x="${main[i][0]}" y="${H - 4}" text-anchor="${i === points.length - 1 ? 'end' : 'middle'}">${monthName(p.month, { month: 'short', year: '2-digit' })}</text>`).join('')}</svg></div>`;
}

function historyCard() {
  const points = netWorthHistory();
  return points.length < 2 ? '' : `<div class="card padded"><h3>Nel tempo</h3>
    ${lineChart('id="worth"', 'Patrimonio alla fine di ogni mese', points, [p => p.value])}</div>`;
}

// The months to show for an account: a year with the end of the one before, or the 12 months up to the chosen one
function accountPoints(id) {
  const { period, at } = state.view, points = accountHistory(id), year = at.slice(0, 4);
  if (period === 'all') return points;
  return period === 'year' ? points.filter(p => p.month >= shiftMonth(`${year}-01`, -1) && p.month <= `${year}-12`) : points.filter(p => p.month > shiftMonth(at, -12) && p.month <= at);
}
function accountChart(account) {
  const points = accountPoints(account.id);
  return points.length < 2 ? '<p class="dim small">Grafico disponibile dal secondo mese di dati.</p>' : `<div class="legend"><span><i style="background:var(--in)"></i>Valore</span><span><i style="background:var(--paid)"></i>Versato</span></div>
    ${lineChart(`data-account="${account.id}"`, 'Valore e versato alla fine di ogni mese', points, [p => p.value, p => p.paid])}`;
}
const accountReadout = (p, account) => `<b class="month">${shortMonth(p.month)}</b><span>Valore ${money(p.value)}</span><span>Versato ${money(p.paid)}</span><span>${gainName(account)} ${signed(sum([p.value, -p.paid]))}</span>`;

function moveDot(chart, i) {
  const dots = chart.querySelectorAll('circle');
  chart.querySelectorAll('.curve').forEach((line, n) => { // same order as the dots
    const [cx, cy] = line.dataset.points.split(' ').at(i).split(',');
    dots[n].setAttribute('cx', cx);
    dots[n].setAttribute('cy', cy);
  });
}

// A small label with the values follows the finger or the mouse.
export function pointAtChart(event) {
  const chart = event.target.closest('.chart'), box = chart.getBoundingClientRect(), at = (event.clientX - box.left) / box.width * W;
  const index = (n, share) => Math.min(n - 1, Math.max(0, share));
  let x, text;
  if (chart.id === 'steps') {
    const list = steps(), slot = (RIGHT - LEFT) / list.length, i = index(list.length, Math.floor((at - LEFT) / slot));
    x = LEFT + slot * (i + 0.5);
    text = stepReadout(list[i]);
  } else {
    const { account } = chart.dataset, points = account ? accountPoints(account) : netWorthHistory(), i = index(points.length, Math.round((at - LEFT - 6) / (RIGHT - LEFT - 12) * (points.length - 1)));
    x = pointX(points, i);
    text = account ? accountReadout(points[i], accountById(account)) : worthReadout(points, i);
    moveDot(chart, i);
  }
  const cross = chart.querySelector('.cross');
  cross.setAttribute('x1', x);
  cross.setAttribute('x2', x);
  cross.setAttribute('visibility', 'visible');
  const tip = chart.querySelector('.tip'), point = x / W * box.width;
  tip.innerHTML = text;
  tip.hidden = false;
  // beside the line, on the side with more room, so it does not cover the point
  const left = point > box.width / 2 ? point - tip.offsetWidth - 10 : point + 10;
  tip.style.left = `${Math.max(0, Math.min(left, box.width - tip.offsetWidth))}px`;
}
export function clearCharts(except) {
  for (const chart of document.querySelectorAll('.chart')) {
    const tip = chart.querySelector('.tip');
    if (chart === except || tip.hidden) continue;
    tip.hidden = true;
    chart.querySelector('.cross').setAttribute('visibility', 'hidden');
    if (chart.id !== 'steps') moveDot(chart, -1);
  }
}
