import type { MetadataRoute } from 'next'
import { getServerApiBaseUrl } from '@/lib/api'
import { SITE_URL } from '@/lib/seo'

const API_BASE = getServerApiBaseUrl()

interface PaginatedSlugResponse {
  data?: Array<{ slug?: string; updatedAt?: string }>
  meta?: { page: number; totalPages: number }
}

async function fetchAllSlugs(
  endpoint: string,
  maxPages = 20,
): Promise<Array<{ slug: string; updatedAt?: string }>> {
  const results: Array<{ slug: string; updatedAt?: string }> = []
  const sep = endpoint.includes('?') ? '&' : '?'

  for (let page = 1; page <= maxPages; page += 1) {
    try {
      const res = await fetch(`${API_BASE}${endpoint}${sep}limit=100&page=${page}`, {
        next: { revalidate: 600 },
      })
      if (!res.ok) break
      const json = (await res.json()) as PaginatedSlugResponse
      const batch = (json.data ?? []).filter(
        (item): item is { slug: string; updatedAt?: string } => Boolean(item.slug),
      )
      results.push(...batch)
      const totalPages = json.meta?.totalPages ?? 1
      if (page >= totalPages || batch.length === 0) break
    } catch {
      break
    }
  }
  return results
}

const SEO_LOCAL_DISTRICTS = [
  'tp-thu-duc',
  'binh-thanh',
  'quan-1',
  'quan-7',
  'cau-giay',
  'dong-da',
  'hai-chau',
] as const

const SEO_LOCAL_SPORTS = ['football', 'badminton', 'pickleball', 'tennis'] as const

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const now = new Date()
  const staticPaths = ['', '/san', '/keo', '/shop', '/blog']

  const [venues, products, shops, articles] = await Promise.all([
    fetchAllSlugs('/booking-o2o/venues'),
    fetchAllSlugs('/marketplace/products'),
    fetchAllSlugs('/marketplace/shops'),
    fetchAllSlugs('/seo-analytics/articles/sitemap', 5),
  ])

  const localSeoEntries: MetadataRoute.Sitemap = SEO_LOCAL_DISTRICTS.flatMap((d) =>
    SEO_LOCAL_SPORTS.map((s) => ({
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
    ...venues.map((v) => ({
      url: `${SITE_URL}/san/${v.slug}`,
      lastModified: v.updatedAt ? new Date(v.updatedAt) : now,
      changeFrequency: 'daily' as const,
      priority: 0.8,
    })),
    ...products.map((p) => ({
      url: `${SITE_URL}/shop/product/${p.slug}`,
      lastModified: p.updatedAt ? new Date(p.updatedAt) : now,
      changeFrequency: 'weekly' as const,
      priority: 0.7,
    })),
    ...shops.map((s) => ({
      url: `${SITE_URL}/cua-hang/${s.slug}`,
      lastModified: s.updatedAt ? new Date(s.updatedAt) : now,
      changeFrequency: 'weekly' as const,
      priority: 0.7,
    })),
    ...articles.map((a) => ({
      url: `${SITE_URL}/blog/${a.slug}`,
      lastModified: a.updatedAt ? new Date(a.updatedAt) : now,
      changeFrequency: 'weekly' as const,
      priority: 0.6,
    })),
  ]
}
