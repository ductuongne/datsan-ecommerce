'use client'

import { Suspense, useEffect, useRef } from 'react'
import Script from 'next/script'
import { usePathname, useSearchParams } from 'next/navigation'
import { useMe } from '@/features/identity/hooks/use-auth'
import {
  captureUtmParams,
  markGa4Ready,
  setAnalyticsTrackingEnabled,
  trackEvent,
} from '@/lib/tracking'

const RAW_GA_ID = process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID?.trim() ?? ''
const VALID_GA_ID = /^G-[A-Z0-9]{4,20}$/i.test(RAW_GA_ID) ? RAW_GA_ID : ''

function RouteTracker() {
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const { data: me, isLoading } = useMe()
  const lastTrackedRef = useRef<{ url: string; at: number } | null>(null)
  const allowAnalytics = me?.privacyPreferences?.analyticsTracking ?? true

  useEffect(() => {
    if (isLoading) return
    if (VALID_GA_ID && typeof window !== 'undefined') {
      ;(window as unknown as Record<string, unknown>)[`ga-disable-${VALID_GA_ID}`] =
        !allowAnalytics
    }
    setAnalyticsTrackingEnabled(allowAnalytics, true)
    if (!VALID_GA_ID || !allowAnalytics) {
      markGa4Ready(false)
    }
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
    void trackEvent({ eventType: 'PAGE_VIEW', pageUrl })
  }, [pathname, searchParams, isLoading, allowAnalytics])

  if (!VALID_GA_ID || isLoading || !allowAnalytics) {
    return null
  }

  return (
    <>
      <Script
        src={`https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(VALID_GA_ID)}`}
        strategy="afterInteractive"
      />
      <Script
        id="datsan-ga4-init"
        strategy="afterInteractive"
        onReady={() => markGa4Ready(true)}
      >
        {`window.dataLayer = window.dataLayer || [];
function gtag(){dataLayer.push(arguments);}
window.gtag = gtag;
gtag('js', new Date());
gtag('config', '${VALID_GA_ID}', { send_page_view: false });`}
      </Script>
    </>
  )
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
