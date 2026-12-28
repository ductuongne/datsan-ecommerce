import { getServerApiBaseUrl } from '@/lib/api'
import { SITE_URL, toAbsoluteUrl } from '@/lib/seo'
import type { SeoArticleItem } from '@/types/analytics'

const API_BASE = getServerApiBaseUrl()

function escapeXml(value: string): string {
  return value
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;')
}

function inferImageMimeType(url: string): string {
  const clean = url.split(/[?#]/)[0].toLowerCase()
  if (clean.endsWith('.png')) return 'image/png'
  if (clean.endsWith('.webp')) return 'image/webp'
  if (clean.endsWith('.gif')) return 'image/gif'
  return 'image/jpeg'
}

function toSafeRssDate(value: string | null | undefined, fallback: string): string {
  if (!value) return fallback
  const parsed = new Date(value)
  return Number.isNaN(parsed.getTime()) ? fallback : parsed.toUTCString()
}

async function fetchPublishedArticles(): Promise<SeoArticleItem[]> {
  try {
    const res = await fetch(
      `${API_BASE}/seo-analytics/articles?status=PUBLISHED&page=1&limit=20`,
      { next: { revalidate: 600 } },
    )
    if (!res.ok) return []
    const json = (await res.json()) as { data?: SeoArticleItem[] }
    return json.data ?? []
  } catch {
    return []
  }
}

export async function GET() {
  const articles = await fetchPublishedArticles()
  const feedUrl = `${SITE_URL}/blog/rss.xml`
  const blogUrl = `${SITE_URL}/blog`
  const lastBuildDate = new Date().toUTCString()

  const itemsXml = articles
    .map((article) => {
      const link = `${SITE_URL}/blog/${article.slug}`
      const description =
        article.seoMetadata?.metaDescription ||
        `Cẩm nang đặt sân và chọn dụng cụ thể thao tại ${article.targetDistrict} trên DatSanVN.`
      const pubDate = toSafeRssDate(article.publishedAt, lastBuildDate)
      const imageUrl = toAbsoluteUrl(
        article.seoMetadata?.ogImage || article.thumbnailUrl,
      )
      const imageType = inferImageMimeType(imageUrl)

      return [
        '    <item>',
        `      <title>${escapeXml(article.title)}</title>`,
        `      <link>${escapeXml(link)}</link>`,
        `      <guid isPermaLink="true">${escapeXml(link)}</guid>`,
        `      <description>${escapeXml(description)}</description>`,
        article.targetDistrict
          ? `      <category>${escapeXml(article.targetDistrict)}</category>`
          : null,
        `      <pubDate>${pubDate}</pubDate>`,
        `      <enclosure url="${escapeXml(imageUrl)}" type="${imageType}" length="0" />`,
        '    </item>',
      ]
        .filter((line): line is string => line !== null)
        .join('\n')
    })
    .join('\n')

  const xml = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">',
    '  <channel>',
    '    <title>Cẩm nang thể thao DatSanVN</title>',
    `    <link>${escapeXml(blogUrl)}</link>`,
    `    <atom:link href="${escapeXml(feedUrl)}" rel="self" type="application/rss+xml" />`,
    '    <description>Kinh nghiệm đặt sân thể thao theo khu vực, ghép kèo chia tiền VietQR và chọn dụng cụ thi đấu.</description>',
    '    <language>vi-VN</language>',
    `    <lastBuildDate>${lastBuildDate}</lastBuildDate>`,
    itemsXml,
    '  </channel>',
    '</rss>',
  ].join('\n')

  return new Response(xml, {
    status: 200,
    headers: {
      'Content-Type': 'application/rss+xml; charset=utf-8',
      'Cache-Control': 'public, s-maxage=600, stale-while-revalidate=300',
    },
  })
}
