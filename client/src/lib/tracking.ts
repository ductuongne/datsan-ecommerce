import { apiFetch } from './api'

export type TrackingEventType =
  | 'PAGE_VIEW'
  | 'SEARCH_VENUE'
  | 'VIEW_VENUE'
  | 'VIEW_PRODUCT'
  | 'CLICK_REFERRAL'
  | 'ADD_TO_CART'
  | 'BEGIN_CHECKOUT'
  | 'BOOKING_CREATED'
  | 'PURCHASE'

export interface UtmAttribution {
  utmSource?: string
  utmMedium?: string
  utmCampaign?: string
}

export interface TrackEventPayload {
  eventType: TrackingEventType
  pageUrl: string
  targetEntityType?: string
  targetEntityId?: number
  searchDistrict?: string
  userLatitude?: number
  userLongitude?: number
}

let inMemorySessionId: string | null = null
let inMemoryUtm: UtmAttribution = {}

export function getAnalyticsSessionId(): string {
  if (inMemorySessionId) return inMemorySessionId
  const fallbackId = `sid_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`
  if (typeof window === 'undefined') return fallbackId

  const generated =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : fallbackId
  inMemorySessionId = generated
  return generated
}

export function captureUtmParams(searchParams: URLSearchParams): UtmAttribution {
  const utmSource = searchParams.get('utm_source') || undefined
  const utmMedium = searchParams.get('utm_medium') || undefined
  const utmCampaign = searchParams.get('utm_campaign') || undefined

  if (utmSource || utmMedium || utmCampaign) {
    inMemoryUtm = { utmSource, utmMedium, utmCampaign }
  }
  return inMemoryUtm
}

export function getUtmAttribution(): UtmAttribution {
  return inMemoryUtm
}

export async function trackEvent(payload: TrackEventPayload): Promise<void> {
  if (typeof window === 'undefined') return
  try {
    await apiFetch('/seo-analytics/events', {
      method: 'POST',
      body: {
        sessionId: getAnalyticsSessionId(),
        ...inMemoryUtm,
        ...payload,
      },
    })
  } catch {
    // Non-blocking analytics call
  }
}
