'use client'

import { Suspense, useEffect } from 'react'
import { usePathname, useSearchParams } from 'next/navigation'
import { captureUtmParams, trackEvent } from '@/lib/tracking'

function RouteTracker() {
  const pathname = usePathname()
  const searchParams = useSearchParams()

  useEffect(() => {
    if (pathname.startsWith('/admin') || pathname.startsWith('/partner')) return
    const query = searchParams.toString()
    captureUtmParams(new URLSearchParams(query))
    const pageUrl = query ? `${pathname}?${query}` : pathname
    void trackEvent({
      eventType: 'PAGE_VIEW',
      pageUrl,
    })
  }, [pathname, searchParams])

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
