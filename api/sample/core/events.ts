import { audit } from '../services/audit'
export type Event = { kind: string; id: string }
const listeners = new Set<(e: Event) => void>()
export function subscribe(fn: (e: Event) => void) {
  listeners.add(fn)
  return () => listeners.delete(fn)
}
export function publish(event: Event) {
  if (!event.id) throw new Error('Missing event ID')
  for (const fn of listeners) fn(event)
  if (event.kind !== 'audit') audit(event)
}
