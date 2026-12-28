'use client'

import { useEffect } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { connectSocket } from '@/lib/socket'
import { useMe } from '@/features/identity/hooks/use-auth'
import { useToast } from '@/providers/toast-provider'
import { getMatchByInviteCode } from '../services/match.service'

export function useTeamMatch(inviteCode: string) {
  const queryClient = useQueryClient()
  const { showToast } = useToast()
  const { data: me } = useMe()
  const isAuthenticated = Boolean(me)

  useEffect(() => {
    if (!inviteCode || !isAuthenticated) return
    const socket = connectSocket()

    const invalidateMatch = () => {
      void queryClient.invalidateQueries({ queryKey: ['team-match', inviteCode] })
    }

    const handleHoldExtended = () => {
      showToast('Chủ phòng đã thanh toán, thời hạn giữ sân được gia hạn tối đa 2 giờ', 'success')
      invalidateMatch()
    }

    const handleBookingAttached = () => {
      showToast('Chủ phòng đã chọn sân cho phòng ghép kèo', 'success')
      invalidateMatch()
    }

    const handlePaymentSuccess = () => {
      invalidateMatch()
    }

    const handleMatchCancelled = () => {
      showToast('Phòng ghép kèo đã bị chủ phòng hủy', 'neutral')
      invalidateMatch()
    }

    socket.on('match_joined', invalidateMatch)
    socket.on('match_left', invalidateMatch)
    socket.on('match_cancelled', handleMatchCancelled)
    socket.on('match_booking_attached', handleBookingAttached)
    socket.on('match_booking_detached', invalidateMatch)
    socket.on('match_hold_extended', handleHoldExtended)
    socket.on('match_expired', invalidateMatch)
    socket.on('split_share_expired', invalidateMatch)
    socket.on('match_share_updated', invalidateMatch)
    socket.on('payment_success', handlePaymentSuccess)

    return () => {
      socket.off('match_joined', invalidateMatch)
      socket.off('match_left', invalidateMatch)
      socket.off('match_cancelled', handleMatchCancelled)
      socket.off('match_booking_attached', handleBookingAttached)
      socket.off('match_booking_detached', invalidateMatch)
      socket.off('match_hold_extended', handleHoldExtended)
      socket.off('match_expired', invalidateMatch)
      socket.off('split_share_expired', invalidateMatch)
      socket.off('match_share_updated', invalidateMatch)
      socket.off('payment_success', handlePaymentSuccess)
    }
  }, [inviteCode, isAuthenticated, queryClient, showToast])

  return useQuery({
    queryKey: ['team-match', inviteCode],
    queryFn: () => getMatchByInviteCode(inviteCode),
    enabled: Boolean(inviteCode),
  })
}
