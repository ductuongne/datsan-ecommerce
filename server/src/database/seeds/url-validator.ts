import fs from 'node:fs'
import path from 'node:path'

export interface UrlValidationIssue {
  url: string
  reason: string
}

export interface UrlValidationResult {
  totalChecked: number
  validCount: number
  invalidIssues: UrlValidationIssue[]
}

const LOCAL_IMAGES_DIR = path.resolve(
  __dirname,
  '../../../../client/public/images',
)

function isLocalImageUrl(rawUrl: string): string | null {
  if (rawUrl.startsWith('/images/')) {
    return rawUrl.slice('/images/'.length)
  }
  try {
    const parsed = new URL(rawUrl)
    if (
      (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1') &&
      parsed.pathname.startsWith('/images/')
    ) {
      return parsed.pathname.slice('/images/'.length)
    }
  } catch {
    return null
  }
  return null
}

export function isValidHttpUrl(rawUrl: string): boolean {
  if (!rawUrl || typeof rawUrl !== 'string') return false
  if (/[\r\n\t]/.test(rawUrl)) return false
  if (rawUrl.startsWith('/images/')) return !rawUrl.includes('..')
  try {
    const parsed = new URL(rawUrl)
    return parsed.protocol === 'http:' || parsed.protocol === 'https:'
  } catch {
    return false
  }
}

export async function validateSeedUrls(
  urls: Iterable<string>,
  options: { checkRemoteHttp?: boolean; timeoutMs?: number } = {},
): Promise<UrlValidationResult> {
  const uniqueUrls = Array.from(new Set(Array.from(urls).filter(Boolean)))
  const invalidIssues: UrlValidationIssue[] = []
  const remoteUrls: string[] = []
  let validCount = 0

  for (const url of uniqueUrls) {
    if (!isValidHttpUrl(url)) {
      invalidIssues.push({ url, reason: 'Invalid URL syntax or unsupported protocol' })
      continue
    }

    const localFile = isLocalImageUrl(url)
    if (localFile !== null) {
      const resolvedPath = path.join(LOCAL_IMAGES_DIR, localFile)
      if (fs.existsSync(resolvedPath)) {
        validCount += 1
      } else {
        invalidIssues.push({ url, reason: `Missing local image file: ${localFile}` })
      }
      continue
    }

    remoteUrls.push(url)
  }

  if (options.checkRemoteHttp && remoteUrls.length > 0) {
    const timeoutMs = options.timeoutMs ?? 8000
    const batchSize = 6
    for (let i = 0; i < remoteUrls.length; i += batchSize) {
      const batch = remoteUrls.slice(i, i + batchSize)
      const results = await Promise.all(
        batch.map(async (url) => {
          try {
            const res = await fetch(url, {
              method: 'HEAD',
              signal: AbortSignal.timeout(timeoutMs),
            })
            if (res.ok) return { url, ok: true as const }
            return { url, ok: false as const, reason: `HTTP ${res.status}` }
          } catch (err) {
            return {
              url,
              ok: false as const,
              reason: err instanceof Error ? err.message : 'Network error',
            }
          }
        }),
      )
      for (const r of results) {
        if (r.ok) validCount += 1
        else invalidIssues.push({ url: r.url, reason: r.reason })
      }
    }
  } else {
    validCount += remoteUrls.length
  }

  return {
    totalChecked: uniqueUrls.length,
    validCount,
    invalidIssues,
  }
}
