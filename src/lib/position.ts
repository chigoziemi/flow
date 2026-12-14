/**
 * Ordering uses fractional positions: a moved row gets the midpoint of its
 * new neighbours, so only that one row is written.
 */
export function positionBetween(before: number | undefined, after: number | undefined) {
  if (before === undefined && after === undefined) return 1;
  if (before === undefined) return after! - 1;
  if (after === undefined) return before + 1;
  return (before + after) / 2;
}

export function byPosition<T extends { position: number }>(a: T, b: T) {
  return a.position - b.position;
}
