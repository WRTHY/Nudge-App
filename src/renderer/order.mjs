// Ordering for drag and drop. Pure, so it's easy to test.
import { daysSince, isRecurring } from './scoring.mjs';

/**
 * Where an item stands: 'todo' (New), 'doing' (Ongoing) or 'done' (Finished). Worked on means
 * Ongoing, unless you set it back to New since; picking Ongoing counts even before any work.
 */
export function rowState(i) {
  if (i.doneAt) return 'done';
  if (isRecurring(i) || i.stage === 'ongoing') return 'doing';
  const worked = i.lastTouched != null && (i.stage !== 'new' || i.lastTouched > (i.stageAt ?? 0));
  return worked ? 'doing' : 'todo';
}

/** Stalest first: never-touched items, then longest idle; ties by age. */
const byStaleness = (now) => (a, b) =>
  (daysSince(b.lastTouched, now) ?? 1e9) - (daysSince(a.lastTouched, now) ?? 1e9) || a.createdAt - b.createdAt;

/**
 * The open rows of one section, in display order: In progress first, then To do.
 * Within each group, a section nobody has dragged in stays stalest first. Once it has a
 * manual order, new or newly moved items (no position yet) sit at the top of their group
 * so they're seen, then the dragged order.
 */
export function sectionRows(items, sectionId, now = Date.now()) {
  const rows = items.filter((i) => i.sectionId === sectionId && !i.doneAt);
  const loose = rows.filter((i) => i.position == null).sort(byStaleness(now));
  const placed = rows.filter((i) => i.position != null).sort((a, b) => a.position - b.position || a.id - b.id);
  const ordered = [...loose, ...placed];
  return [...ordered.filter((i) => rowState(i) === 'doing'), ...ordered.filter((i) => rowState(i) === 'todo')];
}

/** What was finished in a section lately, newest first. */
export function doneRows(items, sectionId, now = Date.now(), days = 30) {
  return items.filter((i) => i.sectionId === sectionId && i.doneAt && i.doneAt > now - days * 86400000)
    .sort((a, b) => b.doneAt - a.doneAt);
}

export const isManual = (items, sectionId) => items.some((i) => i.sectionId === sectionId && !i.doneAt && i.position != null);

/** ids with `id` moved to sit just before `beforeId` (or at the end when beforeId is null). */
export function moveId(ids, id, beforeId) {
  if (beforeId === id) return [...ids];
  const out = ids.filter((x) => x !== id);
  const at = beforeId == null ? -1 : out.indexOf(beforeId);
  if (at < 0) out.push(id); else out.splice(at, 0, id);
  return out;
}
