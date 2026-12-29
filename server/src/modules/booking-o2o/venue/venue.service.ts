import { randomBytes } from 'node:crypto'
import type { Request } from 'express'
import {
  Prisma,
  ProductBusinessType,
  SecurityActionType,
  SeverityLevel,
  ShopStatus,
  SportType,
  UserRole,
  VenueStatus,
} from '@/generated/prisma/client'
import { prisma } from '@/database/prisma'
import { getJson, setJsonWithTtl } from '@/database/redis'
import { BOOKING_CONSTANTS } from '@/common/constants'
import {
  normalizeLocationName,
  resolveVietnamProvince,
  VIETNAM_DEFAULT_CENTER,
  VIETNAM_PROVINCES,
} from '@/common/constants/districts'
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from '@/common/errors'
import { extractClientIp, toSlug } from '@/common/helpers'
import { disconnectUserSockets } from '@/common/websocket'
import { recordSecurityAuditLog } from '@/middlewares/interceptors/audit-log.interceptor'
import { ensurePartnerShopInTx } from '@/modules/marketplace/shop/shop.service'
import * as venueRepo from './venue.repo'
import type {
  AdminVenueStatusBodyInput,
  CreateVenueBodyInput,
  ListMyVenuesQueryInput,
  ListVenuesQueryInput,
  MapClustersQueryInput,
  MapMetaQueryInput,
  MapPinsQueryInput,
  MapVenueDetailQueryInput,
  UpdateVenueBodyInput,
} from './venue.schema'

const DEFAULT_COMMISSION_PERCENT = BOOKING_CONSTANTS.DEFAULT_COMMISSION_RATE * 100
const RESERVED_VENUE_SLUGS = new Set(['khu-vuc'])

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
  const resolved = resolveVietnamProvince(province)
  if (!resolved) {
    throw new BadRequestError(`Tỉnh/Thành phố "${province}" không hợp lệ`)
  }
  return resolved
}

