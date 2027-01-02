import { S, app, exs, exOf, eq, plannedSets } from '../store.js';
import { esc, icon, plural, kg, shortDate, relDate, topBar, changeMark, duration, norm, hasGif } from '../ui.js';
import { barChart, lineChart } from '../charts.js';
import { weightText, fmt, EQUIP_NAMES } from '../equipment.js';
import { weekStart } from '../progression.js';
import { MUSCLES, muscleSets, periodRange, periodTotals, weightChanges, allRecords, RECORD_NAMES, setText, exerciseBests, exerciseSessions, exerciseSeries } from '../stats.js';
import { trend } from './home.js';

const view = { metric: 'volume', period: 'week', bar: null, allChanges: false, query: '', point: null, exId: null };
const METRICS = { volume: 'Kg lifted', sets: 'Sets', duration: 'Time' };
const PERIODS = { week: 'This week', month: 'This month', block: 'This block' };
const COMPARE = { week: 'last week so far', month: 'last month so far' };

const metricText = (v) => (view.metric === 'volume' ? `${kg(v)} <small>kg</small>` : view.metric === 'sets' ? `${v} <small>sets</small>` : duration(v));
const options = (o, cur) => Object.entries(o).map(([k, v]) => `<option value="${k}" ${k === cur ? 'selected' : ''}>${v}</option>`).join('');

export function progress() {
  if (!S.workouts.length) {
    return `${topBar('Progress', { back: false })}<div class="empty-page"><p>After your first workout you'll see your volume, which weights go up and your records here.</p><button class="btn primary" data-act="go" data-to="home">Go to Home</button></div>`;
  }
  const now = Date.now();
  const range = periodRange(view.period, now, S.routine.block);
  const t = periodTotals(S.workouts, exs(), view.metric, range);
  const inRange = S.workouts.filter((w) => w.start >= range.from && w.start < range.to);
  const recs = allRecords(S.workouts, exs()).reverse();
  const recsIn = recs.filter((r) => r.t >= range.from && r.t < range.to).length;
  const changes = weightChanges(S.workouts, exs(), eq(), range.from, range.to);
  const sel = view.bar != null ? t.bars[view.bar] : null;
  const list = view.allChanges ? changes : changes.slice(0, 5);
  return `${topBar('Progress', { back: false })}
  <section class="card chart-card">
    <div class="filters"><label><span class="sr">Measure</span><select data-change="metric">${options(METRICS, view.metric)}</select></label><label><span class="sr">Period</span><select data-change="period">${options(PERIODS, view.period)}</select></label></div>
    <p class="num-l">${metricText(sel ? sel.value : t.total)}</p>
    <p class="chart-sub">${sel ? `${sel.label}${view.period === 'week' ? ` ${shortDate(sel.from)}` : ''}` : trend(t.change, COMPARE[view.period]) || `${shortDate(range.from)} to ${shortDate(range.to - 1)}`}</p>
    ${barChart(t.bars, { selected: view.bar, label: `${METRICS[view.metric]}, ${PERIODS[view.period].toLowerCase()}: ${t.bars.map((b) => `${b.label} ${Math.round(b.value)}`).join(', ')}` })}
  </section>
  <div class="stats two-up"><div><b>${inRange.length}</b><span>${inRange.length === 1 ? 'workout' : 'workouts'}</span></div><button data-act="go" data-to="records"><b>${recsIn}</b><span>${recsIn === 1 ? 'record' : 'records'}</span></button></div>
  <section><h2>Weight changes</h2>
  ${changes.length ? `<div class="list">${list.map((c) => {
    const ex = exOf(c.exId);
    const val = c.change === 'up' || c.change === 'down' ? `${weightText(ex, c.from, false)} to ${weightText(ex, c.w)}` : weightText(ex, c.w);
    const extra = c.reps > 0 ? `${plural(c.reps, ex.kind === 'distance' ? 'metre' : 'rep')} more than last time. ` : '';
    return `<button class="row" data-act="go" data-to="exercise/${c.exId}">${changeMark(c.change)}<span class="grow"><b>${esc(ex.name)}</b><small>${esc(extra + c.reason)}</small></span><span class="row-val">${esc(val)}</span></button>`;
  }).join('')}</div>${changes.length > 5 ? `<button class="btn" data-act="toggle-changes">${view.allChanges ? 'Show fewer' : `Show all ${changes.length}`}</button>` : ''}` : '<p class="empty">Nothing trained in this period.</p>'}</section>
  ${muscleBars()}
  <section><div class="sec-head"><h2>Recent records</h2>${recs.length ? '<button data-act="go" data-to="records">See all</button>' : ''}</div>
  ${recs.length ? `<div class="list">${recs.slice(0, 3).map(recordRow).join('')}</div>` : '<p class="empty">Records start from the second time you do an exercise.</p>'}</section>
  <section><h2>Exercises</h2><input class="search" type="search" placeholder="Search exercises" aria-label="Search exercises" data-input="ex-search" value="${esc(view.query)}"><div class="list" id="trained">${trainedList()}</div></section>`;
}

