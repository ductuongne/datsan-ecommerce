'use client'

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ApiClientError } from '@/lib/api'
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

export function useCart() {
  const { data: me } = useMe()
  return useQuery({
    queryKey: ['cart', me?.id ?? 'guest'],
    queryFn: getCart,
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
      const msg = err instanceof ApiClientError ? err.message : 'Không thể thêm vào giỏ hàng'
      showToast(msg, 'error')
    },
  })
}

export function useUpdateCartItem() {
  const queryClient = useQueryClient()
  const { showToast } = useToast()

  return useMutation({
    mutationFn: updateCartItem,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['cart'] })
    },
    onError: (err) => {
      const msg = err instanceof ApiClientError ? err.message : 'Không thể cập nhật số lượng'
      showToast(msg, 'error')
    },
  })
}

export function useRemoveCartItem() {
  const queryClient = useQueryClient()
  const { showToast } = useToast()

  return useMutation({
    mutationFn: removeCartItem,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['cart'] })
      showToast('Đã xóa sản phẩm khỏi giỏ hàng', 'success')
    },
    onError: (err) => {
      const msg = err instanceof ApiClientError ? err.message : 'Không thể xóa sản phẩm'
      showToast(msg, 'error')
    },
  })
}

export function useClearCart() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: clearCart,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['cart'] })
    },
  })
}