async function resolveSlugForCreate(
  name: string,
  customSlug?: string,
  db?: Prisma.TransactionClient,
): Promise<string> {
  if (customSlug) {
    if (RESERVED_VENUE_SLUGS.has(customSlug)) {
      throw new BadRequestError(`Slug "${customSlug}" trùng với đường dẫn hệ thống`)
    }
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
  if (RESERVED_VENUE_SLUGS.has(baseSlug)) {
    return `${baseSlug}-${randomBytes(2).toString('hex')}`
  }

  const existing = await venueRepo.findSlugOwner(baseSlug, db)
  if (!existing) {
    return baseSlug
  }

  const truncated = baseSlug.slice(0, 215)
  return `${truncated}-${randomBytes(2).toString('hex')}`
}

export async function listPublicVenues(query: ListVenuesQueryInput, actor?: VenueActor) {
  const province = query.province
    ? (resolveVietnamProvince(query.province) ?? normalizeLocationName(query.province))
    : undefined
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
    status:
      actor.role === UserRole.ADMIN ? VenueStatus.ACTIVE : VenueStatus.PENDING,
  }

  if (input.enableServiceCounter || actor.role === UserRole.USER) {
    return prisma.$transaction(async (tx) => {
      if (actor.role === UserRole.USER) {
        await venueRepo.lockUserRowInTx(actor.userId, tx)
        const pendingCount = await venueRepo.countPendingVenuesByOwnerInTx(
          actor.userId,
          tx,
        )
        if (pendingCount > 0) {
          throw new ConflictError(
            'Bạn đang có một hồ sơ cụm sân chờ duyệt. Vui lòng đợi Quản trị viên thẩm định.',
          )
        }
      }

      const slug = await resolveSlugForCreate(input.name, input.slug, tx)
      const venue = await venueRepo.createVenue({ ...payload, slug }, tx)

      if (input.enableServiceCounter) {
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
          initialStatus:
            payload.status === VenueStatus.ACTIVE
              ? ShopStatus.ACTIVE
              : ShopStatus.PENDING,
        })
      }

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

  if (
    actor.role === UserRole.PARTNER &&
    (existing.status === VenueStatus.SUSPENDED ||
      existing.status === VenueStatus.REJECTED)
  ) {
    throw new ForbiddenError(
      'Cụm sân đang bị tạm ngưng hoặc bị từ chối nên không thể chỉnh sửa',
    )
  }

  let nextSlug: string | undefined = input.slug?.trim()
  if (nextSlug && RESERVED_VENUE_SLUGS.has(nextSlug)) {
    throw new BadRequestError(`Slug "${nextSlug}" trùng với đường dẫn hệ thống`)
  }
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

  const shouldSyncPendingCounterName =
    input.name !== undefined &&
    input.name !== existing.name &&
    existing.status === VenueStatus.PENDING

  if (input.enableServiceCounter || shouldSyncPendingCounterName) {
    return prisma.$transaction(async (tx) => {
      const updated = await venueRepo.updateVenue(venueId, updateData, tx)
      if (shouldSyncPendingCounterName) {
        const pendingCounter = await venueRepo.findPendingCounterShopByOwner(
          existing.ownerId,
          tx,
          existing.name,
        )
        if (pendingCounter) {
          await venueRepo.renameShopInTx(
            pendingCounter.id,
            `Quầy dịch vụ ${updated.name}`.slice(0, 200),
            tx,
          )
        }
      }
      if (input.enableServiceCounter) {
        const existingLogo = extractThumbnailUrl(updated.imageUrls)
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
          logoUrl: input.imageUrls?.[0] ?? existingLogo,
          initialStatus:
            updated.status === VenueStatus.ACTIVE
              ? ShopStatus.ACTIVE
              : ShopStatus.PENDING,
        })
      }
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
  const { previousStatus, ownerId, updated, autoApprovedShopId, promotedCount } =
    await prisma.$transaction(async (tx) => {
      const existing = await venueRepo.findVenueById(venueId, tx)
      if (!existing) {
        throw new NotFoundError('Cụm sân không tồn tại')
      }
      const updatedVenue = await venueRepo.updateVenueStatus(
        venueId,
        input.status,
        tx,
      )
      let approvedShopId: number | null = null
      let promoted = 0
      if (input.status === VenueStatus.ACTIVE) {
        promoted = await venueRepo.promoteUserToPartnerInTx(existing.ownerId, tx)
        const pendingCounterShop = await venueRepo.findPendingCounterShopByOwner(
          existing.ownerId,
          tx,
          existing.name,
        )
        if (pendingCounterShop) {
          await venueRepo.activateShopInTx(pendingCounterShop.id, tx)
          approvedShopId = pendingCounterShop.id
        }
      }
      return {
        previousStatus: existing.status,
        ownerId: existing.ownerId,
        updated: updatedVenue,
        autoApprovedShopId: approvedShopId,
        promotedCount: promoted,
      }
    })

  if (promotedCount > 0) {
    disconnectUserSockets(ownerId)
  }

  const actionType =
    input.status === VenueStatus.ACTIVE
      ? SecurityActionType.APPROVE_VENUE
      : SecurityActionType.SUSPEND_VENUE

  await recordSecurityAuditLog({
    req,
    actionType,
    targetEntity: 'Venue',
    targetId: venueId,
    details: `[ADMIN_VENUE_STATUS] Admin #${adminId} changed Venue #${venueId} status from ${previousStatus} to ${input.status}${input.reason ? ` (${input.reason})` : ''}`,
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
      details: `[ADMIN_AUTO_APPROVE_SHOP] Auto-approved counter Shop #${autoApprovedShopId} alongside Venue #${venueId}`,
      severity: SeverityLevel.INFO,
      userId: adminId,
    })
  }

  return updated
}

const VN_OFFSET_MS = 7 * 60 * 60 * 1000

function formatTimeUtcToHHmm(dt: Date): string {
  const hh = String(dt.getUTCHours()).padStart(2, '0')
  const mm = String(dt.getUTCMinutes()).padStart(2, '0')
  return `${hh}:${mm}`
}

function isVenueOpenNow(openTime: Date, closeTime: Date, now: Date): boolean {
  const vnNow = new Date(now.getTime() + VN_OFFSET_MS)
  const nowMinutes = vnNow.getUTCHours() * 60 + vnNow.getUTCMinutes()
  const openMinutes = openTime.getUTCHours() * 60 + openTime.getUTCMinutes()
  const closeMinutes = closeTime.getUTCHours() * 60 + closeTime.getUTCMinutes()
  return nowMinutes >= openMinutes && nowMinutes < closeMinutes
}

function extractThumbnailUrl(imageUrls: Prisma.JsonValue): string | null {
  if (!Array.isArray(imageUrls)) return null
  const first = imageUrls.find(
    (item) => typeof item === 'string' && item.trim().length > 0,
  )
  return typeof first === 'string' ? first : null
}

function calculateDistanceMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
): number {
  const R = 6_371_000
  const toRad = (deg: number) => (deg * Math.PI) / 180
  const dLat = toRad(lat2 - lat1)
  const dLng = toRad(lng2 - lng1)
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2)
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(Math.max(0, 1 - a)))
  return R * c
}

