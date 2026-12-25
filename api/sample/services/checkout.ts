import { publish } from '../core/events'
import { valid } from '../core/validate'
import type { Order, User } from '../core/types'
import { save, get } from '../store/orders'
import { quote } from './pricing'

export function checkout(order: Order, user: User) {
  if (!valid(order)) throw new Error('Invalid order')
  if (get(order.id)) throw new Error('Duplicate order')
  const total = quote(order, user)
  save(order)
  publish({ kind: 'order.created', id: order.id })
  return { id: order.id, total }
}
