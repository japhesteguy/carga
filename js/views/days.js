// Building a routine in the app: choosing the days, and changing one of them.
import { S, app, dayOf, hasRoutine, applyRoutine, routineFromDays, addDay, editDay, removeDay, WEEK } from '../store.js';
import { plural, topBar, openSheet, closeSheet, sheetHead, confirmSheet, toast, field, pick, dayTitle, once } from '../ui.js';

export const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const chosen = new Set();

export const days = () => `${topBar('Build your routine')}<p class="muted lead">Which days do you train?</p>
  <div class="weekdays">${WEEK.map((d) => `<button class="btn" data-act="pick-day" data-day="${d}" aria-pressed="${chosen.has(d)}">${WEEKDAYS[d]}</button>`).join('')}</div>
  <p class="muted small">You can add the exercises next, and change the days later.</p>
  <button class="btn primary" data-act="create-days">Create my days</button>`;

function daySheet(id) {
  const d = dayOf(id);
  openSheet(`${sheetHead('Change this day')}<form id="day" class="fields">${field('Name', 'name', d.name, 'maxlength="40"')}
    ${pick('Weekday', 'weekday', WEEK.map((w) => [w, WEEKDAYS[w]]), d.weekday)}
    <button class="btn primary">Save changes</button></form><button class="btn danger" id="remove-day">Remove this day</button>`);
  document.getElementById('day').onsubmit = async (e) => {
    e.preventDefault();
    const f = new FormData(e.target), name = f.get('name').trim();
    if (!name) { toast('Write a name for this day.'); return; }
    await editDay(id, { name, weekday: +f.get('weekday') });
    closeSheet(); app.render(); toast('Changes saved.');
  };
  document.getElementById('remove-day').onclick = async () => {
    if (S.active?.dayId === id) { toast('Finish the open workout first.'); return; }
    if (!(await confirmSheet('Remove this day?', `${dayTitle(d)} leaves your routine with ${plural(d.slots.length, 'exercise')}. Its past workouts stay.`, 'Remove day', true))) return;
    await removeDay(id);
    app.go('routine'); toast('Day removed.');
  };
}

export const daysActions = {
  'pick-day'(d, el) {
    const day = +d.day;
    if (!chosen.delete(day)) chosen.add(day);
    el.setAttribute('aria-pressed', chosen.has(day));
  },
  'create-days': once(async () => {
    if (!chosen.size) { toast('Choose at least one day.'); return; }
    if (hasRoutine() && !(await confirmSheet('Replace your routine?', `It has ${plural(S.routine.days.length, 'day')}. Your history and weights stay.`, 'Replace it', true))) return;
    if (!(await applyRoutine(routineFromDays([...chosen])))) return;
    chosen.clear();
    app.go('routine');
  }),
  'add-day': once(async () => {
    const used = S.routine.days.map((d) => d.weekday);
    app.go(`plan/${await addDay(WEEK.find((w) => !used.includes(w)) ?? 1)}`);
  }),
  'edit-day': (d) => daySheet(d.day),
};
