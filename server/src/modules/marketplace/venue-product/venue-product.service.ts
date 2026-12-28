import type { Request } from 'express'
import {
  Prisma,
  ProductBusinessType,
  ProductStatus,
  SecurityActionType,
  SeverityLevel,
  ShopStatus,
  UserRole,
  VenueStatus,
} from '@/generated/prisma/client'
import { prisma } from '@/database/prisma'
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from '@/common/errors'
import { recordSecurityAuditLog } from '@/middlewares/interceptors/audit-log.interceptor'
import * as venueProductRepo from './venue-product.repo'
import type {
  AssignVenueProductBodyInput,
  ListVenueProductsQueryInput,
  UpdateVenueProductBodyInput,
} from './venue-product.schema'

export interface VenueProductActor {
  userId: number
  role: UserRole
}

function assertVenueProductRules(params: {
  businessType: ProductBusinessType
  venueStockQty: number
  rentalStockQty: number
  effectiveSalePrice: bigint
  rentalPricePerSlot: bigint | null
}): void {
  if (params.businessType === ProductBusinessType.SALE_ONLY && params.rentalStockQty > 0) {
    throw new BadRequestError(
      'Sản phẩm chỉ bán (SALE_ONLY) không được cấu hình tồn kho cho thuê (rentalStockQty)',
    )
  }

  if (params.businessType === ProductBusinessType.RENTAL_ONLY && params.venueStockQty > 0) {
    throw new BadRequestError(
      'Sản phẩm chỉ cho thuê (RENTAL_ONLY) không được cấu hình tồn kho bán tại quầy (venueStockQty)',
    )
  }

  if (
    params.rentalStockQty > 0 &&
    (params.rentalPricePerSlot === null || params.rentalPricePerSlot <= 0n)
  ) {
    throw new BadRequestError(
      'Khi có tồn kho cho thuê (rentalStockQty > 0), bắt buộc phải nhập giá thuê mỗi khung giờ (rentalPricePerSlot)',
    )
  }

  if (params.venueStockQty > 0 && params.effectiveSalePrice <= 0n) {
    throw new BadRequestError(
      'Khi có tồn kho bán tại sân (venueStockQty > 0), giá bán hiệu lực phải lớn hơn 0',
    )
  }
}

async function logAbacDenied(params: {
  req: Request
  actor: VenueProductActor
  targetEntity: string
  targetId: number
  details: string
}): Promise<void> {
  await recordSecurityAuditLog({
    req: params.req,
    actionType: SecurityActionType.ABAC_DENIED,
    targetEntity: params.targetEntity,
    targetId: params.targetId,
    details: params.details,
    severity: SeverityLevel.WARNING,
    userId: params.actor.userId,
  })
}

export async function listVenueProducts(
  venueId: number,
  query: ListVenueProductsQueryInput,
  actor?: VenueProductActor,
) {
  const venue = await venueProductRepo.findVenueById(venueId)
  if (!venue) {
    throw new NotFoundError(`Cụm sân #${venueId} không tồn tại`)
  }

  const isPrivileged =
    actor?.role === UserRole.ADMIN ||
    (actor !== undefined && venue.ownerId === actor.userId)
  if (venue.status !== VenueStatus.ACTIVE && !isPrivileged) {
    throw new NotFoundError(`Cụm sân #${venueId} không tồn tại`)
  }
  const onlyAvailablePublic = !(isPrivileged && query.includeUnavailable === true)

  const skip = (query.page - 1) * query.limit
  const { totalItems, items } = await venueProductRepo.findVenueProducts(
    {
      venueId,
      businessType: query.businessType,
      onlyAvailablePublic,
      search: query.search,
    },
    skip,
    query.limit,
  )

  const enrichedItems = items.map((item) => ({
    ...item,
    effectiveSalePrice: item.venueSalePrice ?? item.product.salePrice,
  }))

  return {
    items: enrichedItems,
    pagination: {
      page: query.page,
      limit: query.limit,
      totalItems,
    },
  }
}

