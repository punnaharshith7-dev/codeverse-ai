// A positive direction follows a resolved import. Impact moves the other way,
// along edges advancing exactly one level in the reverse breadth-first search.
export function direction(
  source: string,
  target: string,
  selected: string,
  distance?: Record<string, number>,
) {
  if (!distance) return source === selected || target === selected ? 1 : 0
  if (!Object.hasOwn(distance, source) || !Object.hasOwn(distance, target)) return 0
  return distance[source] === distance[target] + 1 ? -1 : 0
}
