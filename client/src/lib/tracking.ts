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

const GA4_EXCLUDED_PATH_PREFIXES = [
  '/admin',
  '/partner',
  '/tai-khoan',
  '/login',
  '/register',
]

const PLATFORM_CLICK_ID_KEYS = new Set([
  'fbclid',
  'gidzl',
  'zarsrc',
  'zalo_source',
  'igsh',
  'igshid',
  'ig_rid',
  'ttclid',
  'tt_medium',
  'gclid',
  'gbraid',
  'wbraid',
  'srsltid',
  'twclid',
  'li_fat_id',
  'rdt_cid',
  'epik',
  'msclkid',
  'sccid',
])

const ANDROID_APP_REFERRERS: ReadonlyArray<{
  prefix: string
  attribution: UtmAttribution
}> = [
  { prefix: 'com.instagram.barcelona', attribution: { utmSource: 'threads', utmMedium: 'social' } },
  { prefix: 'com.instagram.android', attribution: { utmSource: 'instagram', utmMedium: 'social' } },
  { prefix: 'com.zing.zalo', attribution: { utmSource: 'zalo', utmMedium: 'social' } },
  { prefix: 'com.google.android.youtube', attribution: { utmSource: 'youtube', utmMedium: 'social' } },
  { prefix: 'com.facebook.orca', attribution: { utmSource: 'facebook', utmMedium: 'messenger' } },
  { prefix: 'com.facebook.mlite', attribution: { utmSource: 'facebook', utmMedium: 'messenger' } },
  { prefix: 'com.facebook.katana', attribution: { utmSource: 'facebook', utmMedium: 'social' } },
  { prefix: 'com.facebook.lite', attribution: { utmSource: 'facebook', utmMedium: 'social' } },
  { prefix: 'com.zhiliaoapp.musically', attribution: { utmSource: 'tiktok', utmMedium: 'social' } },
  { prefix: 'com.ss.android.ugc.trill', attribution: { utmSource: 'tiktok', utmMedium: 'social' } },
  { prefix: 'org.telegram.messenger', attribution: { utmSource: 'telegram', utmMedium: 'social' } },
  { prefix: 'com.twitter.android', attribution: { utmSource: 'x', utmMedium: 'social' } },
  { prefix: 'com.linkedin.android', attribution: { utmSource: 'linkedin', utmMedium: 'social' } },
  { prefix: 'com.reddit.frontpage', attribution: { utmSource: 'reddit', utmMedium: 'social' } },
  { prefix: 'com.pinterest', attribution: { utmSource: 'pinterest', utmMedium: 'social' } },
  { prefix: 'com.discord', attribution: { utmSource: 'discord', utmMedium: 'social' } },
  { prefix: 'com.whatsapp', attribution: { utmSource: 'whatsapp', utmMedium: 'social' } },
  { prefix: 'jp.naver.line.android', attribution: { utmSource: 'line', utmMedium: 'social' } },
  { prefix: 'com.viber.voip', attribution: { utmSource: 'viber', utmMedium: 'social' } },
  { prefix: 'com.tencent.mm', attribution: { utmSource: 'wechat', utmMedium: 'social' } },
  { prefix: 'com.snapchat.android', attribution: { utmSource: 'snapchat', utmMedium: 'social' } },
  { prefix: 'com.google.android.gm', attribution: { utmSource: 'gmail', utmMedium: 'email' } },
  {
    prefix: 'com.google.android.googlequicksearchbox',
    attribution: { utmSource: 'google', utmMedium: 'organic' },
  },
]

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
  } catch {}
}

function hasAnyUtm(utm: UtmAttribution): boolean {
  return Boolean(utm.utmSource || utm.utmMedium || utm.utmCampaign)
}

function persistUtm(utm: UtmAttribution, utmContent?: string): void {
  if (!analyticsTrackingEnabled) return
  inMemoryUtm = utm
  inMemoryUtmContent = utmContent
  if (typeof window === 'undefined' || !analyticsConsentResolved) return
  try {
    window.sessionStorage.setItem(UTM_STORAGE_KEY, JSON.stringify(utm))
    if (utmContent) {
      window.sessionStorage.setItem(UTM_CONTENT_STORAGE_KEY, utmContent)
    } else {
      window.sessionStorage.removeItem(UTM_CONTENT_STORAGE_KEY)
    }
  } catch {}
}

