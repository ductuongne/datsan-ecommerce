import { cache } from 'react'
import type { Metadata } from 'next'
import Image from 'next/image'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import Markdown from 'react-markdown'
import { ArrowLeft } from 'lucide-react'
import { Badge, getButtonClassName } from '@/components/ui'
import { getServerApiBaseUrl } from '@/lib/api'
import { formatDateVi } from '@/lib/format'
import { buildArticleJsonLd, serializeJsonLd, SITE_URL } from '@/lib/seo'
import type { SeoArticleItem } from '@/types/analytics'

const API_BASE = getServerApiBaseUrl()

const fetchArticle = cache(async (slug: string): Promise<SeoArticleItem | null> => {
  try {
    const res = await fetch(
      `${API_BASE}/seo-analytics/articles/slug/${encodeURIComponent(slug)}`,
      { next: { revalidate: 300 } },
    )
    if (!res.ok) return null
    const json = (await res.json()) as { data?: SeoArticleItem }
    return json.data ?? null
  } catch {
    return null
  }
})

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>
}): Promise<Metadata> {
  const { slug } = await params
  const article = await fetchArticle(slug)
  if (!article) {
    return { title: 'Bài viết | DatSanVN' }
  }
  return {
    title: article.seoMetadata?.metaTitle || `${article.title} | DatSanVN`,
    description: article.seoMetadata?.metaDescription || article.content.slice(0, 150),
    alternates: {
      canonical: `${SITE_URL}/blog/${article.slug}`,
    },
  }
}

export default async function BlogDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>
}) {
  const { slug } = await params
  const article = await fetchArticle(slug)
  if (!article) {
    notFound()
  }

  const jsonLd = buildArticleJsonLd({
    title: article.title,
    slug: article.slug,
    thumbnailUrl: article.thumbnailUrl,
    publishedAt: article.publishedAt,
  })
  const thumb = article.thumbnailUrl || '/images/hero-sports.png'

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-4 py-6">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(jsonLd) }}
      />

      <div>
        <Link
          href="/blog"
          className="inline-flex items-center gap-1.5 text-label font-bold text-secondary hover:text-primary"
        >
          <ArrowLeft className="h-4 w-4" strokeWidth={1.75} />
          <span>Quay lại Cẩm nang</span>
        </Link>
      </div>

      <article className="flex flex-col gap-5 rounded-lg bg-surface p-4 sm:p-6">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="neutral">{article.targetDistrict}</Badge>
          {article.publishedAt ? (
            <span className="font-mono text-micro tabular-nums text-secondary">
              {formatDateVi(article.publishedAt)}
            </span>
          ) : null}
        </div>

        <h1 className="text-h2 font-bold text-primary md:text-h1">{article.title}</h1>

        <div className="relative aspect-[16/9] w-full overflow-hidden rounded-lg bg-surface-muted">
          <Image
            src={thumb}
            alt={article.title}
            fill
            unoptimized={thumb.startsWith('http')}
            sizes="(max-width: 768px) 100vw, 768px"
            className="object-cover"
          />
        </div>

        <div className="flex flex-col gap-3 break-words text-body leading-relaxed text-primary [&_img]:max-w-full [&_pre]:overflow-x-auto [&_table]:block [&_table]:overflow-x-auto">
          <Markdown>{article.content}</Markdown>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-booking-soft p-4">
          <p className="text-body-bold font-bold text-booking">
            Tìm sân trống & dụng cụ tại {article.targetDistrict}
          </p>
          <div className="flex flex-wrap gap-2">
            <Link
              href={`/san?search=${encodeURIComponent(article.targetDistrict)}`}
              className={getButtonClassName({ variant: 'booking' })}
            >
              Đặt sân ngay
            </Link>
            <Link href="/shop" className={getButtonClassName({ variant: 'shop' })}>
              Mua dụng cụ
            </Link>
          </div>
        </div>
      </article>
    </main>
  )
}
