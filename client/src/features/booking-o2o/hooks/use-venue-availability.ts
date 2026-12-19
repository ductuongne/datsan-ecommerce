'use client'

import { useEffect } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { getSocket } from '@/lib/socket'
import { getVenueAvailability } from '../services/court.service'
import type { AvailabilityQuery } from '@/types/booking'

interface CourtSlotUpdatedPayload {
  venueId?: number
  courtId?: number
  bookingDate?: string
}

export function useVenueAvailability(
  venueId: number | undefined,
  query: AvailabilityQuery,
) {
  const queryClient = useQueryClient()

  useEffect(() => {
    if (!venueId) return
    const socket = getSocket()

    const joinSlotsRoom = () => {
      socket.emit('join_venue_slots', { venueId })
    }

    const handleSlotUpdated = (payload?: CourtSlotUpdatedPayload) => {
      if (payload?.venueId && payload.venueId !== venueId) return
      void queryClient.invalidateQueries({
        queryKey: ['venue', venueId, 'availability'],
      })
    }

    if (socket.connected) {
      joinSlotsRoom()
    }
    socket.on('connect', joinSlotsRoom)
    socket.on('court_slot_updated', handleSlotUpdated)
    return () => {
      if (socket.connected) {
        socket.emit('leave_venue_slots', { venueId })
      }
      socket.off('connect', joinSlotsRoom)
      socket.off('court_slot_updated', handleSlotUpdated)
    }
  }, [venueId, queryClient])

  return useQuery({
    queryKey: ['venue', venueId, 'availability', query],
    queryFn: () => getVenueAvailability(venueId as number, query),
    enabled: Boolean(venueId && query.date),
  })
}