function intersectBounds(
  viewport?: { minLat: number; maxLat: number; minLng: number; maxLng: number },
  radius?: { minLat: number; maxLat: number; minLng: number; maxLng: number },
):
  | { empty: true }
  | {
      empty: false
      minLat?: number
      maxLat?: number
      minLng?: number
      maxLng?: number
    } {
  if (!viewport && !radius) {
    return { empty: false }
  }
  const minLat =
    viewport && radius
      ? Math.max(viewport.minLat, radius.minLat)
      : (viewport ?? radius)!.minLat
  const maxLat =
    viewport && radius
      ? Math.min(viewport.maxLat, radius.maxLat)
      : (viewport ?? radius)!.maxLat
  const minLng =
    viewport && radius
      ? Math.max(viewport.minLng, radius.minLng)
      : (viewport ?? radius)!.minLng
  const maxLng =
    viewport && radius
      ? Math.min(viewport.maxLng, radius.maxLng)
      : (viewport ?? radius)!.maxLng

  if (minLat > maxLat || minLng > maxLng) {
    return { empty: true }
  }
  return { empty: false, minLat, maxLat, minLng, maxLng }
}

const MAP_CACHE_TTL_SECONDS = 30

export async function getMapMeta(query: MapMetaQueryInput) {
  const province = query.province
    ? assertValidProvince(query.province)
    : undefined
  const cacheKey = `map:meta:${province ?? 'ALL'}:${query.sportType ?? 'ALL'}`
  try {
    const cached = await getJson<{
      defaultCenter: typeof VIETNAM_DEFAULT_CENTER
      totalActiveVenues: number
      totalNationwide: number
      totalInSelectedProvince: number
      provinces: Array<{
        slug: string
        name: string
        lat: number
        lng: number
        venueCount: number
      }>
      sports: Array<{ sportType: SportType; venueCount: number }>
    }>(cacheKey)
    if (cached?.data) return cached.data
  } catch {
    // Redis unavailable; fall back to DB query
  }

  const {
    totalActiveVenues,
    totalNationwide,
    totalInSelectedProvince,
    provinceRows,
    sportRows,
  } = await venueRepo.findMapMetaCounts({
    province,
    sportType: query.sportType,
  })

  const provinceCountMap = new Map<string, number>()
  for (const row of provinceRows) {
    const canonical = resolveVietnamProvince(row.province) ?? row.province
    const key = canonical.toLowerCase()
    provinceCountMap.set(key, (provinceCountMap.get(key) ?? 0) + row.count)
  }
  const provinces = VIETNAM_PROVINCES.map((p) => ({
    slug: p.slug,
    name: p.name,
    lat: p.lat,
    lng: p.lng,
    venueCount: provinceCountMap.get(p.name.toLowerCase()) ?? 0,
  })).sort((a, b) => b.venueCount - a.venueCount)

  const sportCountMap = new Map(
    sportRows.map((row) => [row.sportType, row.count]),
  )
  const sports = Object.values(SportType)
    .map((sportType) => ({
      sportType,
      venueCount: sportCountMap.get(sportType) ?? 0,
    }))
    .sort((a, b) => b.venueCount - a.venueCount)

  const result = {
    defaultCenter: VIETNAM_DEFAULT_CENTER,
    totalActiveVenues,
    totalNationwide,
    totalInSelectedProvince,
    provinces,
    sports,
  }
  await setJsonWithTtl(cacheKey, result, MAP_CACHE_TTL_SECONDS).catch(() => {})
  return result
}

function isSlotInPastVn(
  dateIso: string,
  startTime: string,
  now: Date,
): boolean {
  const [y, m, d] = dateIso.split('-').map(Number)
  const [hh, mm] = startTime.split(':').map(Number)
  const slotStartUtcMs =
    Date.UTC(y, m - 1, d, hh ?? 0, mm ?? 0, 0) - 7 * 60 * 60 * 1000
  return slotStartUtcMs <= now.getTime()
}

