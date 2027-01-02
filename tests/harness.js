export const results = [];
const queue = [];
export const test = (name, fn) => queue.push([name, fn]);
export const eq = (got, want) => {
  const [g, w] = [JSON.stringify(got), JSON.stringify(want)];
  if (g !== w) throw new Error(`got ${g}, expected ${w}`);
};
export const ok = (v, msg = 'expected true') => { if (!v) throw new Error(msg); };
export const throws = (fn, want) => {
  let got = 'nothing';
  try { fn(); } catch (e) { got = e.message; }
  if (got !== want) throw new Error(`got "${got}", expected "${want}"`);
};
export async function run() {
  for (const [name, fn] of queue) {
    try { await fn(); results.push({ name, pass: true }); } catch (e) { results.push({ name, pass: false, error: e.message }); }
  }
  const failed = results.filter((r) => !r.pass);
  document.body.innerHTML = `<h1>${results.length - failed.length} of ${results.length} passed</h1>`;
  for (const r of results) {
    const p = document.createElement('p');
    p.textContent = `${r.pass ? 'PASS' : 'FAIL'}  ${r.name}${r.error ? `: ${r.error}` : ''}`;
    if (!r.pass) p.style.color = 'crimson';
    document.body.append(p);
  }
}
