import { randomBytes } from 'node:crypto'
import {
  Prisma,
  ProductBusinessType,
  ProductStatus,
  ShopStatus,
  UserRole,
} from '@/generated/prisma/client'
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from '@/common/errors'
import { toSlug } from '@/common/helpers'
import * as productRepo from './product.repo'
import type {
  CreateProductBodyInput,
  ListProductsQueryInput,
  UpdateProductBodyInput,
} from './product.schema'

export interface ProductActor {
  userId: number
  role: UserRole
}

function assertBusinessTypeRules(params: {
  businessType: ProductBusinessType
  isSellOnline: boolean
  onlineStockQty: number
  salePrice: bigint
}): void {
  if (params.businessType === ProductBusinessType.RENTAL_ONLY) {
    if (params.isSellOnline) {
      throw new BadRequestError('Sản phẩm chỉ cho thuê (RENTAL_ONLY) không được bán online')
    }
    if (params.onlineStockQty > 0) {
      throw new BadRequestError(
        'Sản phẩm chỉ cho thuê (RENTAL_ONLY) không được có tồn kho bán online',
      )
    }
    return
  }

  if (params.isSellOnline && params.salePrice <= 0n) {
    throw new BadRequestError('Sản phẩm bán online phải có giá bán (salePrice) lớn hơn 0')
  }
}

async function resolveProductSlug(
  name: string,
  customSlug?: string,
  excludeProductId?: number,
): Promise<string> {
  if (customSlug) {
    const existing = await productRepo.findProductSlugOwner(customSlug)
    if (existing && existing.id !== excludeProductId) {
      throw new ConflictError(`Slug "${customSlug}" đã tồn tại`)
    }
    return customSlug
  }
  const baseSlug = toSlug(name)
  if (!baseSlug) {
    throw new BadRequestError('Không thể tạo slug hợp lệ từ tên sản phẩm')
  }
  const existing = await productRepo.findProductSlugOwner(baseSlug)
  if (!existing || existing.id === excludeProductId) {
    return baseSlug
  }
  return `${baseSlug.slice(0, 265).replace(/-+$/, '')}-${randomBytes(2).toString('hex')}`
}

export async function listProducts(
  query: ListProductsQueryInput,
  actor?: ProductActor,
) {
  const skip = (query.page - 1) * query.limit

  if (
    query.minPrice !== undefined &&
    query.maxPrice !== undefined &&
    query.maxPrice < query.minPrice
  ) {
    throw new BadRequestError('Giá tối đa không được nhỏ hơn giá tối thiểu')
  }

  if (query.includeAll && actor?.role === UserRole.ADMIN) {
    const { totalItems, items } = await productRepo.findProducts(
      {
        shopId: query.shopId,
        categoryId: query.categoryId,
        sportType: query.sportType,
        businessType: query.businessType,
        status: query.status,
        brandName: query.brandName,
        minPrice: query.minPrice,
        maxPrice: query.maxPrice,
        onlyMarketplaceEligible: false,
        search: query.search,
        sortBy: query.sortBy,
      },
      skip,
      query.limit,
    )
    return { items, pagination: { page: query.page, limit: query.limit, totalItems } }
  }

  if (query.includeAll && actor?.role === UserRole.PARTNER) {
    const partnerShop = await productRepo.findShopByOwnerId(actor.userId)
    if (!partnerShop) {
      return { items: [], pagination: { page: query.page, limit: query.limit, totalItems: 0 } }
    }
    const { totalItems, items } = await productRepo.findProducts(
      {
        shopId: partnerShop.id,
        categoryId: query.categoryId,
        sportType: query.sportType,
        businessType: query.businessType,
        status: query.status,
        brandName: query.brandName,
        minPrice: query.minPrice,
        maxPrice: query.maxPrice,
        onlyMarketplaceEligible: false,
        search: query.search,
        sortBy: query.sortBy,
      },
      skip,
      query.limit,
    )
    return { items, pagination: { page: query.page, limit: query.limit, totalItems } }
  }

  // Public Marketplace view: chỉ hiện sản phẩm isSellOnline=true, status=ACTIVE, shop.status=ACTIVE
  const { totalItems, items } = await productRepo.findProducts(
    {
      shopId: query.shopId,
      categoryId: query.categoryId,
      sportType: query.sportType,
      businessType: query.businessType,
      brandName: query.brandName,
      minPrice: query.minPrice,
      maxPrice: query.maxPrice,
      onlyMarketplaceEligible: true,
      search: query.search,
      sortBy: query.sortBy,
    },
    skip,
    query.limit,
  )

  return { items, pagination: { page: query.page, limit: query.limit, totalItems } }
}

function assertProductReadable(
  product: NonNullable<Awaited<ReturnType<typeof productRepo.findProductById>>>,
  actor?: ProductActor,
): void {
  const isPrivileged =
    actor?.role === UserRole.ADMIN ||
    (actor !== undefined && product.shop.ownerId === actor.userId)

  if (isPrivileged) {
    return
  }

  if (product.status === ProductStatus.HIDDEN || product.shop.status !== ShopStatus.ACTIVE) {
    throw new NotFoundError('Sản phẩm không tồn tại')
  }
}

