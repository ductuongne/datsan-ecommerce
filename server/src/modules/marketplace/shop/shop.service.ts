import { randomBytes } from 'node:crypto'
import type { Request } from 'express'
import {
  Prisma,
  SecurityActionType,
  SeverityLevel,
  ShopStatus,
  UserRole,
} from '@/generated/prisma/client'
import {
  normalizeLocationName,
  resolveVietnamProvince,
} from '@/common/constants/districts'
import { BOOKING_CONSTANTS } from '@/common/constants'
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
  isUniqueConstraintPrismaError,
} from '@/common/errors'
import { prisma } from '@/database/prisma'
import { toSlug } from '@/common/helpers'
import { disconnectUserSockets } from '@/common/websocket'
import { recordSecurityAuditLog } from '@/middlewares/interceptors/audit-log.interceptor'
import * as shopRepo from './shop.repo'
import type {
  CreateShopBodyInput,
  ListShopsQueryInput,
  NearbyShopsQueryInput,
  UpdateShopBodyInput,
  UpdateShopStatusBodyInput,
} from './shop.schema'

const DEFAULT_COMMISSION_PERCENT = BOOKING_CONSTANTS.DEFAULT_COMMISSION_RATE * 100
const DEFAULT_SHOP_LOGO_URL = '/images/product-racket.png'

export interface ShopActor {
  userId: number
  role: UserRole
}

export interface EnsurePartnerShopParams {
  ownerId: number
  venueName: string
  phoneNumber: string
  province: string
  district: string
  fullAddress: string
  latitude: number | Prisma.Decimal
  longitude: number | Prisma.Decimal
  openTime: Date
  closeTime: Date
  logoUrl?: string | null
  initialStatus?: ShopStatus
}

function parseTimeStringToUtcDate(timeStr: string): Date {
  const parts = timeStr.trim().split(':').map(Number)
  return new Date(Date.UTC(1970, 0, 1, parts[0] ?? 0, parts[1] ?? 0, parts[2] ?? 0))
}

function computeBoundingBox(lat: number, lng: number, radiusMeters: number) {
  const dLat = radiusMeters / 111_320
  const cosLat = Math.max(Math.abs(Math.cos((lat * Math.PI) / 180)), 0.01)
  const dLng = radiusMeters / (111_320 * cosLat)

  return {
    minLat: Math.max(-90, lat - dLat),
    maxLat: Math.min(90, lat + dLat),
    minLng: Math.max(-180, lng - dLng),
    maxLng: Math.min(180, lng + dLng),
  }
}

async function attachAggregatedRatings<T extends { id: number }>(
  shops: T[],
): Promise<Array<T & { averageRating: number; reviewCount: number }>> {
  if (shops.length === 0) {
    return []
  }

  const ratings = await shopRepo.findShopRatingsByShopIds(shops.map((s) => s.id))
  const ratingMap = new Map(ratings.map((row) => [row.shopId, row]))

  return shops.map((shop) => {
    const agg = ratingMap.get(shop.id)
    return {
      ...shop,
      averageRating: agg?.averageRating ?? 0,
      reviewCount: agg?.reviewCount ?? 0,
    }
  })
}

function assertValidProvince(province: string): string {
  const resolved = resolveVietnamProvince(province)
  if (!resolved) {
    throw new BadRequestError(`Tỉnh/Thành phố "${province}" không hợp lệ`)
  }
  return resolved
}

export async function listShops(query: ListShopsQueryInput, actor?: ShopActor) {
  const skip = (query.page - 1) * query.limit
  const isAdminView = actor?.role === UserRole.ADMIN && query.includeAll === true

  const province = query.province
    ? (resolveVietnamProvince(query.province) ?? normalizeLocationName(query.province))
    : undefined
  const district = query.district ? normalizeLocationName(query.district) : undefined

  const { totalItems, items } = await shopRepo.findShops(
    {
      province,
      district,
      allowDelivery: query.allowDelivery,
      status: isAdminView ? query.status : undefined,
      onlyMarketplaceEligible: !isAdminView,
      search: query.search,
    },
    skip,
    query.limit,
  )

  const enrichedItems = await attachAggregatedRatings(items)

  return {
    items: enrichedItems,
    pagination: {
      page: query.page,
      limit: query.limit,
      totalItems,
    },
  }
}