function persistUtmContent(utmContent: string): void {
  if (!analyticsTrackingEnabled) return
  inMemoryUtmContent = utmContent
  if (typeof window === 'undefined' || !analyticsConsentResolved) return
  try {
    window.sessionStorage.setItem(UTM_CONTENT_STORAGE_KEY, utmContent)
  } catch {}
}

function readStoredUtmRaw(): UtmAttribution {
  if (hasAnyUtm(inMemoryUtm)) {
    return inMemoryUtm
  }
  if (typeof window === 'undefined' || !analyticsConsentResolved) return inMemoryUtm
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
  } catch {}
  return inMemoryUtm
}

function getLowercaseParamKeys(searchParams: URLSearchParams): Set<string> {
  const keys = new Set<string>()
  for (const key of searchParams.keys()) {
    keys.add(key.toLowerCase())
  }
  return keys
}

function hasPlatformClickId(searchParams: URLSearchParams): boolean {
  for (const key of searchParams.keys()) {
    if (PLATFORM_CLICK_ID_KEYS.has(key.toLowerCase())) return true
  }
  return false
}

function detectFromInAppUserAgent(ua: string): UtmAttribution | null {
  if (!ua) return null
  if (/Instagram/i.test(ua)) {
    return { utmSource: 'instagram', utmMedium: 'social' }
  }
  if (/Barcelona|Threads/i.test(ua)) {
    return { utmSource: 'threads', utmMedium: 'social' }
  }
  if (/Zalo/i.test(ua)) {
    return { utmSource: 'zalo', utmMedium: 'social' }
  }
  if (/BytedanceWebview|TikTok|musical_ly|Trill/i.test(ua)) {
    return { utmSource: 'tiktok', utmMedium: 'social' }
  }
  if (/YouTube|com\.google\.android\.youtube/i.test(ua)) {
    return { utmSource: 'youtube', utmMedium: 'social' }
  }
  if (/Messenger|Orca-Android/i.test(ua)) {
    return { utmSource: 'facebook', utmMedium: 'messenger' }
  }
  if (/FBAN|FBAV|FB_IAB|FBIOS|FB4A/i.test(ua)) {
    return { utmSource: 'facebook', utmMedium: 'social' }
  }
  if (/Telegram/i.test(ua)) {
    return { utmSource: 'telegram', utmMedium: 'social' }
  }
  if (/Twitter/i.test(ua)) {
    return { utmSource: 'x', utmMedium: 'social' }
  }
  if (/LinkedInApp/i.test(ua)) {
    return { utmSource: 'linkedin', utmMedium: 'social' }
  }
  if (/Reddit/i.test(ua)) {
    return { utmSource: 'reddit', utmMedium: 'social' }
  }
  if (/Pinterest/i.test(ua)) {
    return { utmSource: 'pinterest', utmMedium: 'social' }
  }
  if (/Discord/i.test(ua)) {
    return { utmSource: 'discord', utmMedium: 'social' }
  }
  if (/WhatsApp/i.test(ua)) {
    return { utmSource: 'whatsapp', utmMedium: 'social' }
  }
  if (/Line\//i.test(ua)) {
    return { utmSource: 'line', utmMedium: 'social' }
  }
  if (/Viber/i.test(ua)) {
    return { utmSource: 'viber', utmMedium: 'social' }
  }
  if (/MicroMessenger/i.test(ua)) {
    return { utmSource: 'wechat', utmMedium: 'social' }
  }
  if (/Snapchat/i.test(ua)) {
    return { utmSource: 'snapchat', utmMedium: 'social' }
  }
  if (/GSA\//i.test(ua)) {
    return { utmSource: 'google', utmMedium: 'organic' }
  }
  return null
}

