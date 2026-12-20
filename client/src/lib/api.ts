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
  /** Skip automatic 401 token refresh retry */
  skipAuthRefresh?: boolean
}

const PUBLIC_AUTH_PATHS = new Set([
  '/identity/auth/login',
  '/identity/auth/register',
  '/identity/auth/register/verify',
  '/identity/auth/refresh',
  '/identity/auth/logout',
  '/identity/auth/forgot-password',
  '/identity/auth/verify-otp',
  '/identity/auth/reset-password',
])

let refreshPromise: Promise<boolean> | null = null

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

async function refreshAuthSession(): Promise<boolean> {
  if (typeof window === 'undefined') return false
  if (!refreshPromise) {
    refreshPromise = fetch(`${getApiBaseUrl()}/identity/auth/refresh`, {
      method: 'POST',
      credentials: 'include',
    })
      .then((res) => res.ok)
      .catch(() => false)
      .finally(() => {
        refreshPromise = null
      })
  }
  return refreshPromise
}

export async function apiFetch<T>(
  path: string,
  options: ApiRequestOptions = {},
): Promise<ApiSuccessResponse<T>> {
  const { body, cookie, headers, skipAuthRefresh = false, ...rest } = options
  const normalizedPath = path.startsWith('/') ? path : `/${path}`
  const url = `${getApiBaseUrl()}${normalizedPath}`

  const requestHeaders = new Headers(headers)
  if (body !== undefined && !(body instanceof FormData) && !requestHeaders.has('Content-Type')) {
    requestHeaders.set('Content-Type', 'application/json')
  }
  if (cookie) {
    requestHeaders.set('Cookie', cookie)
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

  const normalizedBasePath = normalizedPath.split('?')[0]

  if (
    response.status === 401 &&
    !skipAuthRefresh &&
    typeof window !== 'undefined' &&
    !PUBLIC_AUTH_PATHS.has(normalizedBasePath)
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
