import fs from 'node:fs'
import path from 'node:path'
import {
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

  for (const cat of EXTRA_CATEGORIES) {
    await prisma.category.upsert({
      where: { slug: cat.slug },
      update: {},
      create: {
        name: cat.name,
        slug: cat.slug,
        iconUrl: '/images/hero-sports.png',
        isVisible: true,
      },
    })
  }

  const allCategories = await prisma.category.findMany({
    select: { id: true, slug: true },
  })
  const categoryBySlug = new Map(allCategories.map((c) => [c.slug, c.id]))
  const fallbackCategoryId =
    categoryBySlug.get('the-thao-khac') ?? allCategories[0]?.id
  if (!fallbackCategoryId) {
    return { created: 0, skippedExisting: 0, totalInFile: items.length }
  }

  let created = 0
  let skippedExisting = 0

  for (const item of items) {
    const existing = await prisma.product.findUnique({
      where: { slug: item.slug },
      select: { id: true },
    })
    if (existing) {
      skippedExisting += 1
      continue
    }

    const shopId = shopBySlug.get(item.shopSlug) ?? fallbackShopId
    const categoryId = categoryBySlug.get(item.categorySlug) ?? fallbackCategoryId
    const businessType =
      item.businessType === 'RENTAL'
        ? ProductBusinessType.RENTAL_ONLY
        : item.businessType === 'BOTH'
          ? ProductBusinessType.BOTH
          : ProductBusinessType.SALE_ONLY

    await prisma.product.create({
      data: {
        shopId,
        categoryId,
        brandName: (item.brand ?? 'SportPro').slice(0, 100),
        sportType: resolveSportType(item.categorySlug),
        name: item.name.slice(0, 250),
        slug: item.slug.slice(0, 270),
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
          title: item.name,
          source: item.source,
          externalId: item.externalId,
        },
        status: ProductStatus.ACTIVE,
      },
    })
    created += 1
  }

  return { created, skippedExisting, totalInFile: items.length }
}
