import type { MetadataRoute } from 'next'
import { SITE_URL } from '@/lib/seo'

const API_BASE = (process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api/v1').replace(
  /\/$/,
  '',
)

async function fetchSlugs(path: string): Promise<Array<{ slug: string; updatedAt?: string }>> {
  try {
    const res = await fetch(`${API_BASE}${path}`, { next: { revalidate: 600 } })
    if (!res.ok) return []
    const json = (await res.json()) as {
      data?: Array<{ slug?: string; updatedAt?: string }>
    }
    return (json.data ?? []).filter((item): item is { slug: string; updatedAt?: string } =>
      Boolean(item.slug),
    )
  } catch {
    return []
  }
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const now = new Date()
  const staticPaths = ['', '/san', '/keo', '/shop', '/blog']

  const [venues, products, shops, articles] = await Promise.all([
    fetchSlugs('/booking-o2o/venues?limit=100'),
    fetchSlugs('/marketplace/products?limit=100'),
    fetchSlugs('/marketplace/shops?limit=100'),
    fetchSlugs('/seo-analytics/articles/sitemap'),
  ])

  return [
    ...staticPaths.map((path) => ({
      url: `${SITE_URL}${path}`,
      lastModified: now,
      changeFrequency: 'daily' as const,
      priority: path === '' ? 1 : 0.8,
    })),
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
