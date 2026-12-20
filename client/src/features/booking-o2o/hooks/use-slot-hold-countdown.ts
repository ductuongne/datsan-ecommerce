'use client'

import { useEffect, useRef, useState } from 'react'
import { getSocket } from '@/lib/socket'

function formatCountdown(totalSeconds: number): string {
  const safe = Math.max(0, totalSeconds)
  const hours = Math.floor(safe / 3600)
  const minutes = Math.floor((safe % 3600) / 60)
  const seconds = safe % 60
  const mm = String(minutes).padStart(2, '0')
  const ss = String(seconds).padStart(2, '0')
  if (hours > 0) {
    return `${String(hours).padStart(2, '0')}:${mm}:${ss}`
  }
  return `${mm}:${ss}`
}

export interface SlotHoldCountdownFilter {
  bookingId?: number
  splitShareId?: number
}

export function useSlotHoldCountdown(
  expiresAt: string | null | undefined,
  onExpire?: () => void,
  filter?: SlotHoldCountdownFilter,
) {
  const [nowMs, setNowMs] = useState<number>(() => Date.now())
  const onExpireRef = useRef(onExpire)
  const filterRef = useRef(filter)
  const expiredNotifiedRef = useRef(false)

  useEffect(() => {
    onExpireRef.current = onExpire
    filterRef.current = filter
  }, [onExpire, filter])

  useEffect(() => {
    expiredNotifiedRef.current = false
  }, [expiresAt])

  useEffect(() => {
    if (!expiresAt) return
    const targetMs = new Date(expiresAt).getTime()
    if (Number.isNaN(targetMs)) return

    const tick = () => {
      const nextNow = Date.now()
      setNowMs(nextNow)
      if (nextNow >= targetMs && !expiredNotifiedRef.current) {
        expiredNotifiedRef.current = true
        onExpireRef.current?.()
      }
    }

    const immediateTimer = window.setTimeout(tick, 0)
    const timer = window.setInterval(tick, 1000)

    const socket = getSocket()
    const handleBookingExpired = (payload?: { bookingId?: number }) => {
      const activeFilter = filterRef.current
      if (
        activeFilter?.bookingId &&
        payload?.bookingId &&
        payload.bookingId !== activeFilter.bookingId
      ) {
        return
      }
      if (!expiredNotifiedRef.current) {
        expiredNotifiedRef.current = true
        setNowMs(targetMs)
        onExpireRef.current?.()
      }
    }
    const handleShareExpired = (payload?: {
      splitShareId?: number
      bookingId?: number
    }) => {
      const activeFilter = filterRef.current
      if (
        activeFilter?.splitShareId &&
        payload?.splitShareId &&
        payload.splitShareId !== activeFilter.splitShareId
      ) {
        return
      }
      if (
        activeFilter?.bookingId &&
        payload?.bookingId &&
        payload.bookingId !== activeFilter.bookingId
      ) {
        return
      }
      if (!expiredNotifiedRef.current) {
        expiredNotifiedRef.current = true
        setNowMs(targetMs)
        onExpireRef.current?.()
      }
    }

    socket.on('booking_expired', handleBookingExpired)
    socket.on('split_share_expired', handleShareExpired)

    return () => {
      window.clearTimeout(immediateTimer)
      window.clearInterval(timer)
      socket.off('booking_expired', handleBookingExpired)
      socket.off('split_share_expired', handleShareExpired)
    }
  }, [expiresAt])

  if (!expiresAt) {
    return {
      remainingSeconds: 0,
      formatted: '00:00',
      isExpired: true,
    }
  }

  const targetMs = new Date(expiresAt).getTime()
  const remainingSeconds = Number.isNaN(targetMs)
    ? 0
    : Math.max(0, Math.floor((targetMs - nowMs) / 1000))

  return {
    remainingSeconds,
    formatted: formatCountdown(remainingSeconds),
    isExpired: remainingSeconds <= 0,
  }
}
