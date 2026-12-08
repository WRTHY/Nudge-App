// The progress bar on a card and at the end of a timer: red on the left, green on the right, and a
// small handle you drag to say how close it feels. The handle follows on a spring, so it carries a
// little momentum and settles; on the way to the green it gets restless (it shakes, swells and
// glows more the closer it gets), and letting go in the green marks the card done.
//
// One listener on the document drives every bar, so the app can re-render rows freely.

import { GREEN, eagerness, progressHue, progressText } from './task.mjs';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/** A bar for an item at `p` (0-100). `big` is the one shown when a timer ends. */
export function progressHtml(item, p, { big = false, where = 'row' } = {}) {
  const v = Math.round(p);
  return `<div class="prog${big ? ' big' : ''}${v >= GREEN ? ' in-green' : ''}" role="slider" tabindex="0" data-testid="progress" data-id="${item.id}" data-where="${where}"
    data-value="${v}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${v}" aria-valuetext="${esc(progressText(v))}"
    aria-label="How close ${esc(item.title)} is to done" title="${esc(progressText(v))}. Drag into the green to finish.">
    <span class="prog-track"><i class="prog-fill"></i><i class="prog-goal"></i></span><span class="prog-knob"></span></div>`;
}

/** Paint a bar at `p`, with how restless and how fast the handle is right now. */
function paint(el, p, { eager = 0, vel = 0, t = 0, dragging = false } = {}) {
  el.style.setProperty('--p', `${Math.min(100, Math.max(0, p))}%`);
  el.style.setProperty('--hue', String(progressHue(p)));
  el.style.setProperty('--eager', eager.toFixed(3));
  el.classList.toggle('in-green', p >= GREEN);
  const knob = el.querySelector('.prog-knob');
  if (!knob) return;
  // Squash and stretch with speed; a shake that grows (in size and in tempo) with eagerness.
  const s = Math.min(0.45, Math.abs(vel) * 0.05);
  const amp = eager * (el.classList.contains('big') ? 3.2 : 2.2);
  const hz = 14 + eager * 22;
  const dx = amp ? Math.sin(t * hz) * amp : 0;
  const dy = amp ? Math.cos(t * hz * 1.3) * amp * 0.5 : 0;
  const rot = amp ? Math.sin(t * hz * 0.7) * eager * 9 : 0;
  const grow = (dragging ? 1.18 : 1) + eager * 0.3;
  knob.style.transform = `translate(calc(-50% + ${dx.toFixed(2)}px), calc(-50% + ${dy.toFixed(2)}px)) rotate(${rot.toFixed(2)}deg) scale(${(grow * (1 + s)).toFixed(3)}, ${(grow * (1 - s * 0.6)).toFixed(3)})`;
}

/** Set up every bar on every render (CSP: no inline styles in the HTML, so the CSSOM does it). */
export function paintAll(root = document) {
  for (const el of root.querySelectorAll('.prog')) paint(el, Number(el.dataset.value) || 0);
}

/**
 * Wire the bars. `onCommit(id, value, el)` runs when a value is let go of (value 100 means done:
 * it was let go in the green). Returns `busy()`, true while a bar is held or still settling, so the
 * app can hold its re-render until then.
 */
export function installProgress({ onCommit, reduceMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches }) {
  let live = null; // { el, pos, vel, target, held, start, id }
  let keyTimer = 0;

  const valueAt = (el, x) => {
    const r = el.querySelector('.prog-track').getBoundingClientRect();
    return Math.min(100, Math.max(0, ((x - r.left) / r.width) * 100));
  };

  function frame(now, L) {
    if (!L || live !== L) return; // let go of, or replaced by a newer bar
    const still = reduceMotion();
    if (still) { L.pos = L.target; L.vel = 0; }
    else {
      // A soft spring: it trails the pointer, overshoots a touch, and settles.
      L.vel = L.vel * 0.7 + (L.target - L.pos) * 0.2;
      L.pos += L.vel;
    }
    const wasGreen = L.el.classList.contains('in-green');
    paint(L.el, L.pos, { eager: still ? 0 : eagerness(L.pos), vel: L.vel, t: (now - L.start) / 1000, dragging: L.held });
    if (!wasGreen && L.pos >= GREEN) {
      L.el.classList.remove('arrive'); void L.el.offsetWidth; L.el.classList.add('arrive'); // the pop as it lands in the green
    }
    L.el.setAttribute('aria-valuenow', String(Math.round(L.pos)));
    L.el.setAttribute('aria-valuetext', progressText(L.pos));
    const settled = Math.abs(L.vel) < 0.02 && Math.abs(L.target - L.pos) < 0.05;
    if (!L.held && settled) {
      paint(L.el, L.target, {});
      live = null;
      onCommit(L.id, L.final, L.el);
      return;
    }
    requestAnimationFrame((t) => frame(t, L));
  }

  function begin(el, target, held) {
    const pos = Number(el.dataset.value) || 0;
    if (live && live.el !== el && !live.el.isConnected) live = null; // its row was re-drawn under it
    if (live && live.el !== el) return false;
    if (!live) {
      live = { el, pos, vel: 0, target, held, start: performance.now(), id: Number(el.dataset.id), final: pos };
      el.classList.add('held');
      const L = live;
      requestAnimationFrame((t) => frame(t, L));
    } else Object.assign(live, { target, held });
    return true;
  }

  function release() {
    if (!live) return;
    const L = live;
    L.held = false;
    L.el.classList.remove('held');
    // Let go in the green: it runs to the end. Anywhere else: it rests where you put it.
    L.final = L.target >= GREEN ? 100 : Math.round(L.target);
    L.target = L.final;
  }

  document.addEventListener('pointerdown', (e) => {
    const el = e.target.closest('.prog');
    if (!el || e.button !== 0) return;
    e.preventDefault(); // no text selection, no drag-and-drop of the row
    e.stopPropagation();
    if (!begin(el, valueAt(el, e.clientX), true)) return;
    el.setPointerCapture?.(e.pointerId);
    const move = (ev) => { if (live && live.el === el) live.target = valueAt(el, ev.clientX); };
    const up = () => {
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', up);
      release();
    };
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
  }, true);

  // Arrows nudge it by 5, Page keys by 20, Home and End go to the ends. It saves a moment after the last key.
  document.addEventListener('keydown', (e) => {
    const el = e.target.closest?.('.prog');
    if (!el) return;
    const steps = { ArrowRight: 5, ArrowUp: 5, ArrowLeft: -5, ArrowDown: -5, PageUp: 20, PageDown: -20 };
    const cur = live && live.el === el ? live.target : Number(el.dataset.value) || 0;
    let next = null;
    if (e.key in steps) next = cur + steps[e.key];
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = 100;
    if (next == null) return;
    e.preventDefault();
    next = Math.min(100, Math.max(0, next));
    begin(el, next, true);
    clearTimeout(keyTimer);
    keyTimer = setTimeout(release, next >= GREEN ? 150 : 600);
  });

  return { busy: () => !!live };
}
