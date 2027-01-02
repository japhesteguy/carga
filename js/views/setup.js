// The first time: welcome, the gym, and the ways of adding a routine.
import { icon } from '../ui.js';

const choice = (title, text, attrs) => `<button class="row" ${attrs}><span class="grow"><b>${title}</b><small>${text}</small></span>${icon('next')}</button>`;
/** The three ways of adding a routine: in the setup, in Settings, and wherever there is none. */
export const choicesHtml = () => `<div class="list choices">
  ${choice('Use an AI chat', 'From a photo, a spreadsheet or text. Or ask it for a routine.', 'data-act="go" data-to="ai"')}
  ${choice('Build it here', 'Choose your days and exercises.', 'data-act="go" data-to="days"')}
  ${choice('Load a routine file', 'If someone sent you one.', 'data-act="load-routine"')}</div>`;