export async function findNearbyShops(query: NearbyShopsQueryInput) {
  const bbox = computeBoundingBox(query.lat, query.lng, query.radiusMeters)
  const nearbyRows = await shopRepo.findNearbyShopIds({
    lat: query.lat,
    lng: query.lng,
    ...bbox,
    radiusMeters: query.radiusMeters,
    allowDelivery: query.allowDelivery,
  })

  const totalItems = nearbyRows.length
  const skip = (query.page - 1) * query.limit
  const pageRows = nearbyRows.slice(skip, skip + query.limit)

  if (pageRows.length === 0) {
    return {
      items: [],
      pagination: { page: query.page, limit: query.limit, totalItems },
    }
  }

  const shops = await shopRepo.findShopsByIds(pageRows.map((row) => row.id))
  const enrichedShops = await attachAggregatedRatings(shops)
  const shopMap = new Map(enrichedShops.map((shop) => [shop.id, shop]))

  const orderedItems = pageRows
    .map((row) => {
      const shop = shopMap.get(row.id)
      if (!shop) return null
      const distanceMeters = Math.round(row.distanceMeters)
      return {
        ...shop,
        distanceMeters,
        distanceKm: Math.round((distanceMeters / 1000) * 100) / 100,
      }
    })
    .filter((item): item is NonNullable<typeof item> => item !== null)

  return {
    items: orderedItems,
    pagination: {
      page: query.page,
      limit: query.limit,
      totalItems,
    },
  }
}

export async function getMyShop(ownerId: number) {
  const shop = await shopRepo.findShopByOwnerId(ownerId)
  if (!shop) {
    throw new NotFoundError('Bạn chưa có cửa hàng nào')
  }
  const [enriched] = await attachAggregatedRatings([shop])
  return enriched
}

export async function getShopById(id: number, actor?: ShopActor) {
  const shop = await shopRepo.findShopById(id)
  if (!shop) {
    throw new NotFoundError('Cửa hàng không tồn tại')
  }

  const isPrivileged =
    actor?.role === UserRole.ADMIN ||
    (actor !== undefined && shop.ownerId === actor.userId)

  if (shop.status !== ShopStatus.ACTIVE && !isPrivileged) {
    throw new NotFoundError('Cửa hàng không tồn tại')
  }

  const [enriched] = await attachAggregatedRatings([shop])
  return enriched
}

export async function getShopBySlug(slug: string, actor?: ShopActor) {
  const shop = await shopRepo.findShopBySlug(slug)
  if (!shop) {
    throw new NotFoundError('Cửa hàng không tồn tại')
  }

  const isPrivileged =
    actor?.role === UserRole.ADMIN ||
    (actor !== undefined && shop.ownerId === actor.userId)

  if (shop.status !== ShopStatus.ACTIVE && !isPrivileged) {
    throw new NotFoundError('Cửa hàng không tồn tại')
  }

  const [enriched] = await attachAggregatedRatings([shop])
  return enriched
}

