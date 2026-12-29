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

interface QueuedTrackItem {
  payload: TrackEventPayload
  utm: UtmAttribution
  utmContent?: string
}

interface QueuedGa4Item {
  eventName: string
  params: Record<string, string>
}

const SESSION_STORAGE_KEY = 'datsan_analytics_sid'
const UTM_STORAGE_KEY = 'datsan_analytics_utm'
const UTM_CONTENT_STORAGE_KEY = 'datsan_analytics_utm_content'

const MAX_UTM_SOURCE_LEN = 100
const MAX_UTM_MEDIUM_LEN = 100
const MAX_UTM_CAMPAIGN_LEN = 150
const MAX_PAGE_URL_LEN = 500
const MAX_QUEUE_SIZE = 20

const GA4_ALLOWED_QUERY_PARAMS = new Set([
  'utm_source',
  'utm_medium',
  'utm_campaign',
  'utm_content',
  'sportType',
  'district',
  'province',
])

const GA4_EXCLUDED_PATH_PREFIXES = ['/admin', '/partner', '/tai-khoan', '/login', '/register']

declare global {
  interface Window {
    dataLayer?: unknown[]
    gtag?: (...args: unknown[]) => void
  }
}

let inMemorySessionId: string | null = null
let inMemoryUtm: UtmAttribution = {}
let inMemoryUtmContent: string | undefined
let analyticsTrackingEnabled = true
let analyticsConsentResolved = false
let ga4Ready = false
const pendingTrackQueue: QueuedTrackItem[] = []
const pendingGa4Queue: QueuedGa4Item[] = []

function clipUtmValue(raw: string | null | undefined, maxLen: number): string | undefined {
  const trimmed = raw?.trim()
  if (!trimmed) return undefined
  return trimmed.slice(0, maxLen)
}

function clearStoredTrackingIdentifiers(): void {
  inMemorySessionId = null
  inMemoryUtm = {}
  inMemoryUtmContent = undefined
  if (typeof window === 'undefined') return
  try {
    window.sessionStorage.removeItem(SESSION_STORAGE_KEY)
    window.sessionStorage.removeItem(UTM_STORAGE_KEY)
    window.sessionStorage.removeItem(UTM_CONTENT_STORAGE_KEY)
  } catch {
    // Ignore storage access errors
  }
}

function hasAnyUtm(utm: UtmAttribution): boolean {
  return Boolean(utm.utmSource || utm.utmMedium || utm.utmCampaign)
}

export function setAnalyticsTrackingEnabled(
  enabled: boolean,
  resolved = true,
): void {
  analyticsTrackingEnabled = enabled
  if (!resolved) return
  analyticsConsentResolved = true
  if (!enabled) {
    pendingTrackQueue.length = 0
    pendingGa4Queue.length = 0
    ga4Ready = false
    clearStoredTrackingIdentifiers()
    return
  }
  const items = pendingTrackQueue.splice(0, pendingTrackQueue.length)
  for (const item of items) {
    void sendTrackEventNow(item.payload, item.utm, item.utmContent)
  }
}

