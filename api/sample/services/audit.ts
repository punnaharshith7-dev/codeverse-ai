import { publish, type Event } from '../core/events'
import { append } from '../store/log'
export function audit(event: Event) {
  append(event)
  publish({kind: 'audit', id: event.id})
}
