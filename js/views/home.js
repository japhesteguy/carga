import { S, app, exs, eq, exOf, dayOf, phaseNow, target, chosenEx, doneThisWeek, suggestedDay, startWorkout, hasRoutine, backupDue } from '../store.js';
import { esc, icon, plural, kg, relDate, duration, changeMark, targetText, topBar, stretchList, confirmSheet, toast, rpeText, rangeText, warmText, dayTitle } from '../ui.js';
import { choicesHtml } from './setup.js';
import { WEEKDAYS } from './days.js';
import { bodySvg } from '../bodymap.js';
import { blockStart } from '../progression.js';
import { isAndroid, copies } from '../native.js';
import { muscleSets, mapLevels, workoutMinutes, periodRange, periodTotals, weightChanges, allRecords } from '../stats.js';

const PHASES = { calibration: 'Finding your weights', full: 'Full volume', deload: 'Lighter week' };

const startText = () => new Date(blockStart(S.routine.block)).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'short' }).replace(',', '');
export function weekText() {
  const b = phaseNow();
  return b.inside ? `Week ${b.week} of ${b.total}, ${PHASES[b.phase].toLowerCase()}` : b.week > b.total ? 'Block finished, full volume' : `Week 1 starts ${startText()}`;
}

export function historyTile(w) {
  const levels = mapLevels(muscleSets(w.entries, exs()));
  return `<button class="tile" data-act="go" data-to="log/${w.id}"><span class="tile-date">${relDate(w.start)}</span>${bodySvg(levels)}<span class="tile-foot"><b>${esc(w.name)}</b>${duration(workoutMinutes(w))}</span></button>`;
}

export function trend(change, label) {
  if (change == null) return '';
  const p = Math.round(change * 100);
  if (p === 0) return `<span class="trend">Same as ${label}</span>`;
  return `<span class="trend">${p > 0 ? '▲' : '▼'} ${Math.abs(p)}% vs ${label}</span>`;
}

const addButton = (day) => `<button class="btn primary" data-act="go" data-to="plan/${day.id}">Add exercises</button>`;
function dayCard(day, { today, done }) {
  const active = S.active?.dayId === day.id;
  const levels = mapLevels(muscleSets(day.slots.filter((s) => !s.optional), exs(), (s) => s.sets));
  const main = day.slots.filter((s) => !s.optional);
  const sets = main.reduce((n, s) => n + target(s).plan.sets, 0);
  const tag = active ? 'In progress' : done ? 'Done this week' : today ? 'Today' : '';
  return `<article class="day-card${today ? ' today' : ''}" data-day="${day.id}">
    <button class="day-open" data-act="go" data-to="day/${day.id}" aria-label="See ${esc(day.name)}">
      <span class="day-top"><span>${WEEKDAYS[day.weekday]}</span>${tag ? `<span class="tag${done && !active ? ' ok' : ''}">${tag}</span>` : ''}</span>
      ${bodySvg(levels)}
      <strong>${esc(day.name)}</strong>
      <span class="muted">${plural(main.length, 'exercise')}, ${plural(sets, 'set')}</span>
    </button>
    ${active || day.slots.length ? `<button class="btn ${done && !active ? '' : 'primary'}" data-act="start" data-day="${day.id}">${active ? 'Resume' : done ? 'Start again' : 'Start'}</button>` : addButton(day)}
    ${active ? '<button class="btn" data-act="finish">Finish workout now</button><button class="link danger" data-act="discard">Discard workout</button>' : ''}
  </article>`;
}

