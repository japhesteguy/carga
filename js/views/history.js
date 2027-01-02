import { S, app, exs, exOf, eq, saveWorkout, removeWorkout } from '../store.js';
import { esc, icon, plural, duration, longDate, topBar, changeMark, openSheet, closeSheet, sheetHead, confirmSheet, toast, rangeText } from '../ui.js';
import { bodySvg } from '../bodymap.js';
import { muscleSets, mapLevels, MUSCLES, workoutMinutes, workoutSets, workoutVolume, setText, allRecords } from '../stats.js';
import { replay, trackSessions } from '../progression.js';
import { weightText } from '../equipment.js';
import { historyTile } from './home.js';

const PAGE = 30;
let shown = PAGE;

export function history() {
  const all = [...S.workouts].reverse();
  return `${topBar('History', { back: false })}
  ${all.length ? `<div class="grid">${all.slice(0, shown).map(historyTile).join('')}</div>${all.length > shown ? '<button class="btn" data-act="more-history">Show older workouts</button>' : ''}`
    : `<div class="empty-page">${bodySvg({}, 'front', 'Empty muscle map')}<p>No workouts yet. Finish one and it appears here, with the muscles you trained in blue.</p><button class="btn primary" data-act="go" data-to="home">Go to Home</button></div>`}`;
}

export function detail(id) {
  const w = S.workouts.find((x) => x.id === +id);
  if (!w) return topBar('Workout not found');
  const muscles = muscleSets(w.entries, exs());
  const levels = mapLevels(muscles);
  const recs = new Set(allRecords(S.workouts, exs()).filter((r) => r.workoutId === w.id).map((r) => r.exId));
  const list = Object.entries(muscles).filter(([, m]) => m.direct).sort((a, b) => b[1].direct - a[1].direct);
  const entry = (e, i) => {
    const ex = exOf(e.exId);
    const st = replay(trackSessions(S.workouts, e.exId, e.lo, e.hi).filter((s) => s.start <= w.start), ex, eq());
    const goal = e.target?.reps?.length ? `Target ${e.target.w != null ? `${weightText(ex, e.target.w)} × ` : ''}${[...new Set(e.target.reps)].join(', ')}` : rangeText({ ...e, uni: ex.uni });
    const outcome = e.counts === false ? "Doesn't change your next weight."
      : st.change === 'up' ? `Goes up to ${weightText(ex, st.w)}.` : st.change === 'down' ? `Goes down to ${weightText(ex, st.w)}.` : st.reason;
    return `<section class="card entry"><button class="entry-head" data-act="go" data-to="exercise/${e.exId}"><b>${esc(ex.name)}</b>${recs.has(e.exId) ? `<span class="gold">${icon('trophy')}</span>` : ''}${icon('next')}</button>
      <small class="muted">${esc(goal)}</small>
      <div class="chips">${(e.warm ?? []).map((s, j) => `<button data-act="edit-past" data-warm="1" data-w="${w.id}" data-e="${i}" data-s="${j}" aria-label="Warm-up set ${j + 1}, ${esc(setText(ex, s))}"><b><i class="warm-mark">W</i>${esc(setText(ex, s))}</b></button>`).join('')}${e.sets.map((s, j) => `<button data-act="edit-past" data-w="${w.id}" data-e="${i}" data-s="${j}"><b>${s.fail ? '<i class="fail-mark">F</i>' : ''}${esc(setText(ex, s))}</b>${s.rpe != null ? `<small>RPE ${s.rpe}</small>` : ''}</button>`).join('')}</div>
      <p class="outcome">${['up', 'down'].includes(st.change) && e.counts !== false ? changeMark(st.change) : ''}${esc(outcome)}</p></section>`;
  };
  return `${topBar(w.name, { right: `<button class="round" data-act="delete-workout" data-id="${w.id}" aria-label="Delete workout">${icon('trash')}</button>` })}
  <p class="muted lead">${longDate(w.start)}${w.week ? `, week ${w.week}` : ''}</p>
  <div class="card bodies">${bodySvg(levels, 'front')}${bodySvg(levels, 'back')}<ul>${list.map(([m, v]) => `<li><i class="lv${levels[m]}"></i>${MUSCLES[m]}<b>${v.direct}</b></li>`).join('')}</ul></div>
  <div class="stats"><div><b>${duration(workoutMinutes(w))}</b><span>time</span></div><div><b>${workoutSets(w)}</b><span>sets</span></div><div><b>${Math.round(workoutVolume(w, exs())).toLocaleString('en')}</b><span>kg lifted</span></div></div>
  <p class="muted small">Tap a set to correct it. Your next targets update by themselves.</p>
  ${w.entries.map(entry).join('')}`;
}

