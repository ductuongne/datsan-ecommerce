import { cache } from 'react'
import type { Metadata } from 'next'
import Image from 'next/image'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import Markdown, { type Components } from 'react-markdown'
import rehypeRaw from 'rehype-raw'
import rehypeSanitize from 'rehype-sanitize'
import { ArrowLeft, MapPin, Star, User } from 'lucide-react'
import { Badge, getButtonClassName } from '@/components/ui'
import { getServerApiBaseUrl } from '@/lib/api'
import { formatDateVi, formatVnd } from '@/lib/format'
import {
  buildArticleJsonLd,
  buildBreadcrumbJsonLd,
  serializeJsonLd,
  SITE_URL,
  toAbsoluteUrl,
  toVietnameseSlug,
} from '@/lib/seo'
import { SPORT_LABELS } from '@/features/booking-o2o/schemas/booking.schema'
import { BlogViewTracker } from '@/features/seo-analytics/components/blog-view-tracker'
import { ShareButton } from '@/features/engage-promo/components/share-button'
import type { SeoArticleItem, SeoLandingResponse } from '@/types/analytics'

const API_BASE = getServerApiBaseUrl()

function stripMarkupToExcerpt(raw: string): string {
  return raw
    .replace(/<[^>]*>/g, ' ')
    .replace(/[#*_`>[\]()]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 160)
}

const fetchArticle = cache(async (slug: string): Promise<SeoArticleItem | null> => {
  const res = await fetch(
    `${API_BASE}/seo-analytics/articles/slug/${encodeURIComponent(slug)}`,
    { next: { revalidate: 300 } },
  )
  if (res.status === 404) return null
  if (!res.ok) {
    throw new Error(`Failed to fetch blog article (${res.status})`)
  }
  const json = (await res.json()) as { data?: SeoArticleItem }
  return json.data ?? null
})

const fetchRelatedLocalContext = cache(
  async (
    district: string,
    sportType: SeoArticleItem['sportType'],
  ): Promise<SeoLandingResponse | null> => {
    try {
      const qs = new URLSearchParams({ district, limit: '4' })
      if (sportType) qs.set('sportType', sportType)
      const res = await fetch(
        `${API_BASE}/seo-analytics/articles/landing?${qs.toString()}`,
        { next: { revalidate: 300 } },
      )
      if (!res.ok) return null
      const json = (await res.json()) as { data?: SeoLandingResponse }
      return json.data ?? null
    } catch {
      return null
    }
  },
)

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>
}): Promise<Metadata> {
  const { slug } = await params
  const article = await fetchArticle(slug)
  if (!article) {
    return {
      title: 'Không tìm thấy bài viết',
      robots: { index: false, follow: false },
    }
  }
  const title = article.seoMetadata?.metaTitle || article.title
  const description =
    article.seoMetadata?.metaDescription || stripMarkupToExcerpt(article.content)
  const ogImage = toAbsoluteUrl(
    article.seoMetadata?.ogImage || article.thumbnailUrl,
  )
  const canonical = `${SITE_URL}/blog/${article.slug}`

  return {
    title,
    description,
    keywords: article.seoMetadata?.keywords,
    alternates: { canonical },
    openGraph: {
      type: 'article',
      locale: 'vi_VN',
      url: canonical,
      title,
      description,
      publishedTime: article.publishedAt ?? undefined,
      images: [{ url: ogImage, alt: article.title }],
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
      images: [ogImage],
    },
  }
}

