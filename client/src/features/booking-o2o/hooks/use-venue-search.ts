'use client'

import { useQuery } from '@tanstack/react-query'
import { listVenues } from '../services/venue.service'
import type { ListVenuesQuery } from '@/types/booking'

export function useVenueSearch(query: ListVenuesQuery) {
  return useQuery({
    queryKey: ['venues', 'search', query],
    queryFn: () => listVenues(query),
  })
}
