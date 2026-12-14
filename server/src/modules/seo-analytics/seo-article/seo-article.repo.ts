import { ArticleStatus, Prisma, SportType } from '@/generated/prisma/client'
import { prisma } from '@/database/prisma'

const authorSelect = {
  id: true,
  fullName: true,
  avatarUrl: true,
} as const

const articleListSelect = {
  id: true,
  authorId: true,
  targetDistrict: true,
  sportType: true,
  title: true,
  slug: true,
  thumbnailUrl: true,
  seoMetadata: true,
  viewCount: true,
  status: true,
  publishedAt: true,
  author: { select: authorSelect },
} as const satisfies Prisma.SeoArticleSelect

const articleDetailInclude = {
  author: { select: authorSelect },
} as const satisfies Prisma.SeoArticleInclude

export interface FindArticlesFilter {
  targetDistrict?: string
  sportType?: SportType
  status?: ArticleStatus
  search?: string
}

export async function findArticles(
  filter: FindArticlesFilter,
  skip: number,
  take: number,
) {
  const where: Prisma.SeoArticleWhereInput = {
    ...(filter.targetDistrict
      ? { targetDistrict: { equals: filter.targetDistrict, mode: 'insensitive' } }
      : {}),
    ...(filter.sportType !== undefined ? { sportType: filter.sportType } : {}),
    ...(filter.status !== undefined ? { status: filter.status } : {}),
    ...(filter.search
      ? {
          OR: [
            { title: { contains: filter.search, mode: 'insensitive' } },
            { targetDistrict: { contains: filter.search, mode: 'insensitive' } },
          ],
        }
      : {}),
  }

  const [totalItems, items] = await Promise.all([
    prisma.seoArticle.count({ where }),
    prisma.seoArticle.findMany({
      where,
      skip,
      take,
      select: articleListSelect,
      orderBy: [{ publishedAt: 'desc' }, { id: 'desc' }],
    }),
  ])

  return { totalItems, items }
}

export async function findPublishedSitemapEntries() {
  return prisma.seoArticle.findMany({
    where: { status: ArticleStatus.PUBLISHED },
    select: {
      slug: true,
      targetDistrict: true,
      sportType: true,
      publishedAt: true,
    },
    orderBy: [{ publishedAt: 'desc' }, { id: 'desc' }],
  })
}

export async function findArticleById(id: number) {
  return prisma.seoArticle.findUnique({
    where: { id },
    include: articleDetailInclude,
  })
}

export async function findArticleBySlug(slug: string) {
  return prisma.seoArticle.findUnique({
    where: { slug },
    include: articleDetailInclude,
  })
}

export async function findArticleSlugOwner(slug: string) {
  return prisma.seoArticle.findUnique({
    where: { slug },
    select: { id: true, slug: true },
  })
}

export async function incrementViewCount(id: number) {
  return prisma.seoArticle.update({
    where: { id },
    data: { viewCount: { increment: 1 } },
    select: { id: true, viewCount: true },
  })
}

export async function createArticle(data: {
  authorId: number
  targetDistrict: string
  sportType: SportType | null
  title: string
  slug: string
  content: string
  thumbnailUrl: string
  seoMetadata: Prisma.InputJsonValue
  status: ArticleStatus
  publishedAt: Date | null
}) {
  return prisma.seoArticle.create({
    data,
    include: articleDetailInclude,
  })
}

export async function updateArticle(
  id: number,
  data: Prisma.SeoArticleUpdateInput,
) {
  return prisma.seoArticle.update({
    where: { id },
    data,
    include: articleDetailInclude,
  })
}

export async function deleteArticle(id: number) {
  return prisma.seoArticle.delete({
    where: { id },
  })
}