export function markGa4Ready(ready: boolean): void {
  ga4Ready = ready
  if (!ready) {
    pendingGa4Queue.length = 0
    return
  }
  if (typeof window === 'undefined' || !analyticsTrackingEnabled) return
  if (typeof window.gtag !== 'function') return
  const items = pendingGa4Queue.splice(0, pendingGa4Queue.length)
  for (const item of items) {
    window.gtag('event', item.eventName, item.params)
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

export function setReferralUtmAttribution(
  referralCode: string,
  keepUtmContent?: string,
): UtmAttribution {
  const existing = getUtmAttribution()
  if (hasAnyUtm(existing)) return existing
  const normalized = clipUtmValue(referralCode.toUpperCase(), MAX_UTM_CAMPAIGN_LEN)
  if (!normalized) return existing
  inMemoryUtm = {
    utmSource: 'referral',
    utmMedium: 'referral',
    utmCampaign: normalized,
  }
  inMemoryUtmContent = clipUtmValue(keepUtmContent, MAX_UTM_CAMPAIGN_LEN)
  if (typeof window !== 'undefined') {
    try {
      window.sessionStorage.setItem(UTM_STORAGE_KEY, JSON.stringify(inMemoryUtm))
      if (inMemoryUtmContent) {
        window.sessionStorage.setItem(UTM_CONTENT_STORAGE_KEY, inMemoryUtmContent)
      } else {
        window.sessionStorage.removeItem(UTM_CONTENT_STORAGE_KEY)
      }
    } catch {
      // Ignore storage access errors
    }
  }
  return inMemoryUtm
}

export function captureUtmParams(searchParams: URLSearchParams): UtmAttribution {
  const utmSource = clipUtmValue(searchParams.get('utm_source'), MAX_UTM_SOURCE_LEN)
  const utmMedium = clipUtmValue(searchParams.get('utm_medium'), MAX_UTM_MEDIUM_LEN)
  const utmCampaign = clipUtmValue(searchParams.get('utm_campaign'), MAX_UTM_CAMPAIGN_LEN)
  const utmContent = clipUtmValue(searchParams.get('utm_content'), MAX_UTM_CAMPAIGN_LEN)

  if (utmSource || utmMedium || utmCampaign) {
    inMemoryUtm = { utmSource, utmMedium, utmCampaign }
    inMemoryUtmContent = utmContent
    if (typeof window !== 'undefined') {
      try {
        window.sessionStorage.setItem(UTM_STORAGE_KEY, JSON.stringify(inMemoryUtm))
        if (utmContent) {
          window.sessionStorage.setItem(UTM_CONTENT_STORAGE_KEY, utmContent)
        } else {
          window.sessionStorage.removeItem(UTM_CONTENT_STORAGE_KEY)
        }
      } catch {
        // Ignore storage access errors
      }
    }
    return getUtmAttribution()
  }

  const refCode = searchParams.get('ref')?.trim()
  if (refCode) {
    return setReferralUtmAttribution(refCode, utmContent)
  }

  if (utmContent) {
    inMemoryUtmContent = utmContent
    if (typeof window !== 'undefined') {
      try {
        window.sessionStorage.setItem(UTM_CONTENT_STORAGE_KEY, utmContent)
      } catch {
        // Ignore storage access errors
      }
    }
  }
  return getUtmAttribution()
}

export function getUtmContent(): string | undefined {
  if (inMemoryUtmContent) return inMemoryUtmContent
  if (typeof window === 'undefined') return undefined
  try {
    const raw = clipUtmValue(
      window.sessionStorage.getItem(UTM_CONTENT_STORAGE_KEY),
      MAX_UTM_CAMPAIGN_LEN,
    )
    if (raw) {
      inMemoryUtmContent = raw
      return raw
    }
  } catch {
    // Ignore storage access errors
  }
  return undefined
}

export function getUtmAttribution(): UtmAttribution {
  if (hasAnyUtm(inMemoryUtm)) {
    return inMemoryUtm
  }
  if (typeof window === 'undefined') return inMemoryUtm

  try {
    const raw = window.sessionStorage.getItem(UTM_STORAGE_KEY)
    if (raw) {
      const parsed = JSON.parse(raw) as UtmAttribution
      inMemoryUtm = {
        utmSource: clipUtmValue(parsed.utmSource, MAX_UTM_SOURCE_LEN),
        utmMedium: clipUtmValue(parsed.utmMedium, MAX_UTM_MEDIUM_LEN),
        utmCampaign: clipUtmValue(parsed.utmCampaign, MAX_UTM_CAMPAIGN_LEN),
      }
      return inMemoryUtm
    }
  } catch {
    // Ignore storage access errors
  }
  return inMemoryUtm
}

function sanitizeGa4PagePath(rawUrl: string): string | null {
  const hashClean = rawUrl.split('#')[0] ?? ''
  const [rawPath = '/', rawQuery = ''] = hashClean.split('?')
  const path = rawPath.startsWith('/') ? rawPath : `/${rawPath}`
  if (GA4_EXCLUDED_PATH_PREFIXES.some((prefix) => path.startsWith(prefix))) {
    return null
  }
  if (!rawQuery) {
    return path.slice(0, MAX_PAGE_URL_LEN)
  }
  const sourceParams = new URLSearchParams(rawQuery)
  const safeParams = new URLSearchParams()
  for (const [key, value] of sourceParams.entries()) {
    if (GA4_ALLOWED_QUERY_PARAMS.has(key)) {
      safeParams.set(key, value.slice(0, MAX_UTM_CAMPAIGN_LEN))
    }
  }
  const safeQuery = safeParams.toString()
  return (safeQuery ? `${path}?${safeQuery}` : path).slice(0, MAX_PAGE_URL_LEN)
}

const GA4_EVENT_NAME_MAP: Partial<Record<TrackingEventType, string>> = {
  PAGE_VIEW: 'page_view',
  SEARCH_VENUE: 'search',
  VIEW_VENUE: 'view_item',
  VIEW_PRODUCT: 'view_item',
  ADD_TO_CART: 'add_to_cart',
  BEGIN_CHECKOUT: 'begin_checkout',
}

export function sendGa4Event(
  payload: TrackEventPayload,
  utmSnapshot?: UtmAttribution,
  utmContentSnapshot?: string,
): void {
  if (typeof window === 'undefined' || !analyticsTrackingEnabled) return
  const gaEventName = GA4_EVENT_NAME_MAP[payload.eventType]
  if (!gaEventName) return
  const safePagePath = sanitizeGa4PagePath(payload.pageUrl)
  if (!safePagePath) return

  const utm = utmSnapshot ?? getUtmAttribution()
  const utmContent = utmContentSnapshot ?? getUtmContent()
  const params: Record<string, string> = {
    page_path: safePagePath,
    ...(payload.targetEntityType ? { item_category: payload.targetEntityType } : {}),
    ...(payload.targetEntityId ? { item_id: String(payload.targetEntityId) } : {}),
    ...(utm.utmSource ? { campaign_source: utm.utmSource } : {}),
    ...(utm.utmMedium ? { campaign_medium: utm.utmMedium } : {}),
    ...(utm.utmCampaign ? { campaign_name: utm.utmCampaign } : {}),
    ...(utmContent ? { campaign_content: utmContent } : {}),
  }

  if (ga4Ready && typeof window.gtag === 'function') {
    window.gtag('event', gaEventName, params)
    return
  }
  if (pendingGa4Queue.length < MAX_QUEUE_SIZE) {
    pendingGa4Queue.push({ eventName: gaEventName, params })
  }
}

async function sendTrackEventNow(
  payload: TrackEventPayload,
  utmSnapshot?: UtmAttribution,
  utmContentSnapshot?: string,
): Promise<void> {
  if (typeof window === 'undefined' || !analyticsTrackingEnabled) return
  const rawUtm = utmSnapshot ?? getUtmAttribution()
  const utm: UtmAttribution = {
    utmSource: clipUtmValue(rawUtm.utmSource, MAX_UTM_SOURCE_LEN),
    utmMedium: clipUtmValue(rawUtm.utmMedium, MAX_UTM_MEDIUM_LEN),
    utmCampaign: clipUtmValue(rawUtm.utmCampaign, MAX_UTM_CAMPAIGN_LEN),
  }
  sendGa4Event(payload, utm, utmContentSnapshot)
  try {
    await apiFetch('/seo-analytics/analytics/events', {
      method: 'POST',
      body: {
        sessionId: getAnalyticsSessionId(),
        deviceType: payload.deviceType ?? detectDeviceType(),
        ...utm,
        ...payload,
        pageUrl: payload.pageUrl.slice(0, MAX_PAGE_URL_LEN),
      },
    })
  } catch {
    // Non-blocking analytics call
  }
}

export async function trackEvent(payload: TrackEventPayload): Promise<void> {
  if (typeof window === 'undefined') return
  if (!analyticsConsentResolved) {
    if (pendingTrackQueue.length < MAX_QUEUE_SIZE) {
      pendingTrackQueue.push({
        payload,
        utm: { ...getUtmAttribution() },
        utmContent: getUtmContent(),
      })
    }
    return
  }
  if (!analyticsTrackingEnabled) return
  await sendTrackEventNow(payload)
}