function detectFromReferrer(rawReferrer: string): UtmAttribution | null {
  const trimmed = rawReferrer.trim()
  if (!trimmed) return null

  if (trimmed.toLowerCase().startsWith('android-app://')) {
    const pkg = trimmed.slice('android-app://'.length).split('/')[0]?.toLowerCase() ?? ''
    for (const entry of ANDROID_APP_REFERRERS) {
      if (pkg === entry.prefix || pkg.startsWith(`${entry.prefix}.`)) {
        return entry.attribution
      }
    }
    return pkg
      ? { utmSource: clipUtmValue(pkg, MAX_UTM_SOURCE_LEN), utmMedium: 'app' }
      : null
  }

  try {
    const refUrl = new URL(trimmed)
    if (refUrl.origin === window.location.origin) return null
    const host = refUrl.hostname.toLowerCase().replace(/^www\./, '')

    if (/(^|\.)gemini\.google\.com$/.test(host)) {
      return { utmSource: 'gemini', utmMedium: 'ai_referral' }
    }
    if (/(^|\.)(chatgpt\.com|chat\.openai\.com)$/.test(host)) {
      return { utmSource: 'chatgpt', utmMedium: 'ai_referral' }
    }
    if (/(^|\.)perplexity\.ai$/.test(host)) {
      return { utmSource: 'perplexity', utmMedium: 'ai_referral' }
    }
    if (/(^|\.)claude\.ai$/.test(host)) {
      return { utmSource: 'claude', utmMedium: 'ai_referral' }
    }
    if (/(^|\.)copilot\.microsoft\.com$/.test(host)) {
      return { utmSource: 'copilot', utmMedium: 'ai_referral' }
    }

    if (/(^|\.)(instagram\.com|instagr\.am)$/.test(host) || host === 'ig.me') {
      return { utmSource: 'instagram', utmMedium: 'social' }
    }
    if (/(^|\.)(threads\.net|threads\.com)$/.test(host)) {
      return { utmSource: 'threads', utmMedium: 'social' }
    }
    if (/(^|\.)messenger\.com$/.test(host) || host === 'm.me') {
      return { utmSource: 'facebook', utmMedium: 'messenger' }
    }
    if (/(^|\.)(facebook|fb)\.com$/.test(host) || host === 'fb.me') {
      return { utmSource: 'facebook', utmMedium: 'social' }
    }
    if (/(^|\.)(zalo\.me|zaloapp\.com|zalo\.vn)$/.test(host)) {
      return { utmSource: 'zalo', utmMedium: 'social' }
    }
    if (/(^|\.)(youtube\.com|youtu\.be|youtube-nocookie\.com)$/.test(host)) {
      return { utmSource: 'youtube', utmMedium: 'social' }
    }
    if (/(^|\.)(tiktok\.com|tiktokv\.com)$/.test(host)) {
      return { utmSource: 'tiktok', utmMedium: 'social' }
    }
    if (/(^|\.)(t\.me|telegram\.me|telegram\.org)$/.test(host)) {
      return { utmSource: 'telegram', utmMedium: 'social' }
    }
    if (/(^|\.)(x\.com|twitter\.com)$/.test(host) || host === 't.co') {
      return { utmSource: 'x', utmMedium: 'social' }
    }
    if (/(^|\.)(linkedin\.com|lnkd\.in)$/.test(host)) {
      return { utmSource: 'linkedin', utmMedium: 'social' }
    }
    if (/(^|\.)(reddit\.com|redd\.it)$/.test(host)) {
      return { utmSource: 'reddit', utmMedium: 'social' }
    }
    if (/(^|\.)pinterest\.[a-z.]+$/.test(host) || host === 'pin.it') {
      return { utmSource: 'pinterest', utmMedium: 'social' }
    }
    if (/(^|\.)(discord\.com|discordapp\.com|discord\.gg)$/.test(host)) {
      return { utmSource: 'discord', utmMedium: 'social' }
    }
    if (/(^|\.)(whatsapp\.com|wa\.me)$/.test(host)) {
      return { utmSource: 'whatsapp', utmMedium: 'social' }
    }
    if (/(^|\.)(line\.me|line\.naver\.jp)$/.test(host)) {
      return { utmSource: 'line', utmMedium: 'social' }
    }
    if (/(^|\.)viber\.com$/.test(host)) {
      return { utmSource: 'viber', utmMedium: 'social' }
    }
    if (/(^|\.)(weixin\.qq\.com|wechat\.com)$/.test(host)) {
      return { utmSource: 'wechat', utmMedium: 'social' }
    }
    if (/(^|\.)snapchat\.com$/.test(host)) {
      return { utmSource: 'snapchat', utmMedium: 'social' }
    }

    if (/(^|\.)mail\.google\.com$/.test(host)) {
      return { utmSource: 'gmail', utmMedium: 'email' }
    }

    if (/(^|\.)google\.[a-z.]+$/.test(host)) {
      return { utmSource: 'google', utmMedium: 'organic' }
    }
    if (/(^|\.)search\.brave\.com$/.test(host)) {
      return { utmSource: 'brave', utmMedium: 'organic' }
    }
    if (/(^|\.)yandex\.[a-z.]+$/.test(host)) {
      return { utmSource: 'yandex', utmMedium: 'organic' }
    }
    const searchEngineMatch = /(^|\.)(bing|coccoc|duckduckgo|yahoo|baidu)\.com$/.exec(host)
    if (searchEngineMatch?.[2]) {
      return { utmSource: searchEngineMatch[2], utmMedium: 'organic' }
    }

    return {
      utmSource: clipUtmValue(host, MAX_UTM_SOURCE_LEN),
      utmMedium: 'referral',
    }
  } catch {
    return null
  }
}