export async function listMapVenuePins(
  query: MapPinsQueryInput,
  now: Date = new Date(),
) {
  const province = query.province
    ? assertValidProvince(query.province)
    : undefined
  const district = query.district
    ? normalizeLocationName(query.district)
    : undefined

  const hasGps = query.lat !== undefined && query.lng !== undefined
  const effectiveSortBy = query.sortBy ?? (hasGps ? 'distance' : 'most_courts')

  if (
    query.date &&
    query.startTime &&
    isSlotInPastVn(query.date, query.startTime, now)
  ) {
    return {
      total: 0,
      page: query.page,
      limit: query.limit,
      totalPages: 1,
      sortBy: effectiveSortBy,
      items: [],
    }
  }

  const viewportBounds =
    query.swLat !== undefined &&
    query.swLng !== undefined &&
    query.neLat !== undefined &&
    query.neLng !== undefined
      ? {
          minLat: query.swLat,
          maxLat: query.neLat,
          minLng: query.swLng,
          maxLng: query.neLng,
        }
      : undefined
  const radiusBounds =
    hasGps && query.radiusMeters !== undefined
      ? computeBoundingBox(query.lat!, query.lng!, query.radiusMeters)
      : undefined

  const effectiveBounds = intersectBounds(viewportBounds, radiusBounds)
  if (effectiveBounds.empty) {
    return {
      total: 0,
      page: query.page,
      limit: query.limit,
      totalPages: 1,
      sortBy: effectiveSortBy,
      items: [],
    }
  }

  const bookingDate = query.date
    ? new Date(`${query.date}T00:00:00.000Z`)
    : undefined
  const slotStartTime = query.startTime
    ? parseTimeStringToUtcDate(query.startTime)
    : undefined
  const slotEndTime = query.endTime
    ? parseTimeStringToUtcDate(query.endTime)
    : undefined

  const candidates = await venueRepo.findMapVenuePinCandidates({
    minLat: effectiveBounds.minLat,
    maxLat: effectiveBounds.maxLat,
    minLng: effectiveBounds.minLng,
    maxLng: effectiveBounds.maxLng,
    province,
    district,
    sportType: query.sportType,
    surfaceType: query.surfaceType,
    search: query.search,
    hasProducts: query.hasProducts,
    bookingDate,
    slotStartTime,
    slotEndTime,
    now,
  })

  const requiredAmenities = (query.amenities ?? []).map((a) => a.toLowerCase())
  const normalizedSurface = query.surfaceType?.trim().toLowerCase()

  const evaluated = candidates
    .map((candidate) => {
      if (requiredAmenities.length > 0) {
        const venueAmenities = Array.isArray(candidate.amenities)
          ? candidate.amenities
              .filter((item): item is string => typeof item === 'string')
              .map((item) => item.trim().toLowerCase())
          : []
        const hasAllAmenities = requiredAmenities.every((reqAmenity) =>
          venueAmenities.some((va) => va.includes(reqAmenity)),
        )
        if (!hasAllAmenities) {
          return null
        }
      }

      const venueLat = Number(candidate.latitude)
      const venueLng = Number(candidate.longitude)
      const rawDistanceMeters = hasGps
        ? calculateDistanceMeters(query.lat!, query.lng!, venueLat, venueLng)
        : null

      if (
        rawDistanceMeters !== null &&
        query.radiusMeters !== undefined &&
        rawDistanceMeters > query.radiusMeters
      ) {
        return null
      }

      const openNow = isVenueOpenNow(
        candidate.openTime,
        candidate.closeTime,
        now,
      )
      if (query.isOpenNow === true && !openNow) {
        return null
      }
      if (query.isOpenNow === false && openNow) {
        return null
      }

      const allSportTypes = Array.from(
        new Set(candidate.courts.map((c) => c.sportType)),
      )
      const matchingCourts = candidate.courts.filter((c) => {
        if (query.sportType && c.sportType !== query.sportType) return false
        if (normalizedSurface) {
          const matchSurface = c.surfaceType
            .toLowerCase()
            .includes(normalizedSurface)
          const matchName = c.name.toLowerCase().includes(normalizedSurface)
          if (!matchSurface && !matchName) return false
        }
        return true
      })
      if (matchingCourts.length === 0) {
        return null
      }

      let minPricePerHour: bigint | null = null
      for (const court of matchingCourts) {
        if (
          minPricePerHour === null ||
          court.basePricePerHour < minPricePerHour
        ) {
          minPricePerHour = court.basePricePerHour
        }
      }

      return {
        id: candidate.id,
        openNow,
        averageRating: Number(candidate.averageRating),
        reviewCount: candidate.reviewCount,
        courtCount: matchingCourts.length,
        totalCourtCount: candidate._count?.courts ?? candidate.courts.length,
        sportTypes: allSportTypes,
        minPricePerHour,
        rawDistanceMeters,
      }
    })
    .filter((entry): entry is NonNullable<typeof entry> => entry !== null)

  evaluated.sort((a, b) => {
    if (effectiveSortBy === 'distance' && hasGps) {
      const distDiff = (a.rawDistanceMeters ?? Infinity) - (b.rawDistanceMeters ?? Infinity)
      if (distDiff !== 0) return distDiff
      return b.courtCount - a.courtCount || b.id - a.id
    }
    if (effectiveSortBy === 'rating') {
      if (b.averageRating !== a.averageRating) {
        return b.averageRating - a.averageRating
      }
      if (b.reviewCount !== a.reviewCount) {
        return b.reviewCount - a.reviewCount
      }
      return b.courtCount - a.courtCount || b.id - a.id
    }
    if (effectiveSortBy === 'price_asc') {
      if (a.minPricePerHour === null && b.minPricePerHour !== null) return 1
      if (a.minPricePerHour !== null && b.minPricePerHour === null) return -1
      if (
        a.minPricePerHour !== null &&
        b.minPricePerHour !== null &&
        a.minPricePerHour !== b.minPricePerHour
      ) {
        return a.minPricePerHour < b.minPricePerHour ? -1 : 1
      }
      return b.courtCount - a.courtCount || b.id - a.id
    }
    if (b.courtCount !== a.courtCount) return b.courtCount - a.courtCount
    if (b.averageRating !== a.averageRating) {
      return b.averageRating - a.averageRating
    }
    return b.id - a.id
  })

  const total = evaluated.length
  const totalPages = Math.ceil(total / query.limit) || 1
  const skip = (query.page - 1) * query.limit
  const pageEntries = evaluated.slice(skip, skip + query.limit)

  if (pageEntries.length === 0) {
    return {
      total,
      page: query.page,
      limit: query.limit,
      totalPages,
      sortBy: effectiveSortBy,
      items: [],
    }
  }

  const venues = await venueRepo.findMapVenuesByIds(
    pageEntries.map((entry) => entry.id),
  )
  const venueMap = new Map(venues.map((v) => [v.id, v]))

  const items = pageEntries
    .map((entry) => {
      const venue = venueMap.get(entry.id)
      if (!venue) return null

      const distanceMeters =
        entry.rawDistanceMeters !== null
          ? Math.round(entry.rawDistanceMeters)
          : null
      const distanceKm =
        distanceMeters !== null
          ? Math.round((distanceMeters / 1000) * 100) / 100
          : null

      return {
        id: venue.id,
        name: venue.name,
        slug: venue.slug,
        phoneNumber: venue.phoneNumber,
        province: venue.province,
        district: venue.district,
        fullAddress: venue.fullAddress,
        latitude: Number(venue.latitude),
        longitude: Number(venue.longitude),
        openTime: formatTimeUtcToHHmm(venue.openTime),
        closeTime: formatTimeUtcToHHmm(venue.closeTime),
        isOpenNow: entry.openNow,
        thumbnailUrl: extractThumbnailUrl(venue.imageUrls),
        averageRating: entry.averageRating,
        reviewCount: entry.reviewCount,
        courtCount: entry.courtCount,
        totalCourtCount: entry.totalCourtCount,
        sportTypes: entry.sportTypes,
        minPricePerHour: entry.minPricePerHour,
        venueProductCount: venue._count.venueProducts,
        distanceMeters,
        distanceKm,
      }
    })
    .filter((item): item is NonNullable<typeof item> => item !== null)

  return {
    total,
    page: query.page,
    limit: query.limit,
    totalPages,
    sortBy: effectiveSortBy,
    items,
  }
}

