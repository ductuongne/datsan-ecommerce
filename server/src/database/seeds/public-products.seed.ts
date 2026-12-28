import fs from 'node:fs'
import path from 'node:path'
import {
  Prisma,
  ProductBusinessType,
  ProductStatus,
  ShopStatus,
  SportType,
} from '@/generated/prisma/client'
import type { SeedDbClient } from './helpers'

interface PublicProductSeedItem {
  externalId: number
  source: string
  name: string
  originalTitle: string
  slug: string
  description: string
  categorySlug: string
  shopSlug: string
  businessType: 'SALE' | 'RENTAL' | 'BOTH'
  salePriceVnd: string
  onlineStockQty: number
  thumbnailUrl: string
  imageUrls: string[]
  brand: string | null
  rating: number
  reviewCount: number
  specs?: {
    brand?: string
    sku?: string | null
    warranty?: string | null
  }
}

interface PublicProductsFile {
  source: string
  count: number
  items: PublicProductSeedItem[]
}

const EXTRA_CATEGORIES: Array<{ name: string; slug: string }> = [
  { name: 'Tennis', slug: 'tennis' },
  { name: 'Bóng rổ', slug: 'bong-ro' },
  { name: 'Bóng chuyền', slug: 'bong-chuyen' },
  { name: 'Thể thao khác', slug: 'the-thao-khac' },
]

function resolveSportType(categorySlug: string): SportType | null {
  switch (categorySlug) {
    case 'bong-da':
    case 'giay-bong-da':
      return SportType.FOOTBALL
    case 'cau-long':
    case 'cau-va-phu-kien':
      return SportType.BADMINTON
    case 'pickleball':
      return SportType.PICKLEBALL
    case 'tennis':
      return SportType.TENNIS
    case 'bong-ro':
      return SportType.BASKETBALL
    case 'bong-chuyen':
      return SportType.VOLLEYBALL
    default:
      return null
  }
}

function buildSpecsString(item: PublicProductSeedItem): string {
  const parts: string[] = []
  if (item.originalTitle) parts.push(item.originalTitle)
  if (item.specs?.sku) parts.push(`SKU: ${item.specs.sku}`)
  if (item.specs?.warranty) parts.push(item.specs.warranty)
  return parts.join(' | ').slice(0, 150)
}

export async function seedPublicProducts(
  prisma: SeedDbClient,
): Promise<{ created: number; skippedExisting: number; totalInFile: number }> {
  const dataPath = path.join(__dirname, 'data', 'sports-products.json')
  if (!fs.existsSync(dataPath)) {
    return { created: 0, skippedExisting: 0, totalInFile: 0 }
  }

  const parsed = JSON.parse(
    fs.readFileSync(dataPath, 'utf8'),
  ) as PublicProductsFile
  const items = Array.isArray(parsed.items) ? parsed.items : []
  if (items.length === 0) {
    return { created: 0, skippedExisting: 0, totalInFile: 0 }
  }

  const activeShops = await prisma.shop.findMany({
    where: { status: ShopStatus.ACTIVE },
    select: { id: true, slug: true },
  })
  if (activeShops.length === 0) {
    return { created: 0, skippedExisting: 0, totalInFile: items.length }
  }
  const shopBySlug = new Map(activeShops.map((s) => [s.slug, s.id]))
  const fallbackShopId = activeShops[0].id

  await Promise.all(
    EXTRA_CATEGORIES.map((cat) =>
      prisma.category.upsert({
        where: { slug: cat.slug },
        update: {},
        create: {
          name: cat.name,
          slug: cat.slug,
          iconUrl: '/images/hero-sports.png',
          isVisible: true,
        },
      }),
    ),
  )

  const candidateSlugs = items.map((item) => item.slug.slice(0, 270))
  const [allCategories, existingProducts] = await Promise.all([
    prisma.category.findMany({ select: { id: true, slug: true } }),
    prisma.product.findMany({
      where: { slug: { in: candidateSlugs } },
      select: { slug: true },
    }),
  ])

  const categoryBySlug = new Map(allCategories.map((c) => [c.slug, c.id]))
  const fallbackCategoryId =
    categoryBySlug.get('the-thao-khac') ?? allCategories[0]?.id
  if (!fallbackCategoryId) {
    return { created: 0, skippedExisting: 0, totalInFile: items.length }
  }

  const existingSlugs = new Set(existingProducts.map((p) => p.slug))
  const rowsToCreate: Prisma.ProductCreateManyInput[] = []
  let skippedExisting = 0

  for (const item of items) {
    const slug = item.slug.slice(0, 270)
    if (existingSlugs.has(slug)) {
      skippedExisting += 1
      continue
    }
    existingSlugs.add(slug)

    const shopId = shopBySlug.get(item.shopSlug) ?? fallbackShopId
    const categoryId = categoryBySlug.get(item.categorySlug) ?? fallbackCategoryId
    const businessType =
      item.businessType === 'RENTAL'
        ? ProductBusinessType.RENTAL_ONLY
        : item.businessType === 'BOTH'
          ? ProductBusinessType.BOTH
          : ProductBusinessType.SALE_ONLY

    rowsToCreate.push({
      shopId,
      categoryId,
      brandName: (item.brand ?? 'SportPro').slice(0, 100),
      sportType: resolveSportType(item.categorySlug),
      name: item.name.slice(0, 250),
      slug,
      specs: buildSpecsString(item) || null,
      businessType,
      salePrice: BigInt(item.salePriceVnd),
      onlineStockQty: Math.max(0, item.onlineStockQty),
      isSellOnline: businessType !== ProductBusinessType.RENTAL_ONLY,
      description: item.description,
      thumbnailUrl: item.thumbnailUrl.slice(0, 500),
      imageUrls: item.imageUrls,
      averageRating: item.rating,
      reviewCount: Math.max(0, item.reviewCount),
      seoMetadata: {
        metaTitle: item.name.slice(0, 160),
        metaDescription: item.description.slice(0, 320),
        source: item.source,
        externalId: item.externalId,
      },
      status: ProductStatus.ACTIVE,
    })
  }

  if (rowsToCreate.length > 0) {
    await prisma.product.createMany({ data: rowsToCreate, skipDuplicates: true })
  }
  return { created: rowsToCreate.length, skippedExisting, totalInFile: items.length }
}
