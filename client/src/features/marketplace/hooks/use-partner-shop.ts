'use client'

import { useQuery } from '@tanstack/react-query'
import { ApiClientError } from '@/lib/api'
import { getMyShop } from '../services/shop.service'

export const MY_PARTNER_SHOP_QUERY_KEY = ['partner', 'shop', 'me'] as const

export function useMyPartnerShop(options?: {
  enabled?: boolean
  staleTime?: number
}) {
  return useQuery({
    queryKey: MY_PARTNER_SHOP_QUERY_KEY,
    queryFn: async () => {
      try {
        return await getMyShop()
      } catch (err) {
        if (err instanceof ApiClientError && err.statusCode === 404) {
          return null
        }
        throw err
      }
    },
    enabled: options?.enabled ?? true,
    staleTime: options?.staleTime ?? 60_000,
    retry: false,
  })
}