export async function getMapVenueDetail(
  venueId: number,
  query: MapVenueDetailQueryInput,
  now: Date = new Date(),
) {
  const venue = await venueRepo.findMapVenueDetailById(venueId)
  if (!venue) {
    throw new NotFoundError('Cụm sân không tồn tại hoặc chưa hoạt động')
  }

  const venueLat = Number(venue.latitude)
  const venueLng = Number(venue.longitude)
  const rawDistanceMeters =
    query.lat !== undefined && query.lng !== undefined
      ? calculateDistanceMeters(query.lat, query.lng, venueLat, venueLng)
      : null
  const distanceMeters =
    rawDistanceMeters !== null ? Math.round(rawDistanceMeters) : null
  const distanceKm =
    distanceMeters !== null
      ? Math.round((distanceMeters / 1000) * 100) / 100
      : null

  const products = venue.venueProducts.map((vp) => {
    const effectiveSalePrice = vp.venueSalePrice ?? vp.product.salePrice
    const canBuyAtVenue =
      vp.product.businessType !== ProductBusinessType.RENTAL_ONLY &&
      vp.venueStockQty > 0 &&
      effectiveSalePrice > 0n
    const canRentAtVenue =
      vp.product.businessType !== ProductBusinessType.SALE_ONLY &&
      vp.rentalStockQty > 0 &&
      vp.rentalPricePerSlot !== null &&
      vp.rentalPricePerSlot > 0n

    return {
      venueProductId: vp.id,
      productId: vp.product.id,
      shopId: vp.product.shop.id,
      shopName: vp.product.shop.name,
      shopSlug: vp.product.shop.slug,
      category: vp.product.category,
      name: vp.product.name,
      slug: vp.product.slug,
      brandName: vp.product.brandName,
      sportType: vp.product.sportType,
      specs: vp.product.specs,
      businessType: vp.product.businessType,
      thumbnailUrl: vp.product.thumbnailUrl,
      averageRating: Number(vp.product.averageRating),
      reviewCount: vp.product.reviewCount,
      venueStockQty: vp.venueStockQty,
      rentalStockQty: vp.rentalStockQty,
      baseSalePrice: vp.product.salePrice,
      venueSalePrice: vp.venueSalePrice,
      effectiveSalePrice,
      rentalPricePerSlot: vp.rentalPricePerSlot,
      canBuyAtVenue,
      canRentAtVenue,
    }
  })

  return {
    id: venue.id,
    name: venue.name,
    slug: venue.slug,
    description: venue.description,
    phoneNumber: venue.phoneNumber,
    province: venue.province,
    district: venue.district,
    fullAddress: venue.fullAddress,
    latitude: venueLat,
    longitude: venueLng,
    googleMapsUrl: `https://www.google.com/maps/dir/?api=1&destination=${venueLat},${venueLng}`,
    openTime: formatTimeUtcToHHmm(venue.openTime),
    closeTime: formatTimeUtcToHHmm(venue.closeTime),
    isOpenNow: isVenueOpenNow(venue.openTime, venue.closeTime, now),
    amenities: venue.amenities,
    imageUrls: venue.imageUrls,
    averageRating: Number(venue.averageRating),
    reviewCount: venue.reviewCount,
    distanceMeters,
    distanceKm,
    owner: venue.owner,
    courts: venue.courts,
    products,
    productSummary: {
      total: products.length,
      buyableCount: products.filter((p) => p.canBuyAtVenue).length,
      rentableCount: products.filter((p) => p.canRentAtVenue).length,
    },
  }
}