function detectInboundPlatform(searchParams: URLSearchParams): UtmAttribution | null {
  if (typeof window === 'undefined') return null
  const paramKeys = getLowercaseParamKeys(searchParams)

  if (paramKeys.has('igsh') || paramKeys.has('igshid') || paramKeys.has('ig_rid')) {
    return { utmSource: 'instagram', utmMedium: 'social' }
  }
  if (paramKeys.has('gidzl') || paramKeys.has('zarsrc') || paramKeys.has('zalo_source')) {
    return { utmSource: 'zalo', utmMedium: 'social' }
  }
  if (paramKeys.has('ttclid') || paramKeys.has('tt_medium')) {
    return { utmSource: 'tiktok', utmMedium: 'social' }
  }
  if (paramKeys.has('gclid') || paramKeys.has('gbraid') || paramKeys.has('wbraid')) {
    return { utmSource: 'google', utmMedium: 'cpc' }
  }
  if (paramKeys.has('srsltid')) {
    return { utmSource: 'google', utmMedium: 'organic' }
  }
  if (paramKeys.has('twclid')) {
    return { utmSource: 'x', utmMedium: 'social' }
  }
  if (paramKeys.has('li_fat_id')) {
    return { utmSource: 'linkedin', utmMedium: 'social' }
  }
  if (paramKeys.has('rdt_cid')) {
    return { utmSource: 'reddit', utmMedium: 'social' }
  }
  if (paramKeys.has('epik')) {
    return { utmSource: 'pinterest', utmMedium: 'social' }
  }
  if (paramKeys.has('msclkid')) {
    return { utmSource: 'bing', utmMedium: 'cpc' }
  }
  if (paramKeys.has('sccid')) {
    return { utmSource: 'snapchat', utmMedium: 'social' }
  }

  const fromUa = detectFromInAppUserAgent(navigator.userAgent || '')
  if (fromUa) return fromUa

  const fromReferrer = detectFromReferrer(document.referrer || '')
  if (fromReferrer) return fromReferrer

  if (paramKeys.has('fbclid')) {
    return { utmSource: 'facebook', utmMedium: 'social' }
  }

  return null
}

