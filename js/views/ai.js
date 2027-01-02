// A routine from any AI chat: copy the instructions, paste the answer, look at it, use it.
import { S, app, exs, hasRoutine, applyRoutine, fitStarts } from '../store.js';
import { esc, plural, mmss, topBar, openSheet, closeSheet, sheetHead, toast, rangeText, rpeText, dayTitle, longDate, once } from '../ui.js';
import { instructions, EXAMPLE } from '../instructions.js';
import { readAnswer, buildRoutine, checkFile, DraftErrors } from '../draft.js';
import { blockStart } from '../progression.js';
import { isAndroid, send } from '../native.js';
import { WEEKDAYS } from './days.js';

let pasted = '', problems = [];

const ownExercises = () => Object.fromEntries(Object.entries(exs()).filter(([id]) => !S.library[id]));
const lang = () => S.settings.lang ?? 'es';

export const ai = () => `${topBar('Use an AI chat')}
  <section class="card pad step"><h2>1. Copy the instructions</h2><p class="muted">They hold Carga's exercises and the format. Never your workouts.</p>
    <button class="btn primary" data-act="copy-ai">Copy the instructions</button></section>
  <section class="card pad step"><h2>2. Paste them in your AI chat</h2><p class="muted">Add a photo, a file or the text of your routine. Claude, ChatGPT, Gemini and others work. Answer its questions, then copy its last answer.</p></section>
  <section class="card pad step fields"><h2>3. Paste its answer here</h2>
    <textarea id="answer" rows="6" data-input="ai-answer" aria-label="The answer of the chat" placeholder="The whole answer" autocapitalize="off" autocomplete="off" spellcheck="false">${esc(pasted)}</textarea>
    <div id="problems" role="status">${problemsHtml()}</div>
    <button class="btn" data-act="check-answer">Check routine</button></section>`;

const problemsHtml = () => (problems.length ? `<p><b>Carga can't use this yet</b></p><ul>${problems.map((p) => `<li>${esc(p)}</li>`).join('')}</ul>
  ${pasted.includes('{') ? '<button class="btn" data-act="copy-problems">Copy for the AI</button>' : ''}` : '');

/** Called right inside the tap: an iPhone refuses the clipboard later. */
async function copyText(text, el) {
  if (isAndroid) send('copy', { text });
  else {
    try { await navigator.clipboard.writeText(text); } catch {
      openSheet(`${sheetHead('Copy this text.')}<div class="fields"><textarea rows="12" readonly aria-label="Text to copy">${esc(text)}</textarea></div>`);
      const box = document.querySelector('#sheet textarea');
      box.focus(); box.setSelectionRange(0, box.value.length);
      return;
    }
  }
  el.textContent = 'Copied';
}

/** A draft, or a whole routine file, as { routine, assumed, warnings }. */
function readRoutine(text) {
  const found = readAnswer(text);
  if (JSON.stringify(found) === JSON.stringify(JSON.parse(EXAMPLE))) throw new Error('These are the instructions. Paste here what the chat answered.');
  if (!found.block) return buildRoutine(found, { library: S.library, own: ownExercises(), lang: lang(), today: new Date(Date.now()) });
  const { errors, warnings } = checkFile(found);
  if (errors.length) throw new DraftErrors(errors);
  return { routine: found, assumed: [], warnings };
}

/** Shows a routine before anything is saved. Resolves to whether they want it. */
export function previewSheet({ routine: r, assumed, warnings }) {
  const row = (s) => {
    const ex = r.exercises[s.ex];
    const parts = [plural(s.sets, 'set'), rangeText({ ...s, kind: ex.kind, uni: ex.uni }), s.rpe ? rpeText([s.rpe[1], s.rpeLast]) : '', s.rest ? `rest ${mmss(s.rest)}` : '', s.optional ? 'optional' : ''];
    return `<div class="row"><span class="grow"><b>${esc(ex.name)}</b><small>${parts.filter(Boolean).join(', ')}</small>${s.start ? `<small>Starts at ${esc(s.start.w)} kg × ${esc(s.start.reps)}</small>` : ''}${s.note ? `<small>${esc(s.note)}</small>` : ''}</span>
      ${s.warm?.length ? `<span class="row-val" aria-label="${plural(s.warm.length, 'warm-up set')}"><i class="warm-mark">W</i>${s.warm.length}</span>` : ''}</div>`;
  };
  const extras = (d) => [d.warmup.length ? `Warm-up: ${plural(d.warmup.length, 'step')}` : '', d.cooldown.length ? `Stretches: ${d.cooldown.length}` : ''].filter(Boolean).join('. ');
  const list = (title, items) => (items.length ? `<h3>${title}</h3><ul>${items.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : '');
  const light = r.block.phases.filter((p) => p === 'deload').length;
  return new Promise((resolve) => {
    let out = false;
    openSheet(`${sheetHead('Is this your routine?', r.name)}<div class="preview">
      <p class="muted">Starts ${longDate(blockStart(r.block))}. ${plural(r.block.phases.length, 'week')}${light ? `, ${light} lighter` : ''}.</p>
      ${list('Check this', warnings)}
      ${r.days.map((d) => `<h3>${esc(dayTitle(d))} <span class="muted">${WEEKDAYS[d.weekday]}</span></h3><div class="list">${d.slots.map(row).join('')}</div>${extras(d) ? `<p class="muted small">${extras(d)}</p>` : ''}`).join('')}
      ${list('Carga assumed', assumed)}
      ${hasRoutine() ? `<p>It replaces your ${plural(S.routine.days.length, 'day')}. Your history and weights stay.</p>` : ''}</div>
      <button class="btn primary" id="yes">Use this routine</button><button class="btn" data-act="close-sheet">Cancel</button>`, { closed: () => resolve(out) });
    document.getElementById('yes').onclick = () => { out = true; closeSheet(); };
  });
}
/** Shows it and, if they want it, starts using it. Returns whether it is in use. */
export async function offerRoutine(found) {
  const { routine, changed } = fitStarts(found.routine);
  const assumed = [...found.assumed, ...(changed ? [`Starting weights changed to ones your gym has, on ${plural(changed, 'exercise')}`] : [])];
  if (!(await previewSheet({ ...found, routine, assumed }))) return false;
  if (!(await applyRoutine(routine))) return false;
  app.go('home'); toast('New routine ready.');
  return true;
}

export const aiActions = {
  'copy-ai': (_, el) => copyText(instructions({ library: S.library, own: ownExercises(), lang: lang() }), el),
  'copy-problems': (_, el) => copyText(`Carga found these problems. Fix them and write the whole block again:\n- ${problems.join('\n- ')}`, el),
  'check-answer': once(async () => {
    let found = null;
    problems = [];
    try { found = readRoutine(pasted); } catch (e) {
      if (e instanceof TypeError) console.error(e);
      problems = e.list ?? [e instanceof TypeError ? 'The block has a writing mistake. Ask the chat to write the whole block again.' : e.message];
    }
    const box = document.getElementById('problems');
    box.innerHTML = problemsHtml();
    if (!found) { box.scrollIntoView({ block: 'nearest' }); return; }
    if (await offerRoutine(found)) pasted = '';
  }),
};
export const aiInputs = { 'ai-answer'(v) { pasted = v; } };