function getClusterCellSizeDegrees(zoom: number): number {
  if (zoom <= 6) return 1.6
  if (zoom <= 8) return 0.55
  if (zoom <= 10) return 0.18
  if (zoom <= 12) return 0.05
  return 0.015
}

export async function getMapVenueClusters(
  query: MapClustersQueryInput,
  now: Date = new Date(),
) {
  const province = query.province
    ? assertValidProvince(query.province)
    : undefined
  const district = query.district
    ? normalizeLocationName(query.district)
    : undefined

  const hasGps = query.lat !== undefined && query.lng !== undefined
  if (
    query.date &&
    query.startTime &&
    isSlotInPastVn(query.date, query.startTime, now)
  ) {
    return {
      zoom: query.zoom,
      totalVenues: 0,
      nodes: [],
    }
  }
  const viewportBounds =
    query.swLat !== undefined &&
    query.swLng !== undefined &&
    query.neLat !== undefined &&
    query.neLng !== undefined
      ? {
          minLat: query.swLat,
          maxLat: query.neLat,
          minLng: query.swLng,
          maxLng: query.neLng,
        }
      : undefined
  const radiusBounds =
    hasGps && query.radiusMeters !== undefined
      ? computeBoundingBox(query.lat!, query.lng!, query.radiusMeters)
      : undefined

  const effectiveBounds = intersectBounds(viewportBounds, radiusBounds)
  if (effectiveBounds.empty) {
    return {
      zoom: query.zoom,
      totalVenues: 0,
      nodes: [],
    }
  }

  const bookingDate = query.date
    ? new Date(`${query.date}T00:00:00.000Z`)
    : undefined
  const slotStartTime = query.startTime
    ? parseTimeStringToUtcDate(query.startTime)
    : undefined
  const slotEndTime = query.endTime
    ? parseTimeStringToUtcDate(query.endTime)
    : undefined

  const candidates = await venueRepo.findMapVenuePinCandidates({
    minLat: effectiveBounds.minLat,
    maxLat: effectiveBounds.maxLat,
    minLng: effectiveBounds.minLng,
    maxLng: effectiveBounds.maxLng,
    province,
    district,
    sportType: query.sportType,
    surfaceType: query.surfaceType,
    search: query.search,
    hasProducts: query.hasProducts,
    bookingDate,
    slotStartTime,
    slotEndTime,
    now,
  })

  const requiredAmenities = (query.amenities ?? []).map((a) => a.toLowerCase())
  const normalizedSurface = query.surfaceType?.trim().toLowerCase()

  const filtered = candidates
    .map((candidate) => {
      if (hasGps && query.radiusMeters !== undefined) {
        const dist = calculateDistanceMeters(
          query.lat!,
          query.lng!,
          Number(candidate.latitude),
          Number(candidate.longitude),
        )
        if (dist > query.radiusMeters) {
          return null
        }
      }
      if (requiredAmenities.length > 0) {
        const venueAmenities = Array.isArray(candidate.amenities)
          ? candidate.amenities
              .filter((item): item is string => typeof item === 'string')
              .map((item) => item.trim().toLowerCase())
          : []
        const hasAllAmenities = requiredAmenities.every((reqAmenity) =>
          venueAmenities.some((va) => va.includes(reqAmenity)),
        )
        if (!hasAllAmenities) return null
      }

      const openNow = isVenueOpenNow(candidate.openTime, candidate.closeTime, now)
      if (query.isOpenNow === true && !openNow) return null
      if (query.isOpenNow === false && openNow) return null

      const matchingCourts = candidate.courts.filter((c) => {
        if (query.sportType && c.sportType !== query.sportType) return false
        if (normalizedSurface) {
          const matchSurface = c.surfaceType
            .toLowerCase()
            .includes(normalizedSurface)
          const matchName = c.name.toLowerCase().includes(normalizedSurface)
          if (!matchSurface && !matchName) return false
        }
        return true
      })
      if (matchingCourts.length === 0) return null

      let minPricePerHour: bigint | null = null
      for (const court of matchingCourts) {
        if (minPricePerHour === null || court.basePricePerHour < minPricePerHour) {
          minPricePerHour = court.basePricePerHour
        }
      }

      return {
        id: candidate.id,
        name: candidate.name,
        slug: candidate.slug,
        lat: Number(candidate.latitude),
        lng: Number(candidate.longitude),
        courtCount: matchingCourts.length,
        sportTypes: Array.from(new Set(candidate.courts.map((c) => c.sportType))),
        minPricePerHour,
        isOpenNow: openNow,
      }
    })
    .filter((entry): entry is NonNullable<typeof entry> => entry !== null)

  if (query.zoom >= 14) {
    return {
      zoom: query.zoom,
      totalVenues: filtered.length,
      nodes: filtered.map((v) => ({
        kind: 'venue' as const,
        id: `venue-${v.id}`,
        venueId: v.id,
        name: v.name,
        slug: v.slug,
        lat: v.lat,
        lng: v.lng,
        count: 1,
        courtCount: v.courtCount,
        sportTypes: v.sportTypes,
        minPricePerHour: v.minPricePerHour,
        isOpenNow: v.isOpenNow,
      })),
    }
  }

  const cellDeg = getClusterCellSizeDegrees(query.zoom)
  const buckets = new Map<string, typeof filtered>()
  for (const item of filtered) {
    const gx = Math.floor(item.lat / cellDeg)
    const gy = Math.floor(item.lng / cellDeg)
    const key = `${gx}:${gy}`
    const list = buckets.get(key)
    if (list) {
      list.push(item)
    } else {
      buckets.set(key, [item])
    }
  }

  const nodes = Array.from(buckets.entries()).map(([key, items]) => {
    if (items.length === 1) {
      const v = items[0]
      return {
        kind: 'venue' as const,
        id: `venue-${v.id}`,
        venueId: v.id,
        name: v.name,
        slug: v.slug,
        lat: v.lat,
        lng: v.lng,
        count: 1,
        courtCount: v.courtCount,
        sportTypes: v.sportTypes,
        minPricePerHour: v.minPricePerHour,
        isOpenNow: v.isOpenNow,
      }
    }

    let sumLat = 0
    let sumLng = 0
    let minLat = 90
    let maxLat = -90
    let minLng = 180
    let maxLng = -180
    let totalCourts = 0

    for (const v of items) {
      sumLat += v.lat
      sumLng += v.lng
      if (v.lat < minLat) minLat = v.lat
      if (v.lat > maxLat) maxLat = v.lat
      if (v.lng < minLng) minLng = v.lng
      if (v.lng > maxLng) maxLng = v.lng
      totalCourts += v.courtCount
    }

    return {
      kind: 'cluster' as const,
      id: `cluster-${key}`,
      lat: Number((sumLat / items.length).toFixed(6)),
      lng: Number((sumLng / items.length).toFixed(6)),
      count: items.length,
      totalCourts,
      bounds: {
        swLat: minLat,
        swLng: minLng,
        neLat: maxLat,
        neLng: maxLng,
      },
    }
  })

  return {
    zoom: query.zoom,
    totalVenues: filtered.length,
    nodes,
  }
}

