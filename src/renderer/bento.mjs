// Bento for Progress: every card packs into a grid of 4px rows, each spanning as many rows as it is
// tall, so cards of different heights sit snug with no holes under the short ones. The columns and
// what spans them are CSS (bento.css); this only measures heights. Below the breakpoint the page is
// a plain stack and the spans are cleared.

const GAP = 12;

/** Rows of `row` px a card `h` px tall takes, leaving a GAP under it. Pure, for tests. */
export const rowSpan = (h, row = 4) => Math.max(1, Math.ceil((h + GAP) / row));

/** The cards: children of the root, looking through wrappers that are display: contents. */
function cards(root) {
  const out = [];
  const walk = (el) => {
    for (const c of el.children) {
      if (getComputedStyle(c).display === 'contents') walk(c);
      else out.push(c);
    }
  };
  walk(root);
  return out;
}

export function layoutBento(root) {
  if (!root || root.hidden) return;
  const cs = getComputedStyle(root);
  const list = cards(root);
  if (cs.display !== 'grid') { for (const c of list) { c.style.gridRowEnd = ''; c.style.gridRowStart = ''; } return; }
  const row = parseFloat(cs.gridAutoRows) || 4;
  const tall = cs.getPropertyValue('--bento-tall').trim() === '1'; // the year grid runs down its own column
  let top = 1;
  for (const c of list) {
    if (c.hidden || getComputedStyle(c).display === 'none') continue;
    c.style.gridRowStart = '';
    c.style.gridRowEnd = '';
    const span = rowSpan(c.getBoundingClientRect().height, row);
    if (tall && c.dataset.bento === 'side') { c.style.gridRowStart = String(top); top += span; }
    c.style.gridRowEnd = `span ${span}`;
  }
}

/** Keep the layout right as the window or a card's content changes size. */
export function watchBento(root) {
  let queued = false;
  const again = () => { if (queued) return; queued = true; requestAnimationFrame(() => { queued = false; layoutBento(root); }); };
  new ResizeObserver(again).observe(root);
  window.addEventListener('resize', again);
  return again;
}