export async function getProductById(id: number, actor?: ProductActor) {
  const product = await productRepo.findProductById(id)
  if (!product) {
    throw new NotFoundError('Sản phẩm không tồn tại')
  }

  assertProductReadable(product, actor)
  return product
}

export async function getProductBySlug(slug: string, actor?: ProductActor) {
  const product = await productRepo.findProductBySlug(slug)
  if (!product) {
    throw new NotFoundError('Sản phẩm không tồn tại')
  }

  assertProductReadable(product, actor)
  return product
}

export async function createProduct(
  input: CreateProductBodyInput,
  actor: ProductActor,
) {
  let targetShopId: number

  if (actor.role === UserRole.PARTNER) {
    const partnerShop = await productRepo.findShopByOwnerId(actor.userId)
    if (!partnerShop) {
      throw new ForbiddenError('Bạn chưa có cửa hàng để tạo sản phẩm')
    }
    if (partnerShop.status === ShopStatus.SUSPENDED) {
      throw new ForbiddenError(
        'Cửa hàng của bạn đang bị tạm ngưng nên không thể tạo sản phẩm mới',
      )
    }
    if (input.shopId !== undefined && input.shopId !== partnerShop.id) {
      throw new ForbiddenError('Bạn chỉ được tạo sản phẩm cho cửa hàng của chính mình')
    }
    targetShopId = partnerShop.id
  } else {
    if (!input.shopId) {
      throw new BadRequestError('Admin cần chỉ định shopId khi tạo sản phẩm')
    }
    const shop = await productRepo.findShopById(input.shopId)
    if (!shop) {
      throw new NotFoundError(`Cửa hàng #${input.shopId} không tồn tại`)
    }
    targetShopId = shop.id
  }

  const [category, slug] = await Promise.all([
    productRepo.findCategoryById(input.categoryId),
    resolveProductSlug(input.name, input.slug),
  ])
  if (!category) {
    throw new NotFoundError(`Danh mục #${input.categoryId} không tồn tại`)
  }

  const resolvedIsSellOnline =
    input.businessType === ProductBusinessType.RENTAL_ONLY
      ? false
      : (input.isSellOnline ?? true)

  assertBusinessTypeRules({
    businessType: input.businessType,
    isSellOnline: resolvedIsSellOnline,
    onlineStockQty: input.onlineStockQty,
    salePrice: input.salePrice,
  })

  return productRepo.createProduct({
    shopId: targetShopId,
    categoryId: input.categoryId,
    brandName: input.brandName,
    sportType: input.sportType ?? null,
    name: input.name,
    slug,
    specs: input.specs ?? null,
    businessType: input.businessType,
    salePrice: input.salePrice,
    onlineStockQty: input.onlineStockQty,
    isSellOnline: resolvedIsSellOnline,
    description: input.description,
    thumbnailUrl: input.thumbnailUrl,
    imageUrls: input.imageUrls as Prisma.InputJsonValue,
    seoMetadata: (input.seoMetadata ?? {}) as Prisma.InputJsonObject,
    status: input.status ?? ProductStatus.ACTIVE,
  })
}

