import { apiFetch } from '@/lib/api'
import { getAnalyticsSessionId } from '@/lib/tracking'
import type {
  AddCartItemRequest,
  CartItemKeyRequest,
  CartViewData,
  UpdateCartItemRequest,
} from '@/types/shop'

function sessionHeaders() {
  return {
    'x-session-id': getAnalyticsSessionId(),
  }
}

export async function getCart(): Promise<CartViewData> {
  const res = await apiFetch<CartViewData>('/marketplace/cart', {
    headers: sessionHeaders(),
  })
  return res.data
}

export async function addCartItem(payload: AddCartItemRequest): Promise<CartViewData> {
  const res = await apiFetch<CartViewData>('/marketplace/cart/items', {
    method: 'POST',
    headers: sessionHeaders(),
    body: payload,
  })
  return res.data
}

export async function updateCartItem(payload: UpdateCartItemRequest): Promise<CartViewData> {
  const res = await apiFetch<CartViewData>('/marketplace/cart/items', {
    method: 'PATCH',
    headers: sessionHeaders(),
    body: payload,
  })
  return res.data
}

export async function removeCartItem(payload: CartItemKeyRequest): Promise<CartViewData> {
  const res = await apiFetch<CartViewData>('/marketplace/cart/items', {
    method: 'DELETE',
    headers: sessionHeaders(),
    body: payload,
  })
  return res.data
}

export async function clearCart(): Promise<CartViewData> {
  const res = await apiFetch<CartViewData>('/marketplace/cart', {
    method: 'DELETE',
    headers: sessionHeaders(),
  })
  return res.data
}
