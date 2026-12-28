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

export type TrackingDeviceType = 'desktop' | 'mobile' | 'tablet' | 'other'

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
  deviceType?: TrackingDeviceType
}

const SESSION_STORAGE_KEY = 'datsan_analytics_sid'
const UTM_STORAGE_KEY = 'datsan_analytics_utm'

let inMemorySessionId: string | null = null
let inMemoryUtm: UtmAttribution = {}
let analyticsTrackingEnabled = true
let analyticsConsentResolved = false
const pendingTrackQueue: TrackEventPayload[] = []

export function setAnalyticsTrackingEnabled(
  enabled: boolean,
  resolved = true,
): void {
  analyticsTrackingEnabled = enabled
  if (!resolved) return
  analyticsConsentResolved = true
  if (!enabled) {
    pendingTrackQueue.length = 0
    return
  }
  while (pendingTrackQueue.length > 0) {
    const queued = pendingTrackQueue.shift()
    if (queued) void sendTrackEventNow(queued)
  }
}

function detectDeviceType(): TrackingDeviceType {
  if (typeof window === 'undefined') return 'other'
  const width = window.innerWidth
  if (width < 768) return 'mobile'
  if (width < 1024) return 'tablet'
  return 'desktop'
}

export function getAnalyticsSessionId(): string {
  if (inMemorySessionId) return inMemorySessionId
  const fallbackId = `sid_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`
  if (typeof window === 'undefined') return fallbackId

  try {
    const existing = window.sessionStorage.getItem(SESSION_STORAGE_KEY)
    if (existing) {
      inMemorySessionId = existing
      return existing
    }
  } catch {
    // Ignore storage access errors
  }

  const generated =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : fallbackId
  inMemorySessionId = generated

  try {
    window.sessionStorage.setItem(SESSION_STORAGE_KEY, generated)
  } catch {
    // Ignore storage access errors
  }

  return generated
}

export function setReferralUtmAttribution(referralCode: string): UtmAttribution {
  const existing = getUtmAttribution()
  if (existing.utmSource) return existing
  const normalized = referralCode.trim().toUpperCase()
  if (!normalized) return existing
  inMemoryUtm = {
    utmSource: 'referral',
    utmMedium: 'referral',
    utmCampaign: normalized,
  }
  if (typeof window !== 'undefined') {
    try {
      window.sessionStorage.setItem(UTM_STORAGE_KEY, JSON.stringify(inMemoryUtm))
    } catch {
      // Ignore storage access errors
    }
  }
  return inMemoryUtm
}

export function captureUtmParams(searchParams: URLSearchParams): UtmAttribution {
  const utmSource = searchParams.get('utm_source') || undefined
  const utmMedium = searchParams.get('utm_medium') || undefined
  const utmCampaign = searchParams.get('utm_campaign') || undefined

  if (utmSource || utmMedium || utmCampaign) {
    inMemoryUtm = { utmSource, utmMedium, utmCampaign }
    if (typeof window !== 'undefined') {
      try {
        window.sessionStorage.setItem(UTM_STORAGE_KEY, JSON.stringify(inMemoryUtm))
      } catch {
        // Ignore storage access errors
      }
    }
  } else {
    const refCode = searchParams.get('ref')?.trim()
    if (refCode) {
      return setReferralUtmAttribution(refCode)
    }
  }
  return getUtmAttribution()
}

export function getUtmAttribution(): UtmAttribution {
  if (inMemoryUtm.utmSource || inMemoryUtm.utmMedium || inMemoryUtm.utmCampaign) {
    return inMemoryUtm
  }
  if (typeof window === 'undefined') return inMemoryUtm

  try {
    const raw = window.sessionStorage.getItem(UTM_STORAGE_KEY)
    if (raw) {
      const parsed = JSON.parse(raw) as UtmAttribution
      inMemoryUtm = parsed
      return parsed
    }
  } catch {
    // Ignore storage access errors
  }
  return inMemoryUtm
}

async function sendTrackEventNow(payload: TrackEventPayload): Promise<void> {
  if (typeof window === 'undefined' || !analyticsTrackingEnabled) return
  try {
    const utm = getUtmAttribution()
    await apiFetch('/seo-analytics/analytics/events', {
      method: 'POST',
      body: {
        sessionId: getAnalyticsSessionId(),
        deviceType: payload.deviceType ?? detectDeviceType(),
        ...utm,
        ...payload,
        pageUrl: payload.pageUrl.slice(0, 500),
      },
    })
  } catch {
    // Non-blocking analytics call
  }
}

export async function trackEvent(payload: TrackEventPayload): Promise<void> {
  if (typeof window === 'undefined') return
  if (!analyticsConsentResolved) {
    if (pendingTrackQueue.length < 10) pendingTrackQueue.push(payload)
    return
  }
  if (!analyticsTrackingEnabled) return
  await sendTrackEventNow(payload)
}