export async function updateProduct(
  id: number,
  input: UpdateProductBodyInput,
  actor?: ProductActor,
) {
  const existing = await productRepo.findProductById(id)
  if (!existing) {
    throw new NotFoundError('Sản phẩm không tồn tại')
  }
  if (
    actor?.role === UserRole.PARTNER &&
    existing.shop.status === ShopStatus.SUSPENDED
  ) {
    throw new ForbiddenError(
      'Cửa hàng của bạn đang bị tạm ngưng nên không thể chỉnh sửa sản phẩm',
    )
  }

  const nextSlug =
    input.slug !== undefined
      ? await resolveProductSlug(existing.name, input.slug.trim(), id)
      : input.name !== undefined && input.name !== existing.name
        ? await resolveProductSlug(input.name, undefined, id)
        : undefined

  const needCheckCategory =
    input.categoryId !== undefined && input.categoryId !== existing.categoryId

  if (needCheckCategory) {
    const category = await productRepo.findCategoryById(input.categoryId!)
    if (!category) {
      throw new NotFoundError(`Danh mục #${input.categoryId} không tồn tại`)
    }
  }

  const effectiveBusinessType = input.businessType ?? existing.businessType
  const effectiveIsSellOnline = input.isSellOnline ?? existing.isSellOnline
  const effectiveOnlineStockQty = input.onlineStockQty ?? existing.onlineStockQty
  const effectiveSalePrice = input.salePrice ?? existing.salePrice

  assertBusinessTypeRules({
    businessType: effectiveBusinessType,
    isSellOnline: effectiveIsSellOnline,
    onlineStockQty: effectiveOnlineStockQty,
    salePrice: effectiveSalePrice,
  })

  if (
    effectiveSalePrice <= 0n &&
    effectiveBusinessType !== ProductBusinessType.RENTAL_ONLY
  ) {
    const inheritingCount =
      await productRepo.countVenueProductsInheritingBasePrice(id)
    if (inheritingCount > 0) {
      throw new BadRequestError(
        'Không thể đặt giá gốc bằng 0đ khi vẫn còn cụm sân đang bán sản phẩm này theo giá gốc',
      )
    }
  }

  if (input.businessType !== undefined && input.businessType !== existing.businessType) {
    const vpStocks = await productRepo.findVenueProductStockSummary(id)
    const totalVenueStock = vpStocks._sum.venueStockQty ?? 0
    const totalRentalStock = vpStocks._sum.rentalStockQty ?? 0

    if (
      effectiveBusinessType === ProductBusinessType.SALE_ONLY &&
      totalRentalStock > 0
    ) {
      throw new BadRequestError(
        'Không thể chuyển sang SALE_ONLY khi vẫn còn tồn kho cho thuê tại các cụm sân',
      )
    }
    if (
      effectiveBusinessType === ProductBusinessType.RENTAL_ONLY &&
      totalVenueStock > 0
    ) {
      throw new BadRequestError(
        'Không thể chuyển sang RENTAL_ONLY khi vẫn còn tồn kho bán tại quầy của các cụm sân',
      )
    }
  }

  return productRepo.updateProduct(id, {
    ...(input.categoryId !== undefined ? { category: { connect: { id: input.categoryId } } } : {}),
    ...(input.brandName !== undefined ? { brandName: input.brandName } : {}),
    ...(input.sportType !== undefined ? { sportType: input.sportType } : {}),
    ...(input.name !== undefined ? { name: input.name } : {}),
    ...(nextSlug !== undefined ? { slug: nextSlug } : {}),
    ...(input.specs !== undefined ? { specs: input.specs } : {}),
    ...(input.businessType !== undefined ? { businessType: input.businessType } : {}),
    ...(input.salePrice !== undefined ? { salePrice: input.salePrice } : {}),
    ...(input.onlineStockQty !== undefined ? { onlineStockQty: input.onlineStockQty } : {}),
    ...(input.isSellOnline !== undefined ? { isSellOnline: input.isSellOnline } : {}),
    ...(input.description !== undefined ? { description: input.description } : {}),
    ...(input.thumbnailUrl !== undefined ? { thumbnailUrl: input.thumbnailUrl } : {}),
    ...(input.imageUrls !== undefined
      ? { imageUrls: input.imageUrls as Prisma.InputJsonValue }
      : {}),
    ...(input.seoMetadata !== undefined
      ? { seoMetadata: input.seoMetadata as Prisma.InputJsonObject }
      : {}),
    ...(input.status !== undefined ? { status: input.status } : {}),
  })
}

export async function deleteProduct(id: number, actor?: ProductActor) {
  const existing = await productRepo.findProductById(id)
  if (!existing) {
    throw new NotFoundError('Sản phẩm không tồn tại')
  }
  if (
    actor?.role === UserRole.PARTNER &&
    existing.shop.status === ShopStatus.SUSPENDED
  ) {
    throw new ForbiddenError(
      'Cửa hàng của bạn đang bị tạm ngưng nên không thể xóa sản phẩm',
    )
  }

  if (existing._count.orderItems > 0) {
    throw new BadRequestError(
      'Sản phẩm đã phát sinh đơn hàng nên không thể xóa. Hãy chuyển trạng thái sang HIDDEN',
    )
  }

  await productRepo.deleteProduct(id)
  return { message: 'Xóa sản phẩm thành công' }
}

/**
 * Cross-module hook (gọi từ marketplace/order khi đặt đơn DELIVERY):
 * Trừ kho bán online bằng 1 câu UPDATE atomic có điều kiện `onlineStockQty >= quantity`.
 */
export async function decrementOnlineStockInTx(
  tx: Prisma.TransactionClient,
  productId: number,
  quantity: number,
): Promise<void> {
  if (quantity <= 0) {
    throw new BadRequestError('Số lượng trừ kho phải lớn hơn 0')
  }

  const updatedCount = await productRepo.decrementOnlineStockAtomic(productId, quantity, tx)
  if (updatedCount !== 1) {
    throw new ConflictError(
      `Sản phẩm #${productId} đã hết hàng hoặc không đủ tồn kho bán online`,
    )
  }
}

/**
 * Cross-module hook (gọi từ marketplace/order khi hủy đơn DELIVERY):
 * Cộng lại tồn kho bán online.
 */
export async function incrementOnlineStockInTx(
  tx: Prisma.TransactionClient,
  productId: number,
  quantity: number,
): Promise<void> {
  if (quantity <= 0) {
    throw new BadRequestError('Số lượng hoàn kho phải lớn hơn 0')
  }
  await productRepo.incrementOnlineStock(productId, quantity, tx)
}
