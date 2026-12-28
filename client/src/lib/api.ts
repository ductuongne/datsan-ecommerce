import type { ApiErrorResponse, ApiSuccessResponse } from '@/types/api'

export class ApiClientError extends Error {
  public readonly statusCode: number
  public readonly code: string
  public readonly details?: Record<string, string[] | undefined>

  constructor(
    statusCode: number,
    code: string,
    message: string,
    details?: Record<string, string[] | undefined>,
  ) {
    super(message)
    this.name = 'ApiClientError'
    this.statusCode = statusCode
    this.code = code
    this.details = details
  }
}

export function getApiErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof ApiClientError) {
    if (err.details) {
      for (const messages of Object.values(err.details)) {
        if (messages && messages.length > 0 && messages[0]) {
          return messages[0]
        }
      }
    }
    return err.message || fallback
  }
  return fallback
}

export interface ApiRequestOptions extends Omit<RequestInit, 'body'> {
  body?: unknown
  /** Forwarded Cookie header when calling from Next.js Server Components */
  cookie?: string
  /** Optional Idempotency-Key header for safe retries on mutating endpoints */
  idempotencyKey?: string
  /** Skip automatic 401 token refresh retry */
  skipAuthRefresh?: boolean
  /** Skip automatic 403 CSRF token refresh retry */
  skipCsrfRetry?: boolean
}

export function createIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  return `idem_${Date.now()}_${Math.random().toString(36).slice(2, 12)}`
}

const SKIP_REFRESH_PATHS = new Set([
  '/identity/auth/login',
  '/identity/auth/register',
  '/identity/auth/register/verify',
  '/identity/auth/refresh',
  '/identity/auth/logout',
  '/identity/auth/forgot-password',
  '/identity/auth/verify-otp',
  '/identity/auth/reset-password',
])

const CSRF_EXEMPT_PATHS = new Set([
  '/identity/auth/login',
  '/identity/auth/register',
  '/identity/auth/register/verify',
  '/identity/auth/forgot-password',
  '/identity/auth/verify-otp',
  '/identity/auth/reset-password',
  '/seo-analytics/analytics/events',
])

const REFERRAL_CLICK_REGEX = /^\/engage-promo\/referrals\/[^/]+\/click$/
const ARTICLE_VIEW_REGEX = /^\/seo-analytics\/articles\/slug\/[^/]+\/view$/

function isCsrfExemptPath(basePath: string): boolean {
  return (
    CSRF_EXEMPT_PATHS.has(basePath) ||
    REFERRAL_CLICK_REGEX.test(basePath) ||
    ARTICLE_VIEW_REGEX.test(basePath)
  )
}

const REFRESH_PROBED_KEY = 'datsan_refresh_probed'

function hasSessionHintCookie(): boolean {
  if (typeof document === 'undefined') return false
  return /(?:^|;\s*)has_session=1(?:;|$)/.test(document.cookie)
}

function hasRefreshProbed(): boolean {
  if (typeof window === 'undefined') return true
  try {
    return window.sessionStorage.getItem(REFRESH_PROBED_KEY) === '1'
  } catch {
    return false
  }
}

export function markRefreshProbed(probed: boolean): void {
  if (typeof window === 'undefined') return
  try {
    if (probed) {
      window.sessionStorage.setItem(REFRESH_PROBED_KEY, '1')
    } else {
      window.sessionStorage.removeItem(REFRESH_PROBED_KEY)
    }
  } catch {}
}

async function isCsrfErrorResponse(response: Response): Promise<boolean> {
  if (response.status !== 403) return false
  const contentType = response.headers.get('content-type') || ''
  if (!contentType.includes('application/json')) return false
  const payload = (await response.clone().json().catch(() => null)) as
    | Partial<ApiErrorResponse>
    | null
  return Boolean(payload?.error?.message?.includes('CSRF'))
}

function buildHeadersWithCsrf(
  headers: HeadersInit | undefined,
  csrfToken: string,
): Headers {
  const nextHeaders = new Headers(headers)
  nextHeaders.set('X-CSRF-Token', csrfToken)
  return nextHeaders
}

let refreshPromise: Promise<boolean> | null = null
let csrfTokenPromise: Promise<string | null> | null = null

const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE'])

function readCsrfCookie(): string | null {
  if (typeof document === 'undefined') return null
  const match = document.cookie.match(/(?:^|;\s*)csrf_token=([^;]+)/)
  return match ? decodeURIComponent(match[1]) : null
}

async function ensureCsrfToken(forceRefresh = false): Promise<string | null> {
  if (typeof window === 'undefined') return null
  if (!forceRefresh) {
    const existing = readCsrfCookie()
    if (existing) return existing
  }
  if (!csrfTokenPromise) {
    csrfTokenPromise = fetch(`${getApiBaseUrl()}/identity/auth/csrf-token`, {
      method: 'GET',
      credentials: 'include',
    })
      .then(async (res) => {
        if (!res.ok) return null
        const json = (await res.json().catch(() => null)) as
          | { data?: { csrfToken?: string } }
          | null
        return json?.data?.csrfToken ?? readCsrfCookie()
      })
      .catch(() => null)
      .finally(() => {
        csrfTokenPromise = null
      })
  }
  return csrfTokenPromise
}

