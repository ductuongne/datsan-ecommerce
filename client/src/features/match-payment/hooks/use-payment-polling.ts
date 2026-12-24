'use client'

import { useEffect, useRef, useState } from 'react'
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
  const [isSocketConnected, setIsSocketConnected] = useState(
    () => getSocket().connected,
  )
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

    const handleConnect = () => {
      setIsSocketConnected(true)
      if (onFallbackPollRef.current) {
        void onFallbackPollRef.current().then((isPaid) => {
          if (isPaid) {
            onPaidRef.current()
          }
        })
      }
    }
    const handleDisconnect = () => setIsSocketConnected(false)

    socket.on('payment_success', handlePaymentSuccess)
    socket.on('connect', handleConnect)
    socket.on('disconnect', handleDisconnect)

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
      socket.off('connect', handleConnect)
      socket.off('disconnect', handleDisconnect)
      window.clearInterval(timer)
    }
  }, [enabled, intervalMs])

  return { isSocketConnected }
}
