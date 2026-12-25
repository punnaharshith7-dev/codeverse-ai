const entries: unknown[] = []
export function append(entry: unknown) { entries.push(entry) }
export function recent(limit = 10) { return entries.slice(-limit) }