export function getServerApiBaseUrl(): string {
  const internalOrigin = (
    process.env.API_INTERNAL_URL ||
    (process.env.NEXT_PUBLIC_API_URL?.startsWith('http')
      ? process.env.NEXT_PUBLIC_API_URL.replace(/\/api\/v1\/?$/, '')
      : 'http://localhost:4000')
  ).replace(/\/$/, '')
  return `${internalOrigin}/api/v1`
}

function getApiBaseUrl(): string {
  if (typeof window === 'undefined') {
    return getServerApiBaseUrl()
  }
  return (process.env.NEXT_PUBLIC_API_URL || '/api/v1').replace(/\/$/, '')
}

async function postRefreshRequest(csrfToken: string | null): Promise<Response> {
  const headers = new Headers()
  if (csrfToken) {
    headers.set('X-CSRF-Token', csrfToken)
  }
  return fetch(`${getApiBaseUrl()}/identity/auth/refresh`, {
    method: 'POST',
    headers,
    credentials: 'include',
  })
}

async function refreshAuthSession(): Promise<boolean> {
  if (typeof window === 'undefined') return false
  if (!refreshPromise) {
    refreshPromise = (async () => {
      try {
        const csrfToken = await ensureCsrfToken()
        let res = await postRefreshRequest(csrfToken)
        if (await isCsrfErrorResponse(res)) {
          const freshToken = await ensureCsrfToken(true)
          if (freshToken) {
            res = await postRefreshRequest(freshToken)
          }
        }
        if (res.ok) {
          markRefreshProbed(false)
          return true
        }
        if (res.status === 401 || res.status === 403) {
          markRefreshProbed(true)
        }
        return false
      } catch {
        return false
      }
    })().finally(() => {
      refreshPromise = null
    })
  }
  return refreshPromise
}

export async function apiFetch<T>(
  path: string,
  options: ApiRequestOptions = {},
): Promise<ApiSuccessResponse<T>> {
  const {
    body,
    cookie,
    headers,
    idempotencyKey,
    skipAuthRefresh = false,
    skipCsrfRetry = false,
    ...rest
  } = options
  const normalizedPath = path.startsWith('/') ? path : `/${path}`
  const normalizedBasePath = normalizedPath.split('?')[0]
  const url = `${getApiBaseUrl()}${normalizedPath}`

  const requestHeaders = new Headers(headers)
  if (body !== undefined && !(body instanceof FormData) && !requestHeaders.has('Content-Type')) {
    requestHeaders.set('Content-Type', 'application/json')
  }
  if (cookie) {
    requestHeaders.set('Cookie', cookie)
  }
  if (idempotencyKey && !requestHeaders.has('Idempotency-Key')) {
    requestHeaders.set('Idempotency-Key', idempotencyKey)
  }

  const method = (rest.method ?? 'GET').toUpperCase()
  const needsCsrf =
    typeof window !== 'undefined' &&
    MUTATING_METHODS.has(method) &&
    !isCsrfExemptPath(normalizedBasePath)

  if (needsCsrf && !requestHeaders.has('X-CSRF-Token')) {
    const csrfToken = await ensureCsrfToken()
    if (csrfToken) {
      requestHeaders.set('X-CSRF-Token', csrfToken)
    }
  }

  const response = await fetch(url, {
    ...rest,
    headers: requestHeaders,
    credentials: 'include',
    body:
      body === undefined
        ? undefined
        : body instanceof FormData
          ? body
          : JSON.stringify(body),
  })

  if (needsCsrf && !skipCsrfRetry && (await isCsrfErrorResponse(response))) {
    const freshToken = await ensureCsrfToken(true)
    if (freshToken) {
      return apiFetch<T>(path, {
        ...options,
        headers: buildHeadersWithCsrf(headers, freshToken),
        skipCsrfRetry: true,
      })
    }
  }

  const canTryRefresh = hasSessionHintCookie() || !hasRefreshProbed()
  if (
    response.status === 401 &&
    !skipAuthRefresh &&
    typeof window !== 'undefined' &&
    !SKIP_REFRESH_PATHS.has(normalizedBasePath) &&
    canTryRefresh
  ) {
    let shouldRefresh = true
    if (normalizedBasePath === '/identity/auth/change-password') {
      const clonedPayload = (await response.clone().json().catch(() => null)) as
        | Partial<ApiErrorResponse>
        | null
      if (clonedPayload?.error?.message?.includes('Mật khẩu hiện tại')) {
        shouldRefresh = false
      }
    }
    if (shouldRefresh) {
      const refreshed = await refreshAuthSession()
      if (refreshed) {
        return apiFetch<T>(path, { ...options, skipAuthRefresh: true })
      }
    }
  }

  if (response.status === 204) {
    return { data: undefined as T }
  }

  const contentType = response.headers.get('content-type') || ''
  const isJson = contentType.includes('application/json')
  const payload = isJson ? await response.json().catch(() => null) : null

  if (!response.ok) {
    const errorPayload = payload as Partial<ApiErrorResponse> | null
    throw new ApiClientError(
      response.status,
      errorPayload?.error?.code || 'REQUEST_FAILED',
      errorPayload?.error?.message || 'Yêu cầu thất bại, vui lòng thử lại sau',
      errorPayload?.error?.details,
    )
  }

  return payload as ApiSuccessResponse<T>
}