export function home() {
  const done = doneThisWeek();
  const { today } = suggestedDay();
  const days = S.routine.days;
  const recent = S.workouts.slice(-3).reverse();
  const now = Date.now();
  const range = periodRange('week', now, S.routine.block);
  const t = periodTotals(S.workouts, exs(), 'volume', range);
  const changes = weightChanges(S.workouts, exs(), eq(), range.from, range.to);
  const ups = changes.filter((c) => c.change === 'up').length;
  const recs = allRecords(S.workouts, exs()).filter((r) => r.t >= range.from).length;
  const max = Math.max(...t.bars.map((b) => b.value), 1);
  const notice = isAndroid ? (copies.ok ? '' : '<button class="notice" data-act="backup"><b>The automatic copy failed</b><span>Tap to save one yourself.</span></button>')
    : backupDue() ? `<button class="notice" data-act="backup"><b>Back up your workouts</b><span>They are only on this phone. It takes one tap.</span></button>` : '';
  return `<header class="home-head"><div><h1>${hasRoutine() ? esc(weekText()) : 'Add your routine'}</h1></div><button class="round" data-act="go" data-to="settings" aria-label="Settings">${icon('gear')}</button></header>
  ${notice}
  ${hasRoutine() ? `<section class="carousel" id="days" aria-label="Your days">${days.map((d) => dayCard(d, { today: d === today, done: done.has(d.id) })).join('')}</section>
  <nav class="week-dots" aria-label="This week">${days.map((d) => `<button data-act="show-day" data-day="${d.id}" class="${done.has(d.id) ? 'done' : d === today ? 'now' : ''}" aria-label="${WEEKDAYS[d.weekday]}, ${done.has(d.id) ? 'done' : 'pending'}">${WEEKDAYS[d.weekday].slice(0, 3)}<i>${done.has(d.id) ? icon('check') : ''}</i></button>`).join('')}</nav>
  ${today ? '' : '<p class="rest-day">Rest day. The next pending workout is ready if you want it.</p>'}` : choicesHtml()}
  ${hasRoutine() || S.workouts.length ? `<section><div class="sec-head"><h2>Past workouts</h2>${recent.length ? '<button data-act="go" data-to="history">See all</button>' : ''}</div>
    ${recent.length ? `<div class="grid">${recent.map(historyTile).join('')}</div>` : '<p class="empty">Your finished workouts appear here, with the muscles you trained in blue.</p>'}</section>
  <section><div class="sec-head"><h2>Progress this week</h2><button data-act="go" data-to="progress">See all</button></div>
    <button class="card prog-card" data-act="go" data-to="progress">
      <span class="grow"><span class="num-l">${kg(t.total)} <small>kg lifted</small></span>${trend(t.change, 'last week so far')}
      <span class="facts"><span><b>${ups}</b> ${ups === 1 ? 'weight goes up' : 'weights go up'}</span><span><b>${recs}</b> ${recs === 1 ? 'record' : 'records'}</span></span></span>
      <svg class="spark" viewBox="0 0 84 56" aria-hidden="true">${t.bars.map((b, i) => `<rect x="${i * 12}" y="${54 - Math.max(2, (b.value / max) * 52)}" width="8" height="${Math.max(2, (b.value / max) * 52)}" rx="2" class="${b.value ? 'on' : ''}"/>`).join('')}</svg>
    </button></section>` : ''}`;
}

export function afterHome() {
  if (!hasRoutine()) return;
  const { day } = suggestedDay();
  showDay((dayOf(S.active?.dayId) ?? day).id, false);
}
export function showDay(id, smooth = true) {
  const box = document.getElementById('days');
  const card = box?.querySelector(`[data-day="${id}"]`);
  if (card) box.scrollTo({ left: card.offsetLeft - (box.clientWidth - card.offsetWidth) / 2, behavior: smooth ? 'smooth' : 'instant' });
}

export function day(id) {
  const d = dayOf(id);
  if (!d) return topBar('Day not found');
  const active = S.active?.dayId === id;
  const row = (s) => {
    const ex = exOf(chosenEx(s));
    const t = target(s);
    if (!t.plan.sets) return '';
    return `<button class="row" data-act="go" data-to="exercise/${ex.id}"><span class="grow"><b>${esc(ex.name)}</b><small>${plural(t.plan.sets, 'set')}${warmText(s, ex)}, ${rangeText({ ...s, kind: ex.kind, uni: ex.uni })}${t.plan.caps ? `, ${rpeText(t.plan.caps)}` : ''}</small></span><span class="row-val">${['up', 'down'].includes(t.change) ? changeMark(t.change) : ''}${esc(targetText(ex, t))}</span></button>`;
  };
  const opt = d.slots.filter((s) => s.optional);
  return `${topBar(dayTitle(d))}
  <p class="muted lead">${weekText()}</p>
  ${d.warmup.length ? `<details class="card fold"><summary>Warm-up <small>${plural(d.warmup.length, 'step')}</small></summary>${stretchList(d.warmup)}</details>` : ''}
  <div class="list">${d.slots.filter((s) => !s.optional).map(row).join('')}</div>
  ${opt.length ? `<h3 class="list-title">Optional, skip if tired</h3><div class="list">${opt.map(row).join('')}</div>` : ''}
  ${d.cooldown.length ? `<details class="card fold"><summary>Stretches for the end <small>${plural(d.cooldown.length, 'stretch', 'stretches')}</small></summary>${stretchList(d.cooldown)}</details>` : ''}
  <div class="sticky">${active || d.slots.length ? `<button class="btn primary" data-act="start" data-day="${id}">${active ? 'Resume' : 'Start'}</button>` : addButton(d)}</div>`;
}

export const homeActions = {
  'show-day': (d) => showDay(d.day),
  async start(d) {
    if (S.active?.dayId !== d.day && !dayOf(d.day).slots.some((s) => target(s).plan.sets)) { toast('This day has no sets in a lighter week.'); return; }
    if (S.active && S.active.dayId !== d.day) {
      const logged = S.active.entries.some((e) => e.sets.length || e.warm?.length);
      if (logged) {
        const go = await confirmSheet('A workout is still open', `${S.active.name} has sets logged. Finish it before starting another.`, `Go to ${S.active.name}`);
        if (go) app.go('train');
        return;
      }
      S.active = null;
    }
    if (!S.active) await startWorkout(d.day);
    app.go('train');
  },
};
