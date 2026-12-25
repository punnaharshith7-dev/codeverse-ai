import { quote } from '../services/pricing'
import { checkout } from '../api/routes'
import type { Order, User } from '../core/types'
export function Cart({item,user}: {item:Order;user:User}) {
  return <button onClick={() => checkout(item,user)}>Pay {quote(item,user)}</button>
}
