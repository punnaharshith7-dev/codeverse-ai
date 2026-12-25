import type { Order } from './types'
export function valid(order: Order) {
  if (!order.id || !order.sku) return false
  if (!Number.isSafeInteger(order.quantity) || order.quantity <= 0) return false
  if (!Number.isFinite(order.price) || order.price < 0) return false
  return true
}
