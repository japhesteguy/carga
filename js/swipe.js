// Swipe a set to the left to show its Delete button. Up and down still scrolls.
const OPEN = -92; // as wide as .swipe-delete

export function swipeRows() {
  let drag = null; // { row, set, id, x, y, from, on }
  let swiped = false; // the tap that ends a swipe must not press anything
  const settle = (row, open) => { row.classList.remove('moving'); row.classList.toggle('open', open); row.querySelector('.set').style.transform = ''; };

  document.addEventListener('pointerdown', (e) => {
    const row = e.target.closest?.('.set-row');
    for (const other of document.querySelectorAll('.set-row.open')) if (other !== row) settle(other, false);
    drag = null;
    if (!row || !e.isPrimary || e.button || e.target.closest('.swipe-delete')) return;
    drag = { row, set: row.querySelector('.set'), id: e.pointerId, x: e.clientX, y: e.clientY, from: row.classList.contains('open') ? OPEN : 0, on: false };
  });
  document.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (!drag.on) {
      if (Math.abs(dy) > 10 && Math.abs(dy) >= Math.abs(dx)) { drag = null; return; }
      if (Math.abs(dx) < 10) return;
      drag.on = true;
      drag.row.classList.add('moving');
      try { drag.row.setPointerCapture(e.pointerId); } catch { /* the finger is already up */ }
    }
    drag.at = Math.max(OPEN * 1.2, Math.min(0, drag.from + dx));
    drag.set.style.transform = `translateX(${drag.at}px)`;
  });
  const end = (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const { row, on, at, from } = drag;
    drag = null;
    if (!on && !from) return; // a plain tap
    settle(row, on && (e.type === 'pointercancel' ? from < 0 : at < OPEN / 2));
    swiped = true;
    setTimeout(() => { swiped = false; }, 60);
  };
  document.addEventListener('pointerup', end);
  document.addEventListener('pointercancel', end);
  window.addEventListener('click', (e) => { if (swiped) { swiped = false; e.stopPropagation(); e.preventDefault(); } }, true);
}