function muscleBars() {
  const from = weekStart(Date.now(), S.routine.block);
  const done = muscleSets(S.workouts.filter((w) => w.start >= from).flatMap((w) => w.entries), exs());
  const plan = plannedSets();
  const keys = Object.keys(MUSCLES).filter((m) => plan[m]?.direct || done[m]?.direct).sort((a, b) => (plan[b]?.direct ?? 0) - (plan[a]?.direct ?? 0));
  const max = Math.max(...keys.map((m) => Math.max(plan[m]?.direct ?? 0, done[m]?.direct ?? 0)), 1);
  return `<section><h2>Sets per muscle this week</h2><div class="card muscles">${keys.map((m) => {
    const d = done[m]?.direct ?? 0, p = plan[m]?.direct ?? 0, extra = (done[m]?.total ?? 0) - d;
    return `<div><span>${MUSCLES[m]}</span><span class="track" style="--p:${(p / max) * 100}%;--d:${(d / max) * 100}%"><i></i></span><span class="num"><b>${d}</b> of ${p}${extra ? `<small>+${fmt(extra)}</small>` : ''}</span></div>`;
  }).join('')}<p class="muted small">Small numbers are indirect sets, counted as half. For example, a press also trains triceps.</p></div></section>`;
}

const recordRow = (r) => {
  const ex = exOf(r.exId);
  return `<button class="row" data-act="go" data-to="exercise/${r.exId}"><span class="gold">${icon('trophy')}</span><span class="grow"><b>${esc(ex.name)}</b><small>${RECORD_NAMES[r.type]}, ${relDate(r.t)}</small></span><span class="row-val">${esc(setText(ex, r.set))}</span></button>`;
};

export function records() {
  const recs = allRecords(S.workouts, exs()).reverse();
  return `${topBar('Records')}${recs.length ? `<div class="list">${recs.slice(0, 200).map(recordRow).join('')}</div>` : '<p class="empty">Records start from the second time you do an exercise.</p>'}`;
}

function trainedList() {
  const last = new Map();
  for (const w of S.workouts) for (const e of w.entries) last.set(e.exId, w.start);
  const q = norm(view.query);
  const rows = [...last].filter(([id]) => norm(exOf(id).name).includes(q)).sort((a, b) => exOf(a[0]).name.localeCompare(exOf(b[0]).name, 'es'));
  return rows.map(([id, t]) => `<button class="row" data-act="go" data-to="exercise/${id}"><span class="grow"><b>${esc(exOf(id).name)}</b><small>Last trained ${relDate(t).toLowerCase()}</small></span>${icon('next')}</button>`).join('') || '<p class="empty">No trained exercise with that name.</p>';
}

export function exercise(id) {
  const ex = exs()[id];
  if (!ex) return topBar('Exercise not found');
  const sessions = exerciseSessions(S.workouts, id);
  const about = `${EQUIP_NAMES[ex.equip]}${ex.primary ? `. ${MUSCLES[ex.primary]}${ex.secondary.length ? `, plus ${ex.secondary.map((m) => MUSCLES[m].toLowerCase()).join(', ')}` : ''}` : ''}`;
  const how = hasGif(id) ? `<button class="btn" data-act="gif" data-id="${esc(id)}">See how to do it</button>` : '';
  if (!sessions.length) return `${topBar(ex.name)}<p class="muted lead">${about}</p>${how}<p class="empty">No sets logged yet.</p>`;
  const series = exerciseSeries(sessions, ex);
  if (view.exId !== id) { view.exId = id; view.point = null; }
  const n = series.points.length;
  const i = Math.min(view.point ?? n - 1, n - 1);
  const p = series.points[i];
  return `${topBar(ex.name)}<p class="muted lead">${about}</p>${how}
  ${n ? `<section class="card chart-card"><p class="chart-label">${series.label}</p><p class="num-l">${fmt(p.value)} <small>${series.unit}</small></p><p class="chart-sub">${shortDate(p.t)}: ${esc(p.text)}</p>
  ${n > 1 ? lineChart(series.points, { selected: i, dateText: shortDate, label: `${series.label} from ${fmt(series.points[0].value)} to ${fmt(series.points[n - 1].value)} ${series.unit} over ${n} sessions` }) : '<p class="muted small">The chart starts with your second session.</p>'}</section>` : ''}
  <div class="stats two-up">${exerciseBests(sessions, ex).map((b) => `<div><b>${esc(b.text)}</b><span>${b.name}, ${shortDate(b.t)}</span></div>`).join('')}</div>
  <h2>Sessions</h2><div class="list">${[...sessions].reverse().map((s) => `<button class="row" data-act="go" data-to="log/${s.workoutId}"><span class="grow"><b>${relDate(s.start)}</b><small>${s.sets.map((x) => esc(setText(ex, x)) + (x.fail ? ' F' : '') + (x.rpe != null ? ` at ${x.rpe}` : '')).join(', ')}</small></span>${icon('next')}</button>`).join('')}</div>`;
}

export const progressActions = {
  'pick-bar'(d) { view.bar = view.bar === +d.i ? null : +d.i; app.render(); },
  'toggle-changes'() { view.allChanges = !view.allChanges; app.render(); },
};
export const progressChanges = {
  metric(v) { view.metric = v; view.bar = null; app.render(); },
  period(v) { view.period = v; view.bar = null; app.render(); },
};
export const progressInputs = {
  'ex-search'(v) { view.query = v; document.getElementById('trained').innerHTML = trainedList(); },
};
/** Dragging over a line chart moves the marker to the nearest session. */
export function dragLine(svg, clientX) {
  const box = svg.getBoundingClientRect();
  const x = ((clientX - box.left) / box.width) * 340;
  const xs = svg.dataset.xs.split(',').map(Number);
  const i = xs.reduce((b, v, k) => (Math.abs(v - x) < Math.abs(xs[b] - x) ? k : b), 0);
  if (i !== view.point) { view.point = i; app.render(); return true; }
  return false;
}
