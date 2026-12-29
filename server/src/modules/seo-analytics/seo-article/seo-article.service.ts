import { createHash } from 'node:crypto'
import type { Request } from 'express'
import sanitizeHtml from 'sanitize-html'
import { ArticleStatus, Prisma, SportType, UserRole } from '@/generated/prisma/client'
import {
  normalizeLocationName,
  resolveVietnamProvince,
  VIETNAM_PROVINCES,
} from '@/common/constants/districts'
import {
  BadRequestError,
  ConflictError,
  NotFoundError,
} from '@/common/errors'
import { extractClientIp, toSlug } from '@/common/helpers'
import { existsKey, incrWithTtl, setNxWithTtl } from '@/database/redis'
import * as seoArticleRepo from './seo-article.repo'
import type {
  CreateArticleBodyInput,
  ListArticlesQueryInput,
  SeoLandingQueryInput,
  SeoMetadataInput,
  UpdateArticleBodyInput,
} from './seo-article.schema'

const SANITIZE_OPTIONS: sanitizeHtml.IOptions = {
  allowedTags: [
    'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
    'p', 'br', 'hr', 'blockquote', 'pre', 'code',
    'ul', 'ol', 'li',
    'strong', 'b', 'em', 'i', 'u', 's', 'span', 'div',
    'a', 'img', 'figure', 'figcaption',
    'table', 'thead', 'tbody', 'tr', 'th', 'td',
  ],
  allowedAttributes: {
    a: ['href', 'name', 'target', 'rel'],
    img: ['src', 'alt', 'title', 'width', 'height', 'loading'],
    '*': ['class'],
  },
  allowedSchemes: ['http', 'https', 'mailto'],
  allowedSchemesByTag: {
    img: ['http', 'https'],
  },
  transformTags: {
    a: sanitizeHtml.simpleTransform('a', { rel: 'noopener noreferrer' }, true),
  },
}

export function sanitizeArticleHtml(rawHtml: string): string {
  return sanitizeHtml(rawHtml, SANITIZE_OPTIONS).trim()
}

const DANGEROUS_TAG_BLOCK =
  /<\s*(script|style|iframe|object|embed|svg|math|form|input|textarea|button|meta|link|base)\b[\s\S]*?<\s*\/\s*\1\s*>/gi
const DANGEROUS_TAG_OPEN =
  /<\s*\/?\s*(script|style|iframe|object|embed|svg|math|form|input|textarea|button|meta|link|base)\b[^>]*\/?>/gi
const DANGEROUS_TAG_UNCLOSED =
  /<\s*(script|style|iframe|object|embed|svg|math)\b[\s\S]*$/gi
const EVENT_HANDLER_IN_TAG =
  /(<[^>]*?)[\s/]+on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi
const DANGEROUS_URI_SCHEME =
  /(javascript|vbscript|data\s*:\s*text\/html)\s*:/gi
const DANGEROUS_MARKDOWN_URI =
  /(\[[^\]]*\]\(\s*)(?:javascript|vbscript|data\s*:\s*text\/html)\s*:[^)]*(\))/gi

function decodeNumericEntities(input: string): string {
  return input
    .replace(/&#x([0-9a-f]+);?/gi, (match, hex: string) => {
      const cp = parseInt(hex, 16)
      return cp >= 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : match
    })
    .replace(/&#(\d+);?/g, (match, dec: string) => {
      const cp = parseInt(dec, 10)
      return cp >= 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : match
    })
}

function stripWhitespaceAndControls(input: string): string {
  let out = ''
  for (let i = 0; i < input.length; i += 1) {
    const code = input.charCodeAt(i)
    if (code > 0x20 && code !== 0x7f) {
      out += input[i]
    }
  }
  return out
}

function restoreMarkdownBlockquotes(sanitized: string): string {
  return sanitized.replace(/^([ \t]*(?:&gt;[ \t]*)+)/gm, (match) =>
    match.replaceAll('&gt;', '>'),
  )
}

