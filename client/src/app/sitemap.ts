import type { MetadataRoute } from 'next'
import { getServerApiBaseUrl } from '@/lib/api'
import { SITE_URL, toVietnameseSlug } from '@/lib/seo'
import type { SitemapFullResponse } from '@/types/analytics'

const API_BASE = getServerApiBaseUrl()

const FALLBACK_DISTRICTS = [
  'tp-thu-duc',
  'quan-binh-thanh',
  'quan-1',
  'quan-7',
  'quan-cau-giay',
  'quan-dong-da',
  'quan-hai-chau',
] as const
const FALLBACK_SPORTS = ['football', 'badminton', 'pickleball', 'tennis'] as const

async function fetchFullSitemap(): Promise<SitemapFullResponse | null> {
  try {
    const res = await fetch(`${API_BASE}/seo-analytics/articles/sitemap/full`, {
      next: { revalidate: 600 },
    })
    if (!res.ok) return null
    const json = (await res.json()) as { data?: SitemapFullResponse }
    return json.data ?? null
  } catch {
    return null
  }
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const now = new Date()
  const staticPaths = [
    '',
    '/san',
    '/keo',
    '/shop',
    '/blog',
    '/xac-thuc-chung-tu',
    '/chinh-sach-bao-mat',
  ]

  const full = await fetchFullSitemap()

  const qualifiedLandingPages = (full?.landingPages ?? []).filter(
    (lp) => lp.venueCount >= 2 || Boolean(lp.hasArticle),
  )

  const localSeoEntries: MetadataRoute.Sitemap =
    full !== null
      ? qualifiedLandingPages.map((lp) => ({
          url: `${SITE_URL}${lp.canonicalPath || `/san/khu-vuc/${toVietnameseSlug(lp.district)}/${lp.sportType.toLowerCase()}`}`,
          lastModified: now,
          changeFrequency: 'weekly',
          priority: 0.75,
        }))
      : FALLBACK_DISTRICTS.flatMap((d) =>
          FALLBACK_SPORTS.map((s) => ({
            url: `${SITE_URL}/san/khu-vuc/${d}/${s}`,
            lastModified: now,
            changeFrequency: 'weekly' as const,
            priority: 0.7,
          })),
        )

  return [
    ...staticPaths.map((path) => ({
      url: `${SITE_URL}${path}`,
      lastModified: now,
      changeFrequency: 'daily' as const,
      priority: path === '' ? 1 : 0.8,
    })),
    ...localSeoEntries,
    ...(full?.venues ?? []).map((v) => ({
      url: `${SITE_URL}/san/${v.slug}`,
      lastModified: v.updatedAt ? new Date(v.updatedAt) : now,
      changeFrequency: 'daily' as const,
      priority: 0.8,
    })),
    ...(full?.products ?? []).map((p) => ({
      url: `${SITE_URL}/shop/product/${p.slug}`,
      lastModified: p.updatedAt ? new Date(p.updatedAt) : now,
      changeFrequency: 'weekly' as const,
      priority: 0.7,
    })),
    ...(full?.shops ?? []).map((s) => ({
      url: `${SITE_URL}/cua-hang/${s.slug}`,
      lastModified: s.updatedAt ? new Date(s.updatedAt) : now,
      changeFrequency: 'weekly' as const,
      priority: 0.7,
    })),
    ...(full?.articles ?? []).map((a) => ({
      url: `${SITE_URL}/blog/${a.slug}`,
      lastModified: a.publishedAt ? new Date(a.publishedAt) : now,
      changeFrequency: 'weekly' as const,
      priority: 0.65,
    })),
  ]
}
