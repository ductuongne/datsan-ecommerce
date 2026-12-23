'use client'

import { useEffect } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { connectSocket } from '@/lib/socket'
import { getMyShop } from '@/features/marketplace/services/shop.service'
import { useToast } from '@/providers/toast-provider'
import { listMyVenues } from '../services/venue.service'

export function PartnerRealtimeJoiner() {
  const queryClient = useQueryClient()
  const { showToast } = useToast()

  const venuesQuery = useQuery({
    queryKey: ['partner', 'venues', 'mine', 'rooms'],
    queryFn: () => listMyVenues({ page: 1, limit: 50 }),
    staleTime: 60_000,
  })

  const shopQuery = useQuery({
    queryKey: ['partner', 'shop', 'me', 'room'],
    queryFn: async () => {
      try {
        return await getMyShop()
      } catch {
        return null
      }
    },
    staleTime: 60_000,
    retry: false,
  })

  useEffect(() => {
    const venues = venuesQuery.data?.data ?? []
    const shop = shopQuery.data
    if (venues.length === 0 && !shop) return

    const socket = connectSocket()
    const joinRooms = () => {
      for (const v of venues) {
        socket.emit('join_venue', { venueId: v.id })
      }
      if (shop) {
        socket.emit('join_shop', { shopId: shop.id })
      }
    }

    if (socket.connected) {
      joinRooms()
    }
    socket.on('connect', joinRooms)

    const handleBookingPaid = () => {
      void queryClient.invalidateQueries({ queryKey: ['partner', 'bookings'] })
      void queryClient.invalidateQueries({ queryKey: ['partner', 'analytics'] })
      showToast('Có lịch đặt sân mới vừa được thanh toán', 'success')
    }

    const handleOrderPaid = () => {
      void queryClient.invalidateQueries({ queryKey: ['partner', 'orders'] })
      void queryClient.invalidateQueries({ queryKey: ['partner', 'analytics'] })
      showToast('Có đơn hàng mới vừa được thanh toán', 'success')
    }

    socket.on('booking_paid', handleBookingPaid)
    socket.on('order_paid', handleOrderPaid)

    return () => {
      socket.off('connect', joinRooms)
      socket.off('booking_paid', handleBookingPaid)
      socket.off('order_paid', handleOrderPaid)
    }
  }, [venuesQuery.data, shopQuery.data, queryClient, showToast])

  return null
}