export async function createShop(input: CreateShopBodyInput, actor: ShopActor) {
  const baseSlug = input.slug ? input.slug : toSlug(input.name)
  if (!baseSlug) {
    throw new BadRequestError('Không thể tạo slug hợp lệ từ tên cửa hàng')
  }

  const [existingOwned, duplicatedSlug] = await Promise.all([
    shopRepo.findShopByOwnerId(actor.userId),
    shopRepo.findShopSlugOwner(baseSlug),
  ])
  if (existingOwned) {
    throw new ConflictError('Mỗi đối tác chỉ được sở hữu tối đa một cửa hàng')
  }
  if (duplicatedSlug && input.slug) {
    throw new ConflictError(`Slug "${baseSlug}" đã tồn tại`)
  }
  const slug = duplicatedSlug
    ? `${baseSlug.slice(0, 215).replace(/-+$/, '')}-${randomBytes(2).toString('hex')}`
    : baseSlug

  const province = assertValidProvince(input.province)
  const district = normalizeLocationName(input.district)

  const openTime = parseTimeStringToUtcDate(input.openTime)
  const closeTime = parseTimeStringToUtcDate(input.closeTime)
  if (closeTime <= openTime) {
    throw new BadRequestError('Giờ đóng cửa phải sau giờ mở cửa')
  }

  const status =
    actor.role === UserRole.ADMIN ? ShopStatus.ACTIVE : ShopStatus.PENDING

  const shopPayload = {
    ownerId: actor.userId,
    name: input.name,
    commissionRate: DEFAULT_COMMISSION_PERCENT,
    allowDelivery: input.allowDelivery ?? true,
    phoneNumber: input.phoneNumber,
    province,
    district,
    fullAddress: input.fullAddress,
    latitude: input.latitude,
    longitude: input.longitude,
    openTime,
    closeTime,
    logoUrl: input.logoUrl,
    seoMetadata: (input.seoMetadata ?? {}) as Prisma.InputJsonObject,
    status,
  }

  const getUniqueConstraintFields = (err: Prisma.PrismaClientKnownRequestError): string => {
    const meta = err.meta as
      | {
          target?: string | string[]
          driverAdapterError?: { cause?: { constraint?: { fields?: string[] } } }
        }
      | undefined
    const rawMetaTarget = meta?.target
    const hasMetaTarget = Array.isArray(rawMetaTarget)
      ? rawMetaTarget.length > 0
      : typeof rawMetaTarget === 'string' && rawMetaTarget.trim().length > 0
    const rawTarget = hasMetaTarget
      ? rawMetaTarget
      : meta?.driverAdapterError?.cause?.constraint?.fields
    if (Array.isArray(rawTarget)) return rawTarget.join(',').toLowerCase()
    return typeof rawTarget === 'string' ? rawTarget.toLowerCase() : ''
  }

  try {
    return await shopRepo.createShop({ ...shopPayload, slug })
  } catch (err) {
    if (!isUniqueConstraintPrismaError(err)) throw err
    const target = getUniqueConstraintFields(err)
    if (target.includes('ownerid') || target.includes('owner_id')) {
      throw new ConflictError('Mỗi đối tác chỉ được sở hữu tối đa một cửa hàng')
    }
    if (target.includes('slug')) {
      if (input.slug) {
        throw new ConflictError(`Slug "${baseSlug}" đã tồn tại`)
      }
      const retrySlug = `${baseSlug.slice(0, 215).replace(/-+$/, '')}-${randomBytes(2).toString('hex')}`
      try {
        return await shopRepo.createShop({ ...shopPayload, slug: retrySlug })
      } catch (retryErr) {
        if (isUniqueConstraintPrismaError(retryErr)) {
          const retryTarget = getUniqueConstraintFields(retryErr)
          if (retryTarget.includes('ownerid') || retryTarget.includes('owner_id')) {
            throw new ConflictError('Mỗi đối tác chỉ được sở hữu tối đa một cửa hàng')
          }
          throw new ConflictError('Không thể tạo mã đường dẫn duy nhất, vui lòng thử lại')
        }
        throw retryErr
      }
    }
    throw err
  }
}

export async function updateShop(
  id: number,
  input: UpdateShopBodyInput,
  actor?: ShopActor,
) {
  const existing = await shopRepo.findShopById(id)
  if (!existing) {
    throw new NotFoundError('Cửa hàng không tồn tại')
  }

  const nextSlug = input.slug?.trim()
  if (input.slug !== undefined && !nextSlug) {
    throw new BadRequestError('Slug cửa hàng không hợp lệ')
  }

  if (nextSlug && nextSlug !== existing.slug) {
    const duplicated = await shopRepo.findShopSlugOwner(nextSlug)
    if (duplicated && duplicated.id !== id) {
      throw new ConflictError(`Slug "${nextSlug}" đã tồn tại`)
    }
  }

  const province =
    input.province !== undefined ? assertValidProvince(input.province) : undefined
  const district =
    input.district !== undefined ? normalizeLocationName(input.district) : undefined

  const effectiveOpenTime =
    input.openTime !== undefined
      ? parseTimeStringToUtcDate(input.openTime)
      : existing.openTime
  const effectiveCloseTime =
    input.closeTime !== undefined
      ? parseTimeStringToUtcDate(input.closeTime)
      : existing.closeTime

  if (effectiveCloseTime <= effectiveOpenTime) {
    throw new BadRequestError('Giờ đóng cửa phải sau giờ mở cửa')
  }

  if (
    actor?.role === UserRole.PARTNER &&
    existing.status === ShopStatus.SUSPENDED
  ) {
    throw new ForbiddenError(
      'Cửa hàng đang bị tạm ngưng hoạt động nên không thể chỉnh sửa',
    )
  }

  const requiresReapproval =
    actor?.role === UserRole.PARTNER &&
    existing.status === ShopStatus.ACTIVE &&
    !existing.allowDelivery &&
    input.allowDelivery === true

  return shopRepo.updateShop(id, {
    ...(input.name !== undefined ? { name: input.name } : {}),
    ...(nextSlug !== undefined ? { slug: nextSlug } : {}),
    ...(input.allowDelivery !== undefined ? { allowDelivery: input.allowDelivery } : {}),
    ...(requiresReapproval ? { status: ShopStatus.PENDING } : {}),
    ...(input.phoneNumber !== undefined ? { phoneNumber: input.phoneNumber } : {}),
    ...(province !== undefined ? { province } : {}),
    ...(district !== undefined ? { district } : {}),
    ...(input.fullAddress !== undefined ? { fullAddress: input.fullAddress } : {}),
    ...(input.latitude !== undefined ? { latitude: input.latitude } : {}),
    ...(input.longitude !== undefined ? { longitude: input.longitude } : {}),
    ...(input.openTime !== undefined ? { openTime: effectiveOpenTime } : {}),
    ...(input.closeTime !== undefined ? { closeTime: effectiveCloseTime } : {}),
    ...(input.logoUrl !== undefined ? { logoUrl: input.logoUrl } : {}),
    ...(input.seoMetadata !== undefined
      ? { seoMetadata: input.seoMetadata as Prisma.InputJsonObject }
      : {}),
  })
}

