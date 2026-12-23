'use client'

import { useEffect, useRef } from 'react'
import { connectSocket, getSocket } from '@/lib/socket'

export interface PaymentSuccessEventPayload {
  transactionId?: number
  amount?: string
  bookingId?: number | null
  orderId?: number | null
  splitShareId?: number | null
  kind?: string
}

interface UsePaymentPollingOptions {
  enabled: boolean
  onPaid: (payload?: PaymentSuccessEventPayload) => void
  onFallbackPoll?: () => Promise<boolean>
  intervalMs?: number
}

export function usePaymentPolling({
  enabled,
  onPaid,
  onFallbackPoll,
  intervalMs = 4000,
}: UsePaymentPollingOptions) {
  const onPaidRef = useRef(onPaid)
  const onFallbackPollRef = useRef(onFallbackPoll)

  useEffect(() => {
    onPaidRef.current = onPaid
    onFallbackPollRef.current = onFallbackPoll
  }, [onPaid, onFallbackPoll])

  useEffect(() => {
    if (!enabled) return

    const socket = connectSocket()
    const handlePaymentSuccess = (payload: PaymentSuccessEventPayload) => {
      onPaidRef.current(payload)
    }

    socket.on('payment_success', handlePaymentSuccess)

    const handleReconnect = () => {
      if (onFallbackPollRef.current) {
        void onFallbackPollRef.current().then((isPaid) => {
          if (isPaid) {
            onPaidRef.current()
          }
        })
      }
    }
    socket.on('connect', handleReconnect)

    const timer = window.setInterval(() => {
      if (!socket.connected && onFallbackPollRef.current) {
        void onFallbackPollRef.current().then((isPaid) => {
          if (isPaid) {
            onPaidRef.current()
          }
        })
      }
    }, intervalMs)

    return () => {
      socket.off('payment_success', handlePaymentSuccess)
      socket.off('connect', handleReconnect)
      window.clearInterval(timer)
    }
  }, [enabled, intervalMs])

  return {
    isSocketConnected: getSocket().connected,
  }
}