export interface ApiBlobResponse {
  blob: Blob
  filename: string
  signature: string | null
  issuedAt: string | null
}

function parseContentDispositionFilename(
  header: string | null,
  fallback: string,
): string {
  if (!header) return fallback
  const utf8Match = header.match(/filename\*\s*=\s*UTF-8''([^;\s]+)/i)
  if (utf8Match?.[1]) {
    try {
      return decodeURIComponent(utf8Match[1].trim())
    } catch {
      return utf8Match[1].trim()
    }
  }
  const asciiMatch = header.match(/filename="?([^";]+)"?/i)
  return asciiMatch?.[1]?.trim() || fallback
}

export async function apiFetchBlob(
  path: string,
  options: ApiRequestOptions = {},
  fallbackFilename = 'document.pdf',
): Promise<ApiBlobResponse> {
  const {
    body,
    cookie,
    headers,
    skipAuthRefresh = false,
    skipCsrfRetry = false,
    ...rest
  } = options
  const normalizedPath = path.startsWith('/') ? path : `/${path}`
  const normalizedBasePath = normalizedPath.split('?')[0]
  const url = `${getApiBaseUrl()}${normalizedPath}`
  const requestHeaders = new Headers(headers)
  if (body !== undefined && !(body instanceof FormData) && !requestHeaders.has('Content-Type')) {
    requestHeaders.set('Content-Type', 'application/json')
  }
  if (cookie) {
    requestHeaders.set('Cookie', cookie)
  }

  const method = (rest.method ?? 'GET').toUpperCase()
  const needsCsrf =
    typeof window !== 'undefined' &&
    MUTATING_METHODS.has(method) &&
    !isCsrfExemptPath(normalizedBasePath)

  if (needsCsrf && !requestHeaders.has('X-CSRF-Token')) {
    const csrfToken = await ensureCsrfToken()
    if (csrfToken) {
      requestHeaders.set('X-CSRF-Token', csrfToken)
    }
  }

  const response = await fetch(url, {
    ...rest,
    headers: requestHeaders,
    credentials: 'include',
    body:
      body === undefined
        ? undefined
        : body instanceof FormData
          ? body
          : JSON.stringify(body),
  })

  if (needsCsrf && !skipCsrfRetry && (await isCsrfErrorResponse(response))) {
    const freshToken = await ensureCsrfToken(true)
    if (freshToken) {
      return apiFetchBlob(
        path,
        {
          ...options,
          headers: buildHeadersWithCsrf(headers, freshToken),
          skipCsrfRetry: true,
        },
        fallbackFilename,
      )
    }
  }

  const canTryRefresh = hasSessionHintCookie() || !hasRefreshProbed()
  if (
    response.status === 401 &&
    !skipAuthRefresh &&
    typeof window !== 'undefined' &&
    !SKIP_REFRESH_PATHS.has(normalizedBasePath) &&
    canTryRefresh
  ) {
    const refreshed = await refreshAuthSession()
    if (refreshed) {
      return apiFetchBlob(path, { ...options, skipAuthRefresh: true }, fallbackFilename)
    }
  }

  if (!response.ok) {
    const contentType = response.headers.get('content-type') || ''
    const payload = contentType.includes('application/json')
      ? ((await response.json().catch(() => null)) as Partial<ApiErrorResponse> | null)
      : null
    throw new ApiClientError(
      response.status,
      payload?.error?.code || 'REQUEST_FAILED',
      payload?.error?.message || 'Không thể tải tài liệu, vui lòng thử lại sau',
      payload?.error?.details,
    )
  }

  const blob = await response.blob()
  const filename = parseContentDispositionFilename(
    response.headers.get('content-disposition'),
    fallbackFilename,
  )
  const signature = response.headers.get('x-document-signature')
  const issuedAt = response.headers.get('x-document-issued-at')

  return { blob, filename, signature, issuedAt }
}

export function triggerBlobDownload(blob: Blob, filename: string): void {
  if (typeof window === 'undefined') return
  const blobUrl = window.URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = blobUrl
  link.download = filename
  document.body.appendChild(link)
  link.click()
  link.remove()
  window.setTimeout(() => window.URL.revokeObjectURL(blobUrl), 1000)
}
