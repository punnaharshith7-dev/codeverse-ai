import type { Order, User } from '../core/types'
export function quote(order: Order, user: User) {
  const discount = user.role === 'staff' ? 0.15 : order.quantity >= 5 ? 0.05 : 0
  return Math.round(order.price * order.quantity * (1 - discount) * 100) / 100
}
