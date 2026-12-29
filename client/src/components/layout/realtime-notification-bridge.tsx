'use client'

import { useEffect } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useMe } from '@/features/identity/hooks/use-auth'
import { connectSocket } from '@/lib/socket'
import { useToast } from '@/providers/toast-provider'
import type { RealtimeNotificationPayload } from '@/types/promo'

export function RealtimeNotificationBridge() {
  const { data: user } = useMe()
  const queryClient = useQueryClient()
  const { showToast } = useToast()

  useEffect(() => {
    if (!user) return
    const socket = connectSocket()

    const handleNotification = (payload: RealtimeNotificationPayload) => {
      const variant = payload.type === 'SYSTEM_ALERT' ? 'error' : 'success'
      showToast(`${payload.title}: ${payload.message}`, variant)

      if (payload.type === 'ORDER_STATUS_UPDATED') {
        void queryClient.invalidateQueries({ queryKey: ['orders'] })
        void queryClient.invalidateQueries({ queryKey: ['order'] })
        void queryClient.invalidateQueries({ queryKey: ['partner', 'orders'] })
        void queryClient.invalidateQueries({ queryKey: ['admin', 'orders'] })
        void queryClient.invalidateQueries({ queryKey: ['auth', 'me'] })
        void queryClient.invalidateQueries({ queryKey: ['wallet'] })
        void queryClient.invalidateQueries({ queryKey: ['partner', 'wallet'] })
        void queryClient.invalidateQueries({ queryKey: ['partner', 'payouts'] })
        void queryClient.invalidateQueries({ queryKey: ['partner', 'analytics'] })
        void queryClient.invalidateQueries({ queryKey: ['admin', 'analytics'] })
        void queryClient.invalidateQueries({ queryKey: ['admin', 'payments'] })
      } else if (payload.type === 'RETURN_REQUEST_UPDATED') {
        void queryClient.invalidateQueries({ queryKey: ['returns'] })
        void queryClient.invalidateQueries({ queryKey: ['orders'] })
        void queryClient.invalidateQueries({ queryKey: ['order'] })
        void queryClient.invalidateQueries({ queryKey: ['partner', 'orders'] })
        void queryClient.invalidateQueries({ queryKey: ['admin', 'orders'] })
        void queryClient.invalidateQueries({ queryKey: ['wallet'] })
        void queryClient.invalidateQueries({ queryKey: ['auth', 'me'] })
        void queryClient.invalidateQueries({ queryKey: ['partner', 'wallet'] })
        void queryClient.invalidateQueries({ queryKey: ['partner', 'payouts'] })
        void queryClient.invalidateQueries({ queryKey: ['partner', 'analytics'] })
        void queryClient.invalidateQueries({ queryKey: ['admin', 'analytics'] })
        void queryClient.invalidateQueries({ queryKey: ['admin', 'payments'] })
      } else if (payload.type === 'REFERRAL_REWARD_EARNED') {
        void queryClient.invalidateQueries({ queryKey: ['vouchers'] })
        void queryClient.invalidateQueries({ queryKey: ['referrals'] })
      } else if (payload.type === 'NEW_REVIEW_RECEIVED') {
        void queryClient.invalidateQueries({ queryKey: ['reviews'] })
        void queryClient.invalidateQueries({ queryKey: ['partner', 'reviews'] })
      }
    }

    const handleNewMessage = () => {
      void queryClient.invalidateQueries({ queryKey: ['chats', 'unread'] })
      void queryClient.invalidateQueries({ queryKey: ['chats'] })
    }

    socket.on('notification', handleNotification)
    socket.on('new_message', handleNewMessage)
    return () => {
      socket.off('notification', handleNotification)
      socket.off('new_message', handleNewMessage)
    }
  }, [user, queryClient, showToast])

  return null
}
