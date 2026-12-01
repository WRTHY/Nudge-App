// Ordering for drag and drop. Pure, so it's easy to test.
import { daysSince } from './scoring.mjs';

/** Stalest first: never-touched items, then longest idle; ties by age. */
const byStaleness = (now) => (a, b) =>
  (daysSince(b.lastTouched, now) ?? 1e9) - (daysSince(a.lastTouched, now) ?? 1e9) || a.createdAt - b.createdAt;

/**
 * The rows of one section, in display order. A section nobody has dragged in stays
 * stalest first. Once it has a manual order, new or newly moved items (no position yet)
 * sit at the top so they're seen, then the dragged order.
 */
export function sectionRows(items, sectionId, now = Date.now()) {
  const rows = items.filter((i) => i.sectionId === sectionId && !i.doneAt);
  const loose = rows.filter((i) => i.position == null).sort(byStaleness(now));
  const placed = rows.filter((i) => i.position != null).sort((a, b) => a.position - b.position || a.id - b.id);
  return [...loose, ...placed];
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
