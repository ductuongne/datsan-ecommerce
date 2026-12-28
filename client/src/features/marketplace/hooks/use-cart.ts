'use client'

import { useSyncExternalStore } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { getApiErrorMessage } from '@/lib/api'
import { trackEvent } from '@/lib/tracking'
import { useMe } from '@/features/identity/hooks/use-auth'
import { useToast } from '@/providers/toast-provider'
import {
  addCartItem,
  clearCart,
  getCart,
  removeCartItem,
  updateCartItem,
} from '../services/cart.service'
import type { AddCartItemRequest } from '@/types/shop'

const GUEST_CART_FLAG_KEY = 'datsan_has_guest_cart'
const guestCartListeners = new Set<() => void>()

function subscribeGuestCartFlag(listener: () => void): () => void {
  guestCartListeners.add(listener)
  return () => {
    guestCartListeners.delete(listener)
  }
}

function readGuestCartFlag(): boolean {
  if (typeof window === 'undefined') return false
  try {
    return window.sessionStorage.getItem(GUEST_CART_FLAG_KEY) === '1'
  } catch {
    return false
  }
}

export function markGuestCartActive(active: boolean): void {
  if (typeof window === 'undefined') return
  try {
    if (active) {
      window.sessionStorage.setItem(GUEST_CART_FLAG_KEY, '1')
    } else {
      window.sessionStorage.removeItem(GUEST_CART_FLAG_KEY)
    }
  } catch {
    // ignore storage errors
  }
  for (const listener of guestCartListeners) {
    listener()
  }
}

export function useCart(options?: { alwaysFetch?: boolean }) {
  const { data: me } = useMe()
  const hasGuestCart = useSyncExternalStore(
    subscribeGuestCartFlag,
    readGuestCartFlag,
    () => false,
  )
  const shouldFetch = Boolean(options?.alwaysFetch || me || hasGuestCart)

  return useQuery({
    queryKey: ['cart', me?.id ?? 'guest'],
    queryFn: getCart,
    enabled: shouldFetch,
  })
}

export function useAddToCart() {
  const queryClient = useQueryClient()
  const { showToast } = useToast()
  return useMutation({
    mutationFn: (payload: AddCartItemRequest & { pageUrl?: string }) =>
      addCartItem({
        productId: payload.productId,
        venueId: payload.venueId,
        type: payload.type,
        quantity: payload.quantity,
        rentalSlots: payload.rentalSlots,
      }),
    onSuccess: (_data, variables) => {
      markGuestCartActive(true)
      void queryClient.invalidateQueries({ queryKey: ['cart'] })
      void trackEvent({
        eventType: 'ADD_TO_CART',
        pageUrl: variables.pageUrl ?? '/shop',
        targetEntityType: 'Product',
        targetEntityId: variables.productId,
      })
      showToast('Đã thêm sản phẩm vào giỏ hàng', 'success')
    },
    onError: (err) => {
      showToast(
        getApiErrorMessage(err, 'Không thể thêm vào giỏ hàng'),
        'error',
      )
    },
  })
}

export function useUpdateCartItem() {
  const queryClient = useQueryClient()
  const { showToast } = useToast()
  return useMutation({
    mutationFn: updateCartItem,
    onSuccess: (data) => {
      if (data.totalQuantity === 0) markGuestCartActive(false)
      void queryClient.invalidateQueries({ queryKey: ['cart'] })
    },
    onError: (err) => {
      showToast(
        getApiErrorMessage(err, 'Không thể cập nhật số lượng'),
        'error',
      )
    },
  })
}

export function useRemoveCartItem() {
  const queryClient = useQueryClient()
  const { showToast } = useToast()
  return useMutation({
    mutationFn: removeCartItem,
    onSuccess: (data) => {
      if (data.totalQuantity === 0) markGuestCartActive(false)
      void queryClient.invalidateQueries({ queryKey: ['cart'] })
      showToast('Đã xóa sản phẩm khỏi giỏ hàng', 'success')
    },
    onError: (err) => {
      showToast(getApiErrorMessage(err, 'Không thể xóa sản phẩm'), 'error')
    },
  })
}

export function useClearCart() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: clearCart,
    onSuccess: () => {
      markGuestCartActive(false)
      void queryClient.invalidateQueries({ queryKey: ['cart'] })
    },
  })
}
