import { randomBytes } from 'node:crypto'
import type { Request } from 'express'
import {
  Prisma,
  SecurityActionType,
  SeverityLevel,
  ShopStatus,
  UserRole,
  VenueStatus,
} from '@/generated/prisma/client'
import { prisma } from '@/database/prisma'
import { BOOKING_CONSTANTS } from '@/common/constants'
import {
  isValidVietnamProvince,
  normalizeLocationName,
} from '@/common/constants/districts'
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from '@/common/errors'
import { toSlug } from '@/common/helpers'
import { recordSecurityAuditLog } from '@/middlewares/interceptors/audit-log.interceptor'
import { ensurePartnerShopInTx } from '@/modules/marketplace/shop/shop.service'
import * as venueRepo from './venue.repo'
import type {
  AdminVenueStatusBodyInput,
  CreateVenueBodyInput,
  ListMyVenuesQueryInput,
  ListVenuesQueryInput,
  UpdateVenueBodyInput,
} from './venue.schema'

const DEFAULT_COMMISSION_PERCENT = BOOKING_CONSTANTS.DEFAULT_COMMISSION_RATE * 100

export interface VenueActor {
  userId: number
  role: UserRole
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

function assertValidProvince(province: string): string {
  const normalized = normalizeLocationName(province)
  if (!isValidVietnamProvince(normalized)) {
    throw new BadRequestError(`Tỉnh/Thành phố "${province}" không hợp lệ`)
  }
  return normalized
}

async function resolveSlugForCreate(
  name: string,
  customSlug?: string,
  db?: Prisma.TransactionClient,
): Promise<string> {
  if (customSlug) {
    const existing = await venueRepo.findSlugOwner(customSlug, db)
    if (existing) {
      throw new ConflictError(`Slug "${customSlug}" đã tồn tại`)
    }
    return customSlug
  }

  const baseSlug = toSlug(name)
  if (!baseSlug) {
    throw new BadRequestError('Không thể tạo slug hợp lệ từ tên cụm sân')
  }

  const existing = await venueRepo.findSlugOwner(baseSlug, db)
  if (!existing) {
    return baseSlug
  }

  const truncated = baseSlug.slice(0, 215)
  return `${truncated}-${randomBytes(2).toString('hex')}`
}

export async function listPublicVenues(query: ListVenuesQueryInput, actor?: VenueActor) {
  const province = query.province ? normalizeLocationName(query.province) : undefined
  const district = query.district ? normalizeLocationName(query.district) : undefined
  const skip = (query.page - 1) * query.limit

  if (query.lat !== undefined && query.lng !== undefined) {
    const bbox = computeBoundingBox(query.lat, query.lng, query.radiusMeters)
    const nearbyRows = await venueRepo.searchVenuesNearby({
      lat: query.lat,
      lng: query.lng,
      ...bbox,
      radiusMeters: query.radiusMeters,
      province,
      district,
      sportType: query.sportType,
      search: query.search,
    })

    const totalItems = nearbyRows.length
    const pageRows = nearbyRows.slice(skip, skip + query.limit)

    if (pageRows.length === 0) {
      return {
        items: [],
        pagination: { page: query.page, limit: query.limit, totalItems },
      }
    }

    const venues = await venueRepo.findVenuesByIds(pageRows.map((row) => row.id))
    const venueMap = new Map(venues.map((v) => [v.id, v]))

    const orderedItems = pageRows
      .map((row) => {
        const venue = venueMap.get(row.id)
        if (!venue) return null
        const distanceMeters = Math.round(row.distanceMeters)
        return {
          ...venue,
          distanceMeters,
          distanceKm: Math.round((distanceMeters / 1000) * 100) / 100,
        }
      })
      .filter((item): item is NonNullable<typeof item> => item !== null)

    return {
      items: orderedItems,
      pagination: { page: query.page, limit: query.limit, totalItems },
    }
  }

  const isAdminView = actor?.role === UserRole.ADMIN && query.includeAll === true
  const { totalItems, items } = await venueRepo.searchVenues(
    {
      province,
      district,
      sportType: query.sportType,
      search: query.search,
      status: isAdminView ? query.status : undefined,
      onlyActive: !isAdminView,
    },
    skip,
    query.limit,
  )

  return {
    items,
    pagination: { page: query.page, limit: query.limit, totalItems },
  }
}

export async function getVenueBySlug(slug: string, actor?: VenueActor) {
  const venue = await venueRepo.findVenueBySlug(slug)
  if (!venue) {
    throw new NotFoundError('Cụm sân không tồn tại')
  }

  const isPrivileged =
    actor?.role === UserRole.ADMIN ||
    (actor !== undefined && venue.ownerId === actor.userId)

  if (venue.status !== VenueStatus.ACTIVE && !isPrivileged) {
    throw new NotFoundError('Cụm sân không tồn tại')
  }

  return venue
}

export async function listMyVenues(ownerId: number, query: ListMyVenuesQueryInput) {
  const skip = (query.page - 1) * query.limit
  const { totalItems, items } = await venueRepo.findVenuesByOwner(
    ownerId,
    { status: query.status },
    skip,
    query.limit,
  )

  return {
    items,
    pagination: { page: query.page, limit: query.limit, totalItems },
  }
}

export async function createVenue(input: CreateVenueBodyInput, actor: VenueActor) {
  const province = assertValidProvince(input.province)
  const district = normalizeLocationName(input.district)
  const openTime = parseTimeStringToUtcDate(input.openTime)
  const closeTime = parseTimeStringToUtcDate(input.closeTime)

  if (closeTime <= openTime) {
    throw new BadRequestError('Giờ đóng cửa phải sau giờ mở cửa')
  }

  const payload = {
    ownerId: actor.userId,
    name: input.name,
    description: input.description,
    phoneNumber: input.phoneNumber,
    province,
    district,
    fullAddress: input.fullAddress,
    latitude: input.latitude,
    longitude: input.longitude,
    openTime,
    closeTime,
    amenities: input.amenities as Prisma.InputJsonValue,
    imageUrls: input.imageUrls as Prisma.InputJsonValue,
    commissionRate: DEFAULT_COMMISSION_PERCENT,
    seoMetadata: (input.seoMetadata ?? {}) as Prisma.InputJsonObject,
    status: VenueStatus.PENDING,
  }

  if (input.enableServiceCounter) {
    return prisma.$transaction(async (tx) => {
      const slug = await resolveSlugForCreate(input.name, input.slug, tx)
      const venue = await venueRepo.createVenue({ ...payload, slug }, tx)

      await ensurePartnerShopInTx(tx, {
        ownerId: actor.userId,
        venueName: venue.name,
        phoneNumber: venue.phoneNumber,
        province: venue.province,
        district: venue.district,
        fullAddress: venue.fullAddress,
        latitude: venue.latitude,
        longitude: venue.longitude,
        openTime: venue.openTime,
        closeTime: venue.closeTime,
        logoUrl: input.imageUrls[0] ?? null,
      })

      return venue
    })
  }

  const slug = await resolveSlugForCreate(input.name, input.slug)
  return venueRepo.createVenue({ ...payload, slug })
}

export async function updateVenue(
  venueId: number,
  input: UpdateVenueBodyInput,
  actor: VenueActor,
  req?: Request,
) {
  const existing = await venueRepo.findVenueById(venueId)
  if (!existing) {
    throw new NotFoundError('Cụm sân không tồn tại')
  }

  if (actor.role !== UserRole.ADMIN && existing.ownerId !== actor.userId) {
    if (req) {
      await recordSecurityAuditLog({
        req,
        actionType: SecurityActionType.ABAC_DENIED,
        targetEntity: 'Venue',
        targetId: venueId,
        details: `User #${actor.userId} attempted unauthorized update on Venue #${venueId} owned by User #${existing.ownerId}`,
        severity: SeverityLevel.WARNING,
        userId: actor.userId,
      })
    }
    throw new ForbiddenError('Bạn không sở hữu cụm sân này nên không thể thao tác')
  }

  let nextSlug: string | undefined = input.slug?.trim()
  if (nextSlug && nextSlug !== existing.slug) {
    const duplicated = await venueRepo.findSlugOwner(nextSlug)
    if (duplicated && duplicated.id !== venueId) {
      throw new ConflictError(`Slug "${nextSlug}" đã tồn tại`)
    }
  } else {
    nextSlug = undefined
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

  const updateData: Prisma.VenueUpdateInput = {
    ...(input.name !== undefined ? { name: input.name } : {}),
    ...(nextSlug !== undefined ? { slug: nextSlug } : {}),
    ...(input.description !== undefined ? { description: input.description } : {}),
    ...(input.phoneNumber !== undefined ? { phoneNumber: input.phoneNumber } : {}),
    ...(province !== undefined ? { province } : {}),
    ...(district !== undefined ? { district } : {}),
    ...(input.fullAddress !== undefined ? { fullAddress: input.fullAddress } : {}),
    ...(input.latitude !== undefined ? { latitude: input.latitude } : {}),
    ...(input.longitude !== undefined ? { longitude: input.longitude } : {}),
    ...(input.openTime !== undefined ? { openTime: effectiveOpenTime } : {}),
    ...(input.closeTime !== undefined ? { closeTime: effectiveCloseTime } : {}),
    ...(input.amenities !== undefined
      ? { amenities: input.amenities as Prisma.InputJsonValue }
      : {}),
    ...(input.imageUrls !== undefined
      ? { imageUrls: input.imageUrls as Prisma.InputJsonValue }
      : {}),
    ...(input.seoMetadata !== undefined
      ? { seoMetadata: input.seoMetadata as Prisma.InputJsonObject }
      : {}),
  }

  if (input.enableServiceCounter) {
    return prisma.$transaction(async (tx) => {
      const updated = await venueRepo.updateVenue(venueId, updateData, tx)
      await ensurePartnerShopInTx(tx, {
        ownerId: updated.ownerId,
        venueName: updated.name,
        phoneNumber: updated.phoneNumber,
        province: updated.province,
        district: updated.district,
        fullAddress: updated.fullAddress,
        latitude: updated.latitude,
        longitude: updated.longitude,
        openTime: updated.openTime,
        closeTime: updated.closeTime,
        logoUrl: input.imageUrls?.[0] ?? null,
      })
      return updated
    })
  }

  return venueRepo.updateVenue(venueId, updateData)
}

export async function updateVenueStatusByAdmin(
  venueId: number,
  input: AdminVenueStatusBodyInput,
  adminId: number,
  req: Request,
) {
  const existing = await venueRepo.findVenueById(venueId)
  if (!existing) {
    throw new NotFoundError('Cụm sân không tồn tại')
  }

  const { updated, autoApprovedShopId } = await prisma.$transaction(async (tx) => {
    const updatedVenue = await venueRepo.updateVenueStatus(
      venueId,
      input.status,
      tx,
    )
    let approvedShopId: number | null = null
    if (input.status === VenueStatus.ACTIVE) {
      const pendingCounterShop = await tx.shop.findFirst({
        where: {
          ownerId: existing.ownerId,
          status: ShopStatus.PENDING,
          allowDelivery: false,
        },
        select: { id: true },
      })
      if (pendingCounterShop) {
        await tx.shop.update({
          where: { id: pendingCounterShop.id },
          data: { status: ShopStatus.ACTIVE },
        })
        approvedShopId = pendingCounterShop.id
      }
    }
    return { updated: updatedVenue, autoApprovedShopId: approvedShopId }
  })

  const actionType =
    input.status === VenueStatus.ACTIVE
      ? SecurityActionType.APPROVE_VENUE
      : SecurityActionType.SUSPEND_VENUE

  await recordSecurityAuditLog({
    req,
    actionType,
    targetEntity: 'Venue',
    targetId: venueId,
    details: `Admin #${adminId} changed Venue #${venueId} status from ${existing.status} to ${input.status}${input.reason ? ` (${input.reason})` : ''}`,
    severity:
      input.status === VenueStatus.ACTIVE
        ? SeverityLevel.INFO
        : SeverityLevel.WARNING,
    userId: adminId,
  })
  if (autoApprovedShopId !== null) {
    await recordSecurityAuditLog({
      req,
      actionType: SecurityActionType.APPROVE_SHOP,
      targetEntity: 'Shop',
      targetId: autoApprovedShopId,
      details: `Auto-approved counter Shop #${autoApprovedShopId} alongside Venue #${venueId}`,
      severity: SeverityLevel.INFO,
      userId: adminId,
    })
  }

  return updated
}