export async function assignProductToVenue(
  input: AssignVenueProductBodyInput,
  actor: VenueProductActor,
  req: Request,
) {
  const [venue, product] = await Promise.all([
    venueProductRepo.findVenueById(input.venueId),
    venueProductRepo.findProductWithShopById(input.productId),
  ])

  if (!venue) {
    throw new NotFoundError(`Cụm sân #${input.venueId} không tồn tại`)
  }
  if (!product) {
    throw new NotFoundError(`Sản phẩm #${input.productId} không tồn tại`)
  }

  // Ràng buộc lõi: chủ sân chỉ được phân bổ sản phẩm từ chính Shop của mình vào sân mình sở hữu
  if (venue.ownerId !== product.shop.ownerId) {
    await logAbacDenied({
      req,
      actor,
      targetEntity: 'VenueProduct',
      targetId: venue.id,
      details: `User #${actor.userId} attempted to assign Product #${product.id} (owner #${product.shop.ownerId}) to Venue #${venue.id} (owner #${venue.ownerId})`,
    })
    throw new ForbiddenError(
      'Chỉ được phân bổ sản phẩm thuộc cửa hàng của chính chủ cụm sân này',
    )
  }

  if (actor.role !== UserRole.ADMIN && venue.ownerId !== actor.userId) {
    await logAbacDenied({
      req,
      actor,
      targetEntity: 'Venue',
      targetId: venue.id,
      details: `User #${actor.userId} attempted unauthorized assignProductToVenue on Venue #${venue.id} owned by User #${venue.ownerId}`,
    })
    throw new ForbiddenError('Bạn không sở hữu cụm sân này nên không thể phân bổ sản phẩm')
  }

  if (actor.role === UserRole.PARTNER) {
    if (
      venue.status === VenueStatus.SUSPENDED ||
      venue.status === VenueStatus.REJECTED
    ) {
      throw new ForbiddenError(
        'Cụm sân đang bị tạm ngưng hoặc từ chối nên không thể phân bổ sản phẩm',
      )
    }
    if (product.shop.status === ShopStatus.SUSPENDED) {
      throw new ForbiddenError(
        'Cửa hàng của bạn đang bị tạm ngưng nên không thể phân bổ sản phẩm',
      )
    }
  }

  if (product.status === ProductStatus.HIDDEN) {
    throw new BadRequestError('Không thể phân bổ sản phẩm đang ẩn xuống cụm sân')
  }

  const existing = await venueProductRepo.findVenueProductByKey(
    input.venueId,
    input.productId,
  )
  if (existing) {
    throw new ConflictError('Sản phẩm này đã được phân bổ vào cụm sân trước đó')
  }

  const rentalPricePerSlot = input.rentalPricePerSlot ?? null
  assertVenueProductRules({
    businessType: product.businessType,
    venueStockQty: input.venueStockQty,
    rentalStockQty: input.rentalStockQty,
    effectiveSalePrice: input.venueSalePrice ?? product.salePrice,
    rentalPricePerSlot,
  })

  return venueProductRepo.createVenueProduct({
    venueId: input.venueId,
    productId: input.productId,
    venueStockQty: input.venueStockQty,
    rentalStockQty: input.rentalStockQty,
    venueSalePrice: input.venueSalePrice ?? null,
    rentalPricePerSlot,
    isAvailable: input.isAvailable ?? true,
  })
}

export async function updateVenueProduct(
  id: number,
  input: UpdateVenueProductBodyInput,
  actor: VenueProductActor,
  req: Request,
) {
  const existing = await venueProductRepo.findVenueProductById(id)
  if (!existing) {
    throw new NotFoundError('Cấu hình sản phẩm tại sân không tồn tại')
  }

  if (actor.role !== UserRole.ADMIN && existing.venue.ownerId !== actor.userId) {
    await logAbacDenied({
      req,
      actor,
      targetEntity: 'VenueProduct',
      targetId: id,
      details: `User #${actor.userId} attempted unauthorized update on VenueProduct #${id} owned by User #${existing.venue.ownerId}`,
    })
    throw new ForbiddenError('Bạn không có quyền chỉnh sửa sản phẩm tại cụm sân này')
  }

  if (actor.role === UserRole.PARTNER) {
    if (
      existing.venue.status === VenueStatus.SUSPENDED ||
      existing.venue.status === VenueStatus.REJECTED
    ) {
      throw new ForbiddenError(
        'Cụm sân đang bị tạm ngưng hoặc từ chối nên không thể thao tác sản phẩm tại sân',
      )
    }
    if (existing.product.shop.status === ShopStatus.SUSPENDED) {
      throw new ForbiddenError(
        'Cửa hàng của bạn đang bị tạm ngưng nên không thể thao tác sản phẩm tại sân',
      )
    }
  }

  const effectiveVenueStockQty = input.venueStockQty ?? existing.venueStockQty
  const effectiveRentalStockQty = input.rentalStockQty ?? existing.rentalStockQty
  const effectiveRentalPrice =
    input.rentalPricePerSlot !== undefined
      ? input.rentalPricePerSlot
      : existing.rentalPricePerSlot

  const effectiveSalePrice =
    (input.venueSalePrice !== undefined
      ? input.venueSalePrice
      : existing.venueSalePrice) ?? existing.product.salePrice
  assertVenueProductRules({
    businessType: existing.product.businessType,
    venueStockQty: effectiveVenueStockQty,
    rentalStockQty: effectiveRentalStockQty,
    effectiveSalePrice,
    rentalPricePerSlot: effectiveRentalPrice,
  })

  return venueProductRepo.updateVenueProduct(id, {
    ...(input.venueStockQty !== undefined ? { venueStockQty: input.venueStockQty } : {}),
    ...(input.rentalStockQty !== undefined ? { rentalStockQty: input.rentalStockQty } : {}),
    ...(input.venueSalePrice !== undefined ? { venueSalePrice: input.venueSalePrice } : {}),
    ...(input.rentalPricePerSlot !== undefined
      ? { rentalPricePerSlot: input.rentalPricePerSlot }
      : {}),
    ...(input.isAvailable !== undefined ? { isAvailable: input.isAvailable } : {}),
  })
}