function isPrivateOrLocalIp(rawIp: string): boolean {
  const ip = rawIp.trim().toLowerCase()
  if (!ip || ip === '::1' || ip === '::' || ip === '0.0.0.0') return true
  if (
    ip.startsWith('127.') ||
    ip.startsWith('10.') ||
    ip.startsWith('192.168.') ||
    ip.startsWith('169.254.')
  ) {
    return true
  }
  if (ip.startsWith('172.')) {
    const second = Number(ip.split('.')[1] ?? 0)
    if (second >= 16 && second <= 31) return true
  }
  if (ip.startsWith('100.')) {
    const second = Number(ip.split('.')[1] ?? 0)
    if (second >= 64 && second <= 127) return true
  }
  return ip.startsWith('fc') || ip.startsWith('fd') || ip.startsWith('fe80')
}

interface IpLocationResult {
  ip: string
  lat: number
  lng: number
  province: string
  city: string
  source: 'ip-geolocation' | 'fallback'
  isFallback: boolean
}

export async function estimateLocationByIp(req: Request): Promise<IpLocationResult> {
  const ip = extractClientIp(req.headers['x-forwarded-for'], req.ip)
  const hcmDefault = VIETNAM_PROVINCES[0]

  if (isPrivateOrLocalIp(ip)) {
    return {
      ip,
      lat: hcmDefault.lat,
      lng: hcmDefault.lng,
      province: hcmDefault.name,
      city: hcmDefault.name,
      source: 'fallback',
      isFallback: true,
    }
  }

  const cacheKey = `ipgeo:${ip}`
  try {
    const cached = await getJson<IpLocationResult>(cacheKey)
    if (cached?.data) {
      return cached.data
    }
  } catch {
    // Ignore Redis read error and continue
  }

  try {
    const response = await fetch(
      `https://ipwho.is/${encodeURIComponent(ip)}?fields=success,city,region,latitude,longitude,country_code`,
      { signal: AbortSignal.timeout(1500) },
    )
    if (response.ok) {
      const data = (await response.json()) as {
        success?: boolean
        city?: string
        region?: string
        latitude?: number
        longitude?: number
        country_code?: string
      }
      if (
        data.success &&
        data.country_code === 'VN' &&
        typeof data.latitude === 'number' &&
        typeof data.longitude === 'number'
      ) {
        let bestProvince = hcmDefault
        let bestDist = Infinity
        for (const p of VIETNAM_PROVINCES) {
          const d = calculateDistanceMeters(
            data.latitude,
            data.longitude,
            p.lat,
            p.lng,
          )
          if (d < bestDist) {
            bestDist = d
            bestProvince = p
          }
        }
        const resolved: IpLocationResult = {
          ip,
          lat: data.latitude,
          lng: data.longitude,
          province: bestProvince.name,
          city: data.city || data.region || bestProvince.name,
          source: 'ip-geolocation',
          isFallback: false,
        }
        await setJsonWithTtl(cacheKey, resolved, 24 * 60 * 60).catch(() => {})
        return resolved
      }
    }
  } catch {
    // Fallback safely on network/timeout error
  }

  return {
    ip,
    lat: hcmDefault.lat,
    lng: hcmDefault.lng,
    province: hcmDefault.name,
    city: hcmDefault.name,
    source: 'fallback',
    isFallback: true,
  }
}