function restoreMarkdownCodeAmpersands(sanitized: string): string {
  return sanitized
    .replace(/```[\s\S]*?```/g, (block) => block.replaceAll('&amp;', '&'))
    .replace(/`[^`\n]+`/g, (inline) => inline.replaceAll('&amp;', '&'))
}

export function sanitizeArticleMarkdown(rawContent: string): string {
  let cleaned = rawContent
  let prev = ''
  let iterations = 0

  while (cleaned !== prev && iterations < 10) {
    prev = cleaned
    cleaned = cleaned
      .replace(DANGEROUS_TAG_BLOCK, '')
      .replace(DANGEROUS_TAG_OPEN, '')
      .replace(DANGEROUS_TAG_UNCLOSED, '')
      .replace(EVENT_HANDLER_IN_TAG, '$1')
      .replace(DANGEROUS_MARKDOWN_URI, '$1#$2')
      .replace(
        /(\b(?:href|src|action|formaction)\s*=\s*)(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi,
        (_m, attr: string, dq?: string, sq?: string, uq?: string) => {
          const rawVal = dq ?? sq ?? uq ?? ''
          const decoded = stripWhitespaceAndControls(decodeNumericEntities(rawVal))
          if (DANGEROUS_URI_SCHEME.test(decoded)) {
            DANGEROUS_URI_SCHEME.lastIndex = 0
            return `${attr}"#"`
          }
          DANGEROUS_URI_SCHEME.lastIndex = 0
          return _m
        },
      )
      .replace(DANGEROUS_URI_SCHEME, '')
    iterations += 1
  }

  return restoreMarkdownCodeAmpersands(
    restoreMarkdownBlockquotes(sanitizeArticleHtml(cleaned)),
  )
}

function stripHtmlToPlainText(html: string): string {
  return sanitizeHtml(html, { allowedTags: [], allowedAttributes: {} })
    .replace(/\s+/g, ' ')
    .trim()
}

function buildSeoMetadata(params: {
  title: string
  sanitizedContent: string
  thumbnailUrl: string
  incoming?: SeoMetadataInput
  existing?: Prisma.JsonValue
}): Prisma.InputJsonObject {
  const existingObj =
    params.existing && typeof params.existing === 'object' && !Array.isArray(params.existing)
      ? (params.existing as Record<string, unknown>)
      : {}

  const plainText = stripHtmlToPlainText(params.sanitizedContent)
  const fallbackDescription = plainText.slice(0, 160)

  const merged: Record<string, unknown> = {
    ...existingObj,
    ...(params.incoming ?? {}),
  }

  return {
    metaTitle:
      typeof merged.metaTitle === 'string' && merged.metaTitle.length > 0
        ? merged.metaTitle
        : params.title.slice(0, 160),
    metaDescription:
      typeof merged.metaDescription === 'string' && merged.metaDescription.length > 0
        ? merged.metaDescription
        : fallbackDescription,
    ogTitle:
      typeof merged.ogTitle === 'string' && merged.ogTitle.length > 0
        ? merged.ogTitle
        : params.title.slice(0, 160),
    ogDescription:
      typeof merged.ogDescription === 'string' && merged.ogDescription.length > 0
        ? merged.ogDescription
        : fallbackDescription,
    ogImage:
      typeof merged.ogImage === 'string' && merged.ogImage.length > 0
        ? merged.ogImage
        : params.thumbnailUrl,
    ...(Array.isArray(merged.keywords) ? { keywords: merged.keywords } : {}),
    ...(typeof merged.canonicalUrl === 'string' && merged.canonicalUrl.length > 0
      ? { canonicalUrl: merged.canonicalUrl }
      : {}),
  } as Prisma.InputJsonObject
}

export async function listArticles(
  query: ListArticlesQueryInput,
  requesterRole?: UserRole,
) {
  const skip = (query.page - 1) * query.limit
  const isAdmin = requesterRole === UserRole.ADMIN
  const effectiveStatus = isAdmin
    ? query.status ?? (query.includeAll ? undefined : ArticleStatus.PUBLISHED)
    : ArticleStatus.PUBLISHED

  const normalizedDistrict = query.targetDistrict
    ? normalizeLocationName(query.targetDistrict)
    : undefined

  const { totalItems, items } = await seoArticleRepo.findArticles(
    {
      targetDistrict: normalizedDistrict,
      sportType: query.sportType,
      status: effectiveStatus,
      search: query.search,
    },
    skip,
    query.limit,
  )

  return {
    items,
    pagination: {
      page: query.page,
      limit: query.limit,
      totalItems,
    },
  }
}

export async function getSitemapArticles() {
  return seoArticleRepo.findPublishedSitemapEntries()
}

export async function getArticleById(id: number, requesterRole?: UserRole) {
  const article = await seoArticleRepo.findArticleById(id)
  if (!article) {
    throw new NotFoundError('Bài viết không tồn tại')
  }

  if (article.status !== ArticleStatus.PUBLISHED && requesterRole !== UserRole.ADMIN) {
    throw new NotFoundError('Bài viết không tồn tại')
  }

  return article
}

const ARTICLE_VIEW_SESSION_REGEX = /^[A-Za-z0-9_-]{16,120}$/
const ARTICLE_VIEW_DEDUP_TTL_SECONDS = 3600
const MAX_ARTICLE_VIEWS_PER_IP_PER_HOUR = 10

function hashViewKey(raw: string): string {
  return createHash('sha256').update(raw).digest('hex').slice(0, 32)
}

export async function getArticleBySlug(slug: string, requesterRole?: UserRole) {
  const article = await seoArticleRepo.findArticleBySlug(slug)
  if (!article) {
    throw new NotFoundError('Bài viết không tồn tại')
  }

  if (article.status !== ArticleStatus.PUBLISHED && requesterRole !== UserRole.ADMIN) {
    throw new NotFoundError('Bài viết không tồn tại')
  }

  return article
}

export async function recordArticleViewBySlug(
  slug: string,
  req: Request,
  requesterRole?: UserRole,
): Promise<{ counted: boolean }> {
  if (requesterRole === UserRole.ADMIN) {
    return { counted: false }
  }
  const article = await seoArticleRepo.findArticleBySlug(slug)
  if (!article || article.status !== ArticleStatus.PUBLISHED) {
    return { counted: false }
  }

  const clientIp = extractClientIp(req.headers['x-forwarded-for'], req.ip)
  const ipHash = hashViewKey(clientIp)
  const rawSession = req.headers['x-session-id']
  const validSessionId =
    typeof rawSession === 'string' &&
    ARTICLE_VIEW_SESSION_REGEX.test(rawSession.trim())
      ? rawSession.trim()
      : null

  const viewerHash = validSessionId
    ? hashViewKey(`sid:${validSessionId}`)
    : hashViewKey(`ip:${clientIp}`)
  const dedupKey = `seo:article:view:${article.id}:${viewerHash}`
  const ipQuotaKey = `seo:article:view:ip:${article.id}:${ipHash}`

  try {
    if (await existsKey(dedupKey)) {
      return { counted: false }
    }
    const ipCount = await incrWithTtl(ipQuotaKey, ARTICLE_VIEW_DEDUP_TTL_SECONDS)
    if (ipCount > MAX_ARTICLE_VIEWS_PER_IP_PER_HOUR) {
      return { counted: false }
    }
    const acquired = await setNxWithTtl(
      dedupKey,
      '1',
      ARTICLE_VIEW_DEDUP_TTL_SECONDS,
    )
    if (!acquired) {
      return { counted: false }
    }
  } catch {
    return { counted: false }
  }

  await seoArticleRepo.incrementViewCount(article.id)
  return { counted: true }
}

export async function createArticle(authorId: number, input: CreateArticleBodyInput) {
  const slug = input.slug ? input.slug : toSlug(input.title)
  if (!slug) {
    throw new BadRequestError('Không thể tạo slug hợp lệ từ tiêu đề bài viết')
  }

  const existingSlug = await seoArticleRepo.findArticleSlugOwner(slug)
  if (existingSlug) {
    throw new ConflictError(`Slug "${slug}" đã tồn tại`)
  }

  const sanitizedContent = sanitizeArticleMarkdown(input.content)
  if (stripHtmlToPlainText(sanitizedContent).length === 0) {
    throw new BadRequestError('Nội dung bài viết không hợp lệ sau khi lọc mã độc HTML')
  }

  const targetDistrict = normalizeLocationName(input.targetDistrict)
  const status = input.status ?? ArticleStatus.DRAFT
  const publishedAt = status === ArticleStatus.PUBLISHED ? new Date() : null

  const seoMetadata = buildSeoMetadata({
    title: input.title,
    sanitizedContent,
    thumbnailUrl: input.thumbnailUrl,
    incoming: input.seoMetadata,
  })

  return seoArticleRepo.createArticle({
    authorId,
    targetDistrict,
    sportType: input.sportType ?? null,
    title: input.title,
    slug,
    content: sanitizedContent,
    thumbnailUrl: input.thumbnailUrl,
    seoMetadata,
    status,
    publishedAt,
  })
}

export async function updateArticle(id: number, input: UpdateArticleBodyInput) {
  const existing = await seoArticleRepo.findArticleById(id)
  if (!existing) {
    throw new NotFoundError('Bài viết không tồn tại')
  }

  const nextSlug = input.slug?.trim()
  if (input.slug !== undefined && !nextSlug) {
    throw new BadRequestError('Slug bài viết không hợp lệ')
  }

  if (nextSlug && nextSlug !== existing.slug) {
    const duplicated = await seoArticleRepo.findArticleSlugOwner(nextSlug)
    if (duplicated && duplicated.id !== id) {
      throw new ConflictError(`Slug "${nextSlug}" đã tồn tại`)
    }
  }

  let sanitizedContent: string | undefined
  if (input.content !== undefined) {
    sanitizedContent = sanitizeArticleMarkdown(input.content)
    if (stripHtmlToPlainText(sanitizedContent).length === 0) {
      throw new BadRequestError('Nội dung bài viết không hợp lệ sau khi lọc mã độc HTML')
    }
  }

  const nextTitle = input.title ?? existing.title
  const nextThumbnailUrl = input.thumbnailUrl ?? existing.thumbnailUrl
  const nextContent = sanitizedContent ?? existing.content

  const shouldRebuildSeo =
    input.seoMetadata !== undefined ||
    input.title !== undefined ||
    input.thumbnailUrl !== undefined ||
    sanitizedContent !== undefined

  const seoMetadata = shouldRebuildSeo
    ? buildSeoMetadata({
        title: nextTitle,
        sanitizedContent: nextContent,
        thumbnailUrl: nextThumbnailUrl,
        incoming: input.seoMetadata,
        existing: existing.seoMetadata,
      })
    : undefined

  let publishedAtUpdate: Date | undefined
  if (input.status === ArticleStatus.PUBLISHED && existing.publishedAt === null) {
    publishedAtUpdate = new Date()
  }

  return seoArticleRepo.updateArticle(id, {
    ...(input.targetDistrict !== undefined
      ? { targetDistrict: normalizeLocationName(input.targetDistrict) }
      : {}),
    ...(input.sportType !== undefined ? { sportType: input.sportType } : {}),
    ...(input.title !== undefined ? { title: input.title } : {}),
    ...(nextSlug !== undefined ? { slug: nextSlug } : {}),
    ...(sanitizedContent !== undefined ? { content: sanitizedContent } : {}),
    ...(input.thumbnailUrl !== undefined ? { thumbnailUrl: input.thumbnailUrl } : {}),
    ...(seoMetadata !== undefined ? { seoMetadata } : {}),
    ...(input.status !== undefined ? { status: input.status } : {}),
    ...(publishedAtUpdate !== undefined ? { publishedAt: publishedAtUpdate } : {}),
  })
}

export async function updateArticleStatus(id: number, status: ArticleStatus) {
  const existing = await seoArticleRepo.findArticleById(id)
  if (!existing) {
    throw new NotFoundError('Bài viết không tồn tại')
  }

  const publishedAt =
    status === ArticleStatus.PUBLISHED && existing.publishedAt === null
      ? new Date()
      : existing.publishedAt

  return seoArticleRepo.updateArticle(id, {
    status,
    publishedAt,
  })
}

export async function deleteArticle(id: number) {
  const existing = await seoArticleRepo.findArticleById(id)
  if (!existing) {
    throw new NotFoundError('Bài viết không tồn tại')
  }

  await seoArticleRepo.deleteArticle(id)
  return { message: 'Xóa bài viết SEO thành công' }
}

const SPORT_LABELS_VI: Record<SportType, string> = {
  FOOTBALL: 'Bóng đá',
  BADMINTON: 'Cầu lông',
  PICKLEBALL: 'Pickleball',
  TENNIS: 'Tennis',
  BASKETBALL: 'Bóng rổ',
  VOLLEYBALL: 'Bóng chuyền',
}

export async function getFullSitemap() {
  const { articles, venues, shops, products } =
    await seoArticleRepo.findFullSitemapSources()

  const articlePairSet = new Set(
    articles
      .filter((a) => a.sportType !== null)
      .map((a) => `${a.targetDistrict.toLowerCase()}|${a.sportType}`),
  )
  const articleDistrictSet = new Set(
    articles
      .filter((a) => a.sportType === null)
      .map((a) => a.targetDistrict.toLowerCase()),
  )

  const landingMap = new Map<
    string,
    {
      province: string
      district: string
      sportType: SportType
      canonicalPath: string
      venueCount: number
      hasArticle: boolean
    }
  >()

  for (const venue of venues) {
    const uniqueSports = new Set(venue.courts.map((c) => c.sportType))
    for (const sportType of uniqueSports) {
      const districtSportKey = `${venue.district.toLowerCase()}|${sportType}`
      const key = `${venue.province.toLowerCase()}|${districtSportKey}`
      const existing = landingMap.get(key)
      if (existing) {
        existing.venueCount += 1
      } else {
        landingMap.set(key, {
          province: venue.province,
          district: venue.district,
          sportType,
          canonicalPath: `/san/khu-vuc/${toSlug(venue.district)}/${sportType.toLowerCase()}`,
          venueCount: 1,
          hasArticle:
            articlePairSet.has(districtSportKey) ||
            articleDistrictSet.has(venue.district.toLowerCase()),
        })
      }
    }
  }

  const landingPages = Array.from(landingMap.values()).sort(
    (a, b) => b.venueCount - a.venueCount,
  )

  return {
    articles,
    venues: venues.map((v) => ({
      slug: v.slug,
      province: v.province,
      district: v.district,
      updatedAt: v.createdAt,
    })),
    shops: shops.map((s) => ({ slug: s.slug, updatedAt: s.createdAt })),
    products: products.map((p) => ({ slug: p.slug, updatedAt: p.createdAt })),
    landingPages,
  }
}

export async function getDistrictSportLanding(
  query: SeoLandingQueryInput,
  now: Date = new Date(),
) {
  const province = query.province
    ? (resolveVietnamProvince(query.province) ?? normalizeLocationName(query.province))
    : undefined
  const district = query.district ? normalizeLocationName(query.district) : undefined

  const { totalVenues, venues, articles, offPeakVouchers } =
    await seoArticleRepo.findLandingPageSources({
      province,
      district,
      sportType: query.sportType,
      now,
      limit: query.limit,
    })

  const enrichedVenues = venues.map((venue) => {
    const minPrice = venue.courts[0]?.basePricePerHour ?? null
    return {
      id: venue.id,
      name: venue.name,
      slug: venue.slug,
      province: venue.province,
      district: venue.district,
      fullAddress: venue.fullAddress,
      latitude: Number(venue.latitude),
      longitude: Number(venue.longitude),
      imageUrls: venue.imageUrls,
      averageRating: Number(venue.averageRating),
      reviewCount: venue.reviewCount,
      courtCount: venue.courts.length,
      minPricePerHour: minPrice !== null ? minPrice.toString() : null,
      sportTypes: Array.from(new Set(venue.courts.map((c) => c.sportType))),
    }
  })

  const lowestPricePerHour = venues.reduce<bigint | null>((acc, venue) => {
    const minPrice = venue.courts[0]?.basePricePerHour ?? null
    if (minPrice === null) return acc
    return acc === null || minPrice < acc ? minPrice : acc
  }, null)

  const sportLabel = query.sportType ? SPORT_LABELS_VI[query.sportType] : 'Thể thao'
  const areaLabel = district ?? province ?? 'Việt Nam'
  const metaTitle = `Đặt sân ${sportLabel} ${areaLabel} giá tốt, giữ chỗ VietQR | DatSanVN`
  const metaDescription =
    lowestPricePerHour !== null
      ? `Khám phá ${totalVenues} cụm sân ${sportLabel.toLowerCase()} tại ${areaLabel} chỉ từ ${lowestPricePerHour.toString()}đ/giờ. Đặt lịch online, ghép đội chia tiền QR và thuê dụng cụ ngay tại sân.`
      : `Tổng hợp ${totalVenues} cụm sân ${sportLabel.toLowerCase()} uy tín tại ${areaLabel} trên DatSanVN.`

  const matchedProvinceSlug =
    !district && province
      ? VIETNAM_PROVINCES.find((p) => p.name === province)?.slug
      : undefined
  const areaSlug = matchedProvinceSlug ?? toSlug(areaLabel)
  const canonicalPath =
    query.sportType && (district || province)
      ? `/san/khu-vuc/${areaSlug}/${query.sportType.toLowerCase()}`
      : district
        ? `/san?district=${encodeURIComponent(district)}`
        : province
          ? `/san?province=${encodeURIComponent(province)}`
          : '/san'

  return {
    filters: {
      province: province ?? null,
      district: district ?? null,
      sportType: query.sportType ?? null,
    },
    seo: {
      metaTitle,
      metaDescription,
      canonicalPath,
      breadcrumbs: [
        { name: 'Trang chủ', path: '/' },
        {
          name: `Sân ${sportLabel}`,
          path: query.sportType ? `/san?sportType=${query.sportType}` : '/san',
        },
        ...(district
          ? [
              {
                name: district,
                path: `/san?district=${encodeURIComponent(district)}`,
              },
            ]
          : []),
      ],
    },
    summary: {
      totalVenues,
      lowestPricePerHour:
        lowestPricePerHour !== null ? lowestPricePerHour.toString() : null,
    },
    venues: enrichedVenues,
    articles,
    offPeakVouchers,
  }
}
