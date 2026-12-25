import type { Order } from '../core/types'
const orders = new Map<string, Order>()
export function save(order: Order) { orders.set(order.id, order) }
export function get(id: string) { return orders.get(id) }
