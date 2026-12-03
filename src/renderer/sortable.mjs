// Drag and drop for the Today lists, driven by pointer events rather than HTML5 drag and drop.
//
// Pick a row or section up by its grip. A lifted copy follows the pointer, and the real element
// stays in the list as a soft gray gap that moves to wherever it will land. Everything else
// slides out of the way (FLIP), so nothing jumps. Esc, a lost window or dropping outside a
// section puts it back.
//
//   rows      .row / .inbox-row with [data-id], into any #sections .section
//   sections  #sections > .section, reordered in the grid by swapping as you pass over them
//
// HTML5 drag and drop was the old way. It never worked well here: the drop line became a grid
// item in the multi-column layout and pushed sections around, dropping over a text box pasted
// the id into it, and any re-render cancelled the drag.

const GRIP = '[data-drag-handle]';
const ROWS = '.row[data-id], .inbox-row[data-id]';
const LIFT_AFTER = 4; // px of movement before a press becomes a drag, so the grip can still be clicked
const EDGE = 64; // px from the top or bottom of the window where the page starts scrolling
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const SPRING = 'cubic-bezier(.34, 1.36, .64, 1)';

/**
 * @param {{ onDrop: (d: { kind: 'item'|'section', id: number, target?: number, before: number|null }) => void,
 *           onEnd?: () => void }} opts
 */