export function setAnalyticsTrackingEnabled(enabled: boolean, resolved = true): void {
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
  if (typeof window !== 'undefined') {
    try {
      const storedSid = window.sessionStorage.getItem(SESSION_STORAGE_KEY)
      if (storedSid) {
        inMemorySessionId = storedSid
      } else if (inMemorySessionId) {
        window.sessionStorage.setItem(SESSION_STORAGE_KEY, inMemorySessionId)
      }
    } catch {}
  }
  if (hasAnyUtm(inMemoryUtm)) {
    persistUtm(inMemoryUtm, inMemoryUtmContent)
  } else if (inMemoryUtmContent) {
    persistUtmContent(inMemoryUtmContent)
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
  if (!analyticsTrackingEnabled) return fallbackId
  if (analyticsConsentResolved) {
    try {
      const existing = window.sessionStorage.getItem(SESSION_STORAGE_KEY)
      if (existing) {
        inMemorySessionId = existing
        return existing
      }
    } catch {}
  }
  const generated =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : fallbackId
  inMemorySessionId = generated
  if (analyticsConsentResolved) {
    try {
      window.sessionStorage.setItem(SESSION_STORAGE_KEY, generated)
    } catch {}
  }
  return generated
}

export function setReferralUtmAttribution(
  referralCode: string,
  keepUtmContent?: string,
): UtmAttribution {
  if (!analyticsTrackingEnabled) return {}
  const existing = readStoredUtmRaw()
  if (hasAnyUtm(existing)) return existing
  const normalized = clipUtmValue(referralCode.toUpperCase(), MAX_UTM_CAMPAIGN_LEN)
  if (!normalized) return existing
  persistUtm(
    {
      utmSource: 'referral',
      utmMedium: 'referral',
      utmCampaign: normalized,
    },
    clipUtmValue(keepUtmContent, MAX_UTM_CAMPAIGN_LEN),
  )
  return inMemoryUtm
}

export function captureUtmParams(searchParams: URLSearchParams): UtmAttribution {
  if (!analyticsTrackingEnabled) return {}
  const existing = readStoredUtmRaw()
  const utmCampaign = clipUtmValue(searchParams.get('utm_campaign'), MAX_UTM_CAMPAIGN_LEN)
  const utmContent = clipUtmValue(searchParams.get('utm_content'), MAX_UTM_CAMPAIGN_LEN)

  const rawUtmSource = clipUtmValue(
    searchParams.get('utm_source'),
    MAX_UTM_SOURCE_LEN,
  )?.toLowerCase()
  const normalizedUtmSource =
    rawUtmSource === 'chatgpt.com'
      ? 'chatgpt'
      : rawUtmSource === 'ig'
        ? 'instagram'
        : rawUtmSource === 'fb'
          ? 'facebook'
          : rawUtmSource === 'yt' || rawUtmSource === 'ytb'
            ? 'youtube'
            : rawUtmSource
  const utmMedium = clipUtmValue(
    searchParams.get('utm_medium'),
    MAX_UTM_MEDIUM_LEN,
  )?.toLowerCase()

  if (normalizedUtmSource && utmMedium) {
    persistUtm(
      { utmSource: normalizedUtmSource, utmMedium, utmCampaign },
      utmContent,
    )
    return inMemoryUtm
  }

  const detected = detectInboundPlatform(searchParams)
  if (detected?.utmSource) {
    if (!hasAnyUtm(existing) || hasPlatformClickId(searchParams)) {
      persistUtm(
        {
          utmSource: detected.utmSource,
          utmMedium: detected.utmMedium,
          utmCampaign,
        },
        utmContent ?? getUtmContent(),
      )
      return inMemoryUtm
    }
  }

  const refCode = searchParams.get('ref')?.trim()
  if (refCode) {
    return setReferralUtmAttribution(refCode, utmContent)
  }

  if ((normalizedUtmSource || utmMedium || utmCampaign) && !hasAnyUtm(existing)) {
    persistUtm(
      { utmSource: normalizedUtmSource, utmMedium, utmCampaign },
      utmContent,
    )
    return inMemoryUtm
  }

  if (utmContent) {
    persistUtmContent(utmContent)
  }

  return existing
}

export function getUtmContent(): string | undefined {
  if (!analyticsTrackingEnabled) return undefined
  if (inMemoryUtmContent) return inMemoryUtmContent
  if (typeof window === 'undefined' || !analyticsConsentResolved) return undefined
  try {
    const raw = clipUtmValue(
      window.sessionStorage.getItem(UTM_CONTENT_STORAGE_KEY),
      MAX_UTM_CAMPAIGN_LEN,
    )
    if (raw) {
      inMemoryUtmContent = raw
      return raw
    }
  } catch {}
  return undefined
}

export function getUtmAttribution(): UtmAttribution {
  if (!analyticsTrackingEnabled) return {}
  const stored = readStoredUtmRaw()
  if (hasAnyUtm(stored) || typeof window === 'undefined') {
    return stored
  }
  return captureUtmParams(new URLSearchParams(window.location.search))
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
  } catch {}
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
