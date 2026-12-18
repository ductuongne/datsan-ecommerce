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

export function useSlotHoldCountdown(
  expiresAt: string | null | undefined,
  onExpire?: () => void,
) {
  const [nowMs, setNowMs] = useState<number>(() => Date.now())
  const onExpireRef = useRef(onExpire)
  const expiredNotifiedRef = useRef(false)

  useEffect(() => {
    onExpireRef.current = onExpire
  }, [onExpire])

  useEffect(() => {
    expiredNotifiedRef.current = false
  }, [expiresAt])

  useEffect(() => {
    if (!expiresAt) return
    const targetMs = new Date(expiresAt).getTime()
    if (Number.isNaN(targetMs)) return

    const timer = window.setInterval(() => {
      const nextNow = Date.now()
      setNowMs(nextNow)
      if (nextNow >= targetMs && !expiredNotifiedRef.current) {
        expiredNotifiedRef.current = true
        onExpireRef.current?.()
      }
    }, 1000)

    const socket = getSocket()
    const handleSocketExpired = () => {
      if (!expiredNotifiedRef.current) {
        expiredNotifiedRef.current = true
        onExpireRef.current?.()
      }
    }

    socket.on('booking_expired', handleSocketExpired)
    socket.on('split_share_expired', handleSocketExpired)

    return () => {
      window.clearInterval(timer)
      socket.off('booking_expired', handleSocketExpired)
      socket.off('split_share_expired', handleSocketExpired)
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