export function createSortable({ onDrop, onEnd = () => {} }) {
  let s = null; // the drag in progress

  const active = () => !!s;

  function press(e) {
    if (e.button !== 0 || s) return;
    const grip = e.target.closest(GRIP);
    if (!grip) return;
    const el = grip.closest('.row, .inbox-row, #sections > .section');
    if (!el) return;
    e.preventDefault(); // no text selection, no focus ring flash
    s = {
      kind: el.matches('.section') ? 'section' : 'item',
      el, grip, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY,
      lifted: false, home: { parent: el.parentNode, next: el.nextSibling }, over: null,
    };
    addEventListener('pointermove', move);
    addEventListener('pointerup', release);
    addEventListener('pointercancel', cancel);
    addEventListener('keydown', key, true);
    addEventListener('blur', cancel);
  }

  function lift() {
    const { el } = s;
    const r = el.getBoundingClientRect();
    const ghost = el.cloneNode(true);
    ghost.removeAttribute('data-testid');
    ghost.removeAttribute('id');
    ghost.classList.add('drag-ghost');
    ghost.setAttribute('aria-hidden', 'true');
    // Sections take their lamp colour from their place in the list; keep it on the copy.
    const cs = getComputedStyle(el);
    for (const v of ['--lamp', '--lamp-solid']) { const val = cs.getPropertyValue(v); if (val) ghost.style.setProperty(v, val); }
    // A row's copy gets a little padding so it reads as a card; sections already are one.
    const pad = s.kind === 'item' ? 10 : 0;
    ghost.style.width = `${r.width + pad * 2}px`;
    ghost.style.height = `${r.height}px`;
    document.body.appendChild(ghost);
    s.ghost = ghost;
    s.pad = pad;
    s.off = { x: s.x0 - r.left + pad, y: s.y0 - r.top };
    s.lifted = true;
    el.style.height = `${r.height}px`;
    el.classList.add('drag-source');
    document.body.classList.add('is-dragging', s.kind === 'item' ? 'dragging-item' : 'dragging-section');
    follow();
    requestAnimationFrame(() => ghost.classList.add('lifted'));
  }

  function follow() { s.ghost.style.translate = `${s.x - s.off.x}px ${s.y - s.off.y}px`; }

  function move(e) {
    if (!s) return;
    s.x = e.clientX; s.y = e.clientY;
    if (!s.lifted) {
      if (Math.hypot(s.x - s.x0, s.y - s.y0) < LIFT_AFTER) return;
      lift();
    }
    follow();
    place();
    autoScroll();
  }

  /* ---------- where it lands ---------- */

  function place() {
    const under = document.elementFromPoint(s.x, s.y);
    if (!under) return;
    if (s.kind === 'item') placeRow(under); else placeSection(under);
  }

  // Rows: the gap goes before the first row whose middle is below the pointer.
  function placeRow(under) {
    const sec = under.closest('#sections > .section');
    if (!sec) return; // off the lists: the gap stays where it last was
    const rows = [...sec.querySelectorAll(ROWS)].filter((r) => r !== s.el);
    const before = rows.find((r) => { const b = r.getBoundingClientRect(); return s.y < b.top + b.height / 2; }) || null;
    if (s.el.closest('#sections > .section') === sec && nextRow(sec) === before) return;
    // Taking an item out of the Inbox shortens everything above the sections. Scroll by the same
    // amount so the section under the pointer stays put instead of sliding up past it.
    const fromInbox = !!s.el.closest('#inbox');
    const top = sec.getBoundingClientRect().top;
    flip(() => {
      if (before) before.before(s.el);
      else if (rows.length) rows[rows.length - 1].after(s.el);
      else {
        const empty = sec.querySelector('.empty-row');
        if (empty) empty.before(s.el); else sec.appendChild(s.el);
      }
      // An Inbox item takes the height of a row once it's in a section.
      if (s.el.matches('.inbox-row')) s.el.style.height = `${rows[0]?.offsetHeight || 46}px`;
      if (fromInbox) { const shift = sec.getBoundingClientRect().top - top; if (shift) scrollBy(0, shift); }
    });
  }

  function nextRow(sec) {
    const all = [...sec.querySelectorAll(ROWS)];
    return all[all.indexOf(s.el) + 1] || null;
  }

  // Sections sit in a grid, so "above the middle" doesn't work. Passing over another section
  // swaps the gap to its other side, which reads naturally in any number of columns.
  function placeSection(under) {
    const box = document.getElementById('sections');
    if (under.closest('.add-section')) {
      if (s.el.nextElementSibling !== box.querySelector('.add-section')) flip(() => box.querySelector('.add-section').before(s.el));
      s.over = null;
      return;
    }
    const t = under.closest('#sections > .section');
    if (!t || t === s.el) { s.over = null; return; }
    if (t === s.over) return;
    s.over = t;
    const after = s.el.compareDocumentPosition(t) & Node.DOCUMENT_POSITION_FOLLOWING;
    flip(() => (after ? t.after(s.el) : t.before(s.el)));
  }

  // Measure, change, then slide everything from where it was to where it is now.
  function flip(change) {
    const els = [...document.querySelectorAll('#sections > .section, #sections .row[data-id], #sections .inbox-row[data-id], #inbox .inbox-row')];
    const was = new Map(els.map((x) => [x, x.getBoundingClientRect()]));
    const sectionOf = new Map(els.map((x) => [x, x.closest('#sections > .section')]));
    change();
    if (reduced()) return;
    const moved = new Map();
    for (const x of els) {
      const a = was.get(x), b = x.getBoundingClientRect();
      moved.set(x, { dx: a.left - b.left, dy: a.top - b.top });
    }
    for (const x of els) {
      if (x === s.el && s.kind === 'item') continue; // the gap just appears where it lands
      let { dx, dy } = moved.get(x);
      const sec = x.closest('#sections > .section');
      // A row rides along with its section; only animate what's left over.
      if (sec && sec !== x && sec === sectionOf.get(x)) { dx -= moved.get(sec).dx; dy -= moved.get(sec).dy; }
      if (Math.abs(dx) < 1 && Math.abs(dy) < 1) continue;
      for (const an of x.getAnimations()) if (an.id === 'flip') an.cancel();
      const an = x.animate([{ translate: `${dx}px ${dy}px` }, { translate: '0 0' }], { duration: 240, easing: SPRING });
      an.id = 'flip';
    }
  }

  /* ---------- scrolling while dragging ---------- */

  function autoScroll() {
    if (s.scrolling) return;
    const step = () => {
      if (!s || !s.lifted) return;
      const v = s.y < EDGE ? -Math.ceil((EDGE - s.y) / 4) : s.y > innerHeight - EDGE ? Math.ceil((s.y - (innerHeight - EDGE)) / 4) : 0;
      const before = scrollY;
      if (v) scrollBy(0, v);
      if (!v || scrollY === before) { s.scrolling = false; return; }
      place();
      requestAnimationFrame(step);
    };
    s.scrolling = true;
    requestAnimationFrame(step);
  }

  /* ---------- drop and cancel ---------- */

  function release(e) {
    if (!s) return;
    if (!s.lifted) { finish(); return; }
    e.preventDefault();
    swallowClick();
    const d = { kind: s.kind, id: Number(s.kind === 'item' ? s.el.dataset.id : s.el.dataset.section), before: null };
    if (s.kind === 'item') {
      const sec = s.el.closest('#sections > .section');
      if (!sec) { cancel(); return; } // never left the Inbox
      d.target = Number(sec.dataset.section);
      const next = nextRow(sec);
      d.before = next ? Number(next.dataset.id) : null;
    } else {
      const next = s.el.nextElementSibling?.closest('#sections > .section');
      d.before = next ? Number(next.dataset.section) : null;
    }
    settle(() => onDrop(d));
  }

  function cancel() {
    if (!s) return;
    if (!s.lifted) { finish(); return; }
    flip(() => s.home.parent.insertBefore(s.el, s.home.next));
    settle(() => {});
  }

  function key(e) {
    if (e.key !== 'Escape' || !s) return;
    e.preventDefault(); e.stopPropagation();
    cancel();
  }

  // The lifted copy springs into the gap, then the real one shows again.
  function settle(then) {
    detach();
    const { ghost, el } = s;
    const r = el.getBoundingClientRect();
    const done = () => {
      ghost.remove();
      el.classList.remove('drag-source');
      el.style.height = '';
      const kind = s.kind;
      s = null;
      document.body.classList.remove('is-dragging', 'dragging-item', 'dragging-section');
      then();
      onEnd(kind);
    };
    if (reduced()) { done(); return; }
    ghost.classList.remove('lifted');
    ghost.animate(
      [{ translate: ghost.style.translate }, { translate: `${r.left - s.pad}px ${r.top}px` }],
      { duration: 200, easing: SPRING, fill: 'forwards' },
    ).finished.then(done, done);
  }

  function finish() { detach(); s = null; }

  function detach() {
    removeEventListener('pointermove', move);
    removeEventListener('pointerup', release);
    removeEventListener('pointercancel', cancel);
    removeEventListener('keydown', key, true);
    removeEventListener('blur', cancel);
  }

  // The press started on a grip and ended somewhere else; don't let that count as a click.
  function swallowClick() {
    const stop = (e) => { e.stopPropagation(); e.preventDefault(); };
    addEventListener('click', stop, { capture: true, once: true });
    setTimeout(() => removeEventListener('click', stop, { capture: true }), 0);
  }

  document.addEventListener('pointerdown', press);
  return { active };
}