export async function updateShopStatus(
  id: number,
  input: UpdateShopStatusBodyInput,
  adminId: number,
  req: Request,
) {
  const { previousStatus, ownerId, updated, promotedCount } =
    await prisma.$transaction(async (tx) => {
      const existing = await shopRepo.findShopById(id, tx)
      if (!existing) {
        throw new NotFoundError('Cửa hàng không tồn tại')
      }
      const updatedShop = await shopRepo.updateShop(id, { status: input.status }, tx)
      let promoted = 0
      if (input.status === ShopStatus.ACTIVE) {
        promoted = await shopRepo.promoteUserToPartnerInTx(existing.ownerId, tx)
      }
      return {
        previousStatus: existing.status,
        ownerId: existing.ownerId,
        updated: updatedShop,
        promotedCount: promoted,
      }
    })

  if (promotedCount > 0) {
    disconnectUserSockets(ownerId)
  }

  const actionType =
    input.status === ShopStatus.ACTIVE
      ? SecurityActionType.APPROVE_SHOP
      : SecurityActionType.SUSPEND_SHOP

  await recordSecurityAuditLog({
    req,
    actionType,
    targetEntity: 'Shop',
    targetId: id,
    details: `[ADMIN_SHOP_STATUS] Admin #${adminId} changed Shop #${id} status from ${previousStatus} to ${input.status}${input.reason ? ` (${input.reason})` : ''}`,
    severity:
      input.status === ShopStatus.SUSPENDED
        ? SeverityLevel.WARNING
        : SeverityLevel.INFO,
    userId: adminId,
  })

  return updated
}

export async function updateShopCommission(
  id: number,
  commissionRate: number,
  adminId?: number,
  req?: Request,
) {
  const existing = await shopRepo.findShopById(id)
  if (!existing) {
    throw new NotFoundError('Cửa hàng không tồn tại')
  }

  const updated = await shopRepo.updateShop(id, { commissionRate })

  if (req && adminId !== undefined) {
    await recordSecurityAuditLog({
      req,
      actionType: SecurityActionType.UPDATE_COMMISSION,
      targetEntity: 'Shop',
      targetId: id,
      details: `[ADMIN_UPDATE_COMMISSION] Admin #${adminId} updated Shop #${id} commissionRate: ${existing.commissionRate.toString()}% -> ${commissionRate}%`,
      severity: SeverityLevel.WARNING,
      userId: adminId,
    })
  }

  return updated
}

/**
 * Cross-module hook (gọi từ booking-o2o/venue khi Partner tạo Venue có bật quầy dịch vụ):
 * Tự tạo Shop gắn ownerId nếu Partner chưa có Shop, copy địa chỉ & tọa độ từ Venue một lần.
 */
export async function ensurePartnerShopInTx(
  tx: Prisma.TransactionClient,
  params: EnsurePartnerShopParams,
) {
  const existing = await shopRepo.findShopByOwnerId(params.ownerId, tx)
  if (existing) {
    return existing
  }

  const baseName = `Quầy dịch vụ ${params.venueName}`.slice(0, 200)
  const rawSlug = toSlug(baseName) || `shop-${params.ownerId}`
  const existingSlug = await shopRepo.findShopSlugOwner(rawSlug, tx)
  const uniqueSlug = existingSlug
    ? `${rawSlug}-${randomBytes(2).toString('hex')}`
    : rawSlug

  return shopRepo.createShop(
    {
      ownerId: params.ownerId,
      name: baseName,
      slug: uniqueSlug,
      commissionRate: DEFAULT_COMMISSION_PERCENT,
      allowDelivery: false,
      phoneNumber: params.phoneNumber,
      province: normalizeLocationName(params.province),
      district: normalizeLocationName(params.district),
      fullAddress: params.fullAddress,
      latitude: Number(params.latitude),
      longitude: Number(params.longitude),
      openTime: params.openTime,
      closeTime: params.closeTime,
      logoUrl: params.logoUrl || DEFAULT_SHOP_LOGO_URL,
      seoMetadata: {},
      status: params.initialStatus ?? ShopStatus.PENDING,
    },
    tx,
  )
}