const MARKDOWN_COMPONENTS: Components = {
  h1: ({ children }) => (
    <h2 className="mt-4 text-h2 font-bold text-primary">{children}</h2>
  ),
  h2: ({ children }) => (
    <h2 className="mt-4 text-h2 font-bold text-primary">{children}</h2>
  ),
  h3: ({ children }) => (
    <h3 className="mt-3 text-body-bold font-bold text-primary">{children}</h3>
  ),
  p: ({ children }) => (
    <p className="text-body leading-relaxed text-primary">{children}</p>
  ),
  ul: ({ children }) => (
    <ul className="flex list-disc flex-col gap-1.5 pl-5 text-body text-primary">
      {children}
    </ul>
  ),
  ol: ({ children }) => (
    <ol className="flex list-decimal flex-col gap-1.5 pl-5 text-body text-primary">
      {children}
    </ol>
  ),
  li: ({ children }) => <li className="leading-relaxed">{children}</li>,
  blockquote: ({ children }) => (
    <blockquote className="rounded-md bg-surface-subtle p-4 text-body text-secondary">
      {children}
    </blockquote>
  ),
  a: ({ href, children }) => (
    <a
      href={href}
      target={href?.startsWith('http') ? '_blank' : undefined}
      rel={href?.startsWith('http') ? 'noopener noreferrer' : undefined}
      className="font-bold text-booking underline hover:text-booking-hover"
    >
      {children}
    </a>
  ),
  strong: ({ children }) => (
    <strong className="font-bold text-primary">{children}</strong>
  ),
  code: ({ children }) => (
    <code className="rounded bg-surface-muted px-1.5 py-0.5 font-mono text-micro text-primary">
      {children}
    </code>
  ),
  pre: ({ children }) => (
    <pre className="overflow-x-auto rounded-lg bg-surface-subtle p-4 font-mono text-micro text-primary">
      {children}
    </pre>
  ),
  hr: () => <div className="my-2 h-2" aria-hidden="true" />,
  img: ({ src, alt }) => {
    if (typeof src !== 'string') return null
    const trimmed = src.trim()
    if (!trimmed || !/^(https?:\/\/|\/(?!\/))/.test(trimmed)) return null
    return (
      <Image
        src={trimmed}
        alt={alt ?? ''}
        width={800}
        height={450}
        unoptimized={/^https?:\/\//i.test(trimmed)}
        className="my-2 h-auto max-h-[28rem] w-full rounded-lg object-cover"
      />
    )
  },
  table: ({ children }) => (
    <div className="my-2 overflow-x-auto rounded-lg bg-surface">
      <table className="w-full border-collapse text-left text-micro">
        {children}
      </table>
    </div>
  ),
  tr: ({ children }) => (
    <tr className="odd:bg-surface even:bg-surface-subtle hover:bg-background">
      {children}
    </tr>
  ),
  th: ({ children }) => (
    <th className="bg-background px-4 py-3 text-label font-bold text-primary">
      {children}
    </th>
  ),
  td: ({ children }) => (
    <td className="px-4 py-3 text-micro text-primary">{children}</td>
  ),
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

  const authorName = article.author?.fullName || 'Ban biên tập DatSanVN'
  const relatedContext = await fetchRelatedLocalContext(
    article.targetDistrict,
    article.sportType,
  )
  const relatedVenues = (relatedContext?.venues ?? []).slice(0, 3)
  const relatedArticles = (relatedContext?.articles ?? [])
    .filter((a) => a.id !== article.id)
    .slice(0, 3)
  const pillarHref =
    relatedContext?.seo.canonicalPath ||
    (article.sportType
      ? `/san/khu-vuc/${toVietnameseSlug(article.targetDistrict)}/${article.sportType.toLowerCase()}`
      : `/san?district=${encodeURIComponent(article.targetDistrict)}`)
  const hasDistinctPillar = pillarHref.startsWith('/san/khu-vuc/')

  const breadcrumbLd = buildBreadcrumbJsonLd([
    { name: 'Trang chủ', path: '/' },
    { name: 'Cẩm nang thể thao', path: '/blog' },
    { name: article.title, path: `/blog/${article.slug}` },
  ])
  const jsonLd = buildArticleJsonLd({
    title: article.title,
    description:
      article.seoMetadata?.metaDescription || stripMarkupToExcerpt(article.content),
    slug: article.slug,
    thumbnailUrl: article.thumbnailUrl,
    publishedAt: article.publishedAt,
    authorName,
  })
  const thumb = article.thumbnailUrl || '/images/hero-sports.png'

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-4 py-6">
      <BlogViewTracker slug={article.slug} />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(jsonLd) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(breadcrumbLd) }}
      />

      <div className="flex items-center justify-between gap-2">
        <Link
          href="/blog"
          className="inline-flex h-11 items-center gap-1.5 text-label font-bold text-secondary hover:text-primary"
        >
          <ArrowLeft className="h-4 w-4" strokeWidth={1.75} />
          <span>Quay lại Cẩm nang</span>
        </Link>
        <ShareButton
          path={`/blog/${article.slug}`}
          campaign={`share_blog_${article.slug}`}
          content="blog_detail"
        />
      </div>

      <article className="flex flex-col gap-5 rounded-lg bg-surface p-4 sm:p-6">
        <div className="flex flex-wrap items-center gap-2 text-micro text-secondary">
          <Badge variant="neutral">{article.targetDistrict}</Badge>
          {article.sportType ? (
            <Badge variant="success">{SPORT_LABELS[article.sportType]}</Badge>
          ) : null}
          <span className="inline-flex items-center gap-1 font-bold text-primary">
            <User className="h-4 w-4 text-booking" strokeWidth={1.75} />
            <span>{authorName}</span>
          </span>
          {article.publishedAt ? (
            <span className="font-mono tabular-nums">
              | Cập nhật: {formatDateVi(article.publishedAt)}
            </span>
          ) : null}
          <span className="font-mono tabular-nums">| {article.viewCount} lượt xem</span>
        </div>

        <h1 className="text-h2 font-bold text-primary sm:text-h1">{article.title}</h1>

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

        <div className="flex flex-col gap-3">
          <Markdown
            rehypePlugins={[rehypeRaw, rehypeSanitize]}
            components={MARKDOWN_COMPONENTS}
          >
            {article.content}
          </Markdown>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-booking-soft p-4">
          <p className="text-body-bold font-bold text-booking">
            Tìm sân trống &amp; dụng cụ tại {article.targetDistrict}
          </p>
          <div className="flex flex-wrap gap-2">
            {hasDistinctPillar ? (
              <Link href={pillarHref} className={getButtonClassName({ variant: 'booking' })}>
                Xem trang sân {article.targetDistrict}
              </Link>
            ) : null}
            <Link
              href={`/san?district=${encodeURIComponent(article.targetDistrict)}`}
              className={getButtonClassName({
                variant: hasDistinctPillar ? 'secondary' : 'booking',
              })}
            >
              Mở bản đồ GPS
            </Link>
            <Link href="/shop" className={getButtonClassName({ variant: 'shop' })}>
              Mua dụng cụ
            </Link>
          </div>
        </div>
      </article>

      {relatedVenues.length > 0 ? (
        <section className="flex flex-col gap-4 rounded-lg bg-surface p-4 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-h2 font-bold text-primary">
              Cụm sân nổi bật tại {article.targetDistrict}
            </h2>
            <Link
              href={pillarHref}
              className="inline-flex h-11 items-center text-label font-bold text-booking hover:underline"
            >
              Xem tất cả sân khu vực này
            </Link>
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            {relatedVenues.map((v) => (
              <Link
                key={v.id}
                href={`/san/${v.slug}`}
                className="flex flex-col justify-between gap-2 rounded-lg bg-surface-subtle p-4 hover:bg-surface-muted"
              >
                <div>
                  <p className="line-clamp-2 text-body-bold font-bold text-primary">{v.name}</p>
                  <p className="mt-1 flex items-start gap-1 text-micro text-secondary">
                    <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-booking" strokeWidth={1.75} />
                    <span className="line-clamp-2">{v.fullAddress}</span>
                  </p>
                </div>
                <div className="flex items-center justify-between gap-2 pt-1 font-mono text-micro font-bold tabular-nums">
                  <span className="inline-flex items-center gap-1 text-primary">
                    <Star className="h-3.5 w-3.5 text-shop" strokeWidth={1.75} />
                    {Number(v.averageRating || 0).toFixed(1)}
                  </span>
                  <span className="text-booking">
                    {v.minPricePerHour ? `Từ ${formatVnd(v.minPricePerHour)}/h` : 'Xem lịch'}
                  </span>
                </div>
              </Link>
            ))}
          </div>
        </section>
      ) : null}

      {relatedArticles.length > 0 ? (
        <section className="flex flex-col gap-4 rounded-lg bg-surface p-4 sm:p-6">
          <h2 className="text-h2 font-bold text-primary">
            Bài viết cẩm nang liên quan tại {article.targetDistrict}
          </h2>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            {relatedArticles.map((rel) => (
              <Link
                key={rel.id}
                href={`/blog/${rel.slug}`}
                className="flex flex-col justify-between gap-2 rounded-lg bg-surface-subtle p-4 hover:bg-surface-muted"
              >
                <p className="line-clamp-2 text-body-bold font-bold text-primary">{rel.title}</p>
                <p className="font-mono text-micro tabular-nums text-secondary">
                  {rel.publishedAt ? `${formatDateVi(rel.publishedAt)} | ` : ''}
                  {rel.viewCount} lượt xem
                </p>
              </Link>
            ))}
          </div>
        </section>
      ) : null}
    </main>
  )
}
