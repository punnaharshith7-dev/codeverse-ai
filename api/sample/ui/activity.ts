import { subscribe } from '../core/events'
import { recent } from '../api/routes'
export const watch = (render: (entries: unknown[]) => void) =>
  subscribe(() => render(recent()))