function editSheet(d) {
  const w = S.workouts.find((x) => x.id === +d.w);
  const e = w.entries[+d.e];
  const list = d.warm ? e.warm : e.sets;
  const s = list[+d.s];
  const ex = exOf(e.exId);
  const loaded = e.kind === 'load' || e.kind === 'distance';
  const neg = ex.equip === 'bodyload';
  openSheet(`${sheetHead(d.warm ? 'Warm-up set' : `Set ${+d.s + 1}`, ex.name)}<form id="edit-set" class="fields">
    ${loaded ? `<label><span>Weight, kg${neg ? ' (minus means help)' : ''}</span><input name="w" inputmode="${neg ? 'text' : 'decimal'}" autocomplete="off" value="${s.w ?? ''}"></label>` : ''}
    <label><span>${e.kind === 'time' ? 'Seconds' : e.kind === 'distance' ? 'Metres' : 'Reps'}</span><input name="reps" inputmode="numeric" autocomplete="off" value="${s.reps}"></label>
    ${e.caps && !d.warm ? `<label><span>RPE</span><select name="rpe"><option value="">Not logged</option>${[6, 7, 8, 9, 10].map((n) => `<option ${s.rpe === n ? 'selected' : ''}>${n}</option>`).join('')}</select></label>` : ''}
    <button class="btn primary">Save changes</button></form><button class="btn danger" id="del-set">Delete set</button>`);
  const finish = async (msg) => {
    if (!w.entries.some((x) => x.sets.length)) { await removeWorkout(w.id); closeSheet(); app.go('history'); toast('Workout deleted, it had no sets left.'); return; }
    await saveWorkout(w); closeSheet(); app.render(); toast(msg);
  };
  document.getElementById('edit-set').onsubmit = (ev) => {
    ev.preventDefault();
    const f = new FormData(ev.target);
    const num = (v) => parseFloat(String(v).replace(',', '.'));
    const reps = Math.round(num(f.get('reps')));
    const kg = loaded ? num(f.get('w')) : null;
    if (!(reps > 0 && reps <= 600) || (loaded && !(kg <= 600 && kg >= (neg ? -200 : 0)))) { toast('Check the numbers.'); return; }
    s.reps = reps;
    if (loaded) s.w = kg;
    if (e.caps && !d.warm) { s.rpe = f.get('rpe') ? +f.get('rpe') : null; if (s.rpe !== 10) delete s.fail; }
    finish('Set updated.');
  };
  document.getElementById('del-set').onclick = () => {
    list.splice(+d.s, 1);
    if (!e.sets.length) w.entries.splice(+d.e, 1);
    finish('Set deleted.');
  };
}

export const historyActions = {
  'more-history'() { shown += PAGE; app.render(); },
  'edit-past': editSheet,
  async 'delete-workout'(d) {
    const w = S.workouts.find((x) => x.id === +d.id);
    if (!(await confirmSheet('Delete this workout?', `${w.name}, ${longDate(w.start)}, ${plural(workoutSets(w), 'set')}. This cannot be undone.`, 'Delete workout', true))) return;
    await removeWorkout(w.id);
    app.go('history');
    toast('Workout deleted.');
  },
};
