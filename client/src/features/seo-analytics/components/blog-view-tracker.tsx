'use client'

import { useEffect, useRef } from 'react'
import { apiFetch } from '@/lib/api'
import { getAnalyticsSessionId } from '@/lib/tracking'

export function BlogViewTracker({ slug }: { slug: string }) {
  const trackedSlugRef = useRef<string | null>(null)

  useEffect(() => {
    if (!slug || trackedSlugRef.current === slug) return
    trackedSlugRef.current = slug
    void apiFetch(`/seo-analytics/articles/slug/${encodeURIComponent(slug)}/view`, {
      method: 'POST',
      headers: {
        'x-session-id': getAnalyticsSessionId(),
      },
    }).catch(() => undefined)
  }, [slug])

  return null
}
