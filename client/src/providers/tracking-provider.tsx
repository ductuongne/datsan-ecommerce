'use client'

import { Suspense, useEffect, useRef } from 'react'
import { usePathname, useSearchParams } from 'next/navigation'
import { useMe } from '@/features/identity/hooks/use-auth'
import {
  captureUtmParams,
  setAnalyticsTrackingEnabled,
  trackEvent,
} from '@/lib/tracking'

function RouteTracker() {
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const { data: me, isLoading } = useMe()
  const lastTrackedRef = useRef<{ url: string; at: number } | null>(null)

  const allowAnalytics = me?.privacyPreferences?.analyticsTracking ?? true

  useEffect(() => {
    if (isLoading) return
    setAnalyticsTrackingEnabled(allowAnalytics, true)
  }, [allowAnalytics, isLoading])

  useEffect(() => {
    if (isLoading || !allowAnalytics) return
    if (pathname.startsWith('/admin') || pathname.startsWith('/partner')) return
    const query = searchParams.toString()
    captureUtmParams(new URLSearchParams(query))
    const pageUrl = query ? `${pathname}?${query}` : pathname
    const now = Date.now()
    if (
      lastTrackedRef.current &&
      lastTrackedRef.current.url === pageUrl &&
      now - lastTrackedRef.current.at < 1000
    ) {
      return
    }
    lastTrackedRef.current = { url: pageUrl, at: now }
    void trackEvent({
      eventType: 'PAGE_VIEW',
      pageUrl,
    })
  }, [pathname, searchParams, isLoading, allowAnalytics])

  return null
}

export function TrackingProvider({ children }: { children: React.ReactNode }) {
  return (
    <>
      <Suspense fallback={null}>
        <RouteTracker />
      </Suspense>
      {children}
    </>
  )
}