export async function removeVenueProduct(
  id: number,
  actor: VenueProductActor,
  req: Request,
) {
  const existing = await venueProductRepo.findVenueProductById(id)
  if (!existing) {
    throw new NotFoundError('Cấu hình sản phẩm tại sân không tồn tại')
  }

  if (actor.role !== UserRole.ADMIN && existing.venue.ownerId !== actor.userId) {
    await logAbacDenied({
      req,
      actor,
      targetEntity: 'VenueProduct',
      targetId: id,
      details: `User #${actor.userId} attempted unauthorized delete on VenueProduct #${id} owned by User #${existing.venue.ownerId}`,
    })
    throw new ForbiddenError('Bạn không có quyền xóa sản phẩm tại cụm sân này')
  }

  if (actor.role === UserRole.PARTNER) {
    if (
      existing.venue.status === VenueStatus.SUSPENDED ||
      existing.venue.status === VenueStatus.REJECTED
    ) {
      throw new ForbiddenError(
        'Cụm sân đang bị tạm ngưng hoặc từ chối nên không thể thao tác sản phẩm tại sân',
      )
    }
    if (existing.product.shop.status === ShopStatus.SUSPENDED) {
      throw new ForbiddenError(
        'Cửa hàng của bạn đang bị tạm ngưng nên không thể thao tác sản phẩm tại sân',
      )
    }
  }

  await prisma.$transaction(async (tx) => {
    const locked = await venueProductRepo.lockVenueProductForUpdate(id, tx)
    if (!locked) {
      throw new NotFoundError('Cấu hình sản phẩm tại sân không tồn tại')
    }
    const activeOrderCount = await venueProductRepo.countActiveVenueOrdersForProduct(
      existing.venueId,
      existing.productId,
      tx,
    )
    if (activeOrderCount > 0) {
      throw new BadRequestError(
        'Không thể gỡ sản phẩm khi vẫn còn đơn hàng nhận tại sân chưa hoàn tất',
      )
    }

    await venueProductRepo.deleteVenueProduct(id, tx)
  })
  return { message: 'Gỡ sản phẩm khỏi cụm sân thành công' }
}

/**
 * Cross-module hook (marketplace/order): Trừ kho bán tại quầy của sân (atomic).
 */
export async function decrementVenueSaleStockInTx(
  tx: Prisma.TransactionClient,
  venueId: number,
  productId: number,
  quantity: number,
): Promise<void> {
  if (quantity <= 0) {
    throw new BadRequestError('Số lượng trừ kho tại sân phải lớn hơn 0')
  }

  const updatedCount = await venueProductRepo.decrementVenueSaleStockAtomic(
    venueId,
    productId,
    quantity,
    tx,
  )
  if (updatedCount !== 1) {
    throw new ConflictError(
      `Sản phẩm #${productId} tại sân #${venueId} đã hết hàng hoặc không đủ tồn kho bán tại quầy`,
    )
  }
}

/**
 * Cross-module hook (marketplace/order): Hoàn kho bán tại quầy của sân.
 */
export async function incrementVenueSaleStockInTx(
  tx: Prisma.TransactionClient,
  venueId: number,
  productId: number,
  quantity: number,
): Promise<void> {
  if (quantity <= 0) {
    throw new BadRequestError('Số lượng hoàn kho tại sân phải lớn hơn 0')
  }

  await venueProductRepo.incrementVenueSaleStock(venueId, productId, quantity, tx)
}

/**
 * Cross-module hook (marketplace/order): Trừ kho cho thuê tại sân (atomic).
 */
export async function decrementRentalStockInTx(
  tx: Prisma.TransactionClient,
  venueId: number,
  productId: number,
  quantity: number,
): Promise<void> {
  if (quantity <= 0) {
    throw new BadRequestError('Số lượng thuê phải lớn hơn 0')
  }

  const updatedCount = await venueProductRepo.decrementRentalStockAtomic(
    venueId,
    productId,
    quantity,
    tx,
  )
  if (updatedCount !== 1) {
    throw new ConflictError(
      `Dụng cụ #${productId} tại sân #${venueId} không đủ số lượng cho thuê`,
    )
  }
}

/**
 * Cross-module hook (marketplace/order): Hoàn kho cho thuê tại sân khi hủy/trả đồ.
 */
export async function incrementRentalStockInTx(
  tx: Prisma.TransactionClient,
  venueId: number,
  productId: number,
  quantity: number,
): Promise<void> {
  if (quantity <= 0) {
    throw new BadRequestError('Số lượng hoàn kho cho thuê phải lớn hơn 0')
  }

  await venueProductRepo.incrementRentalStock(venueId, productId, quantity, tx)
}
