import type { Request } from 'express'
import {
  Prisma,
  SecurityActionType,
  SeverityLevel,
  TimeSlotCategory,
  UserRole,
  VenueStatus,
} from '@/generated/prisma/client'
import {
  BadRequestError,
  ForbiddenError,
  NotFoundError,
} from '@/common/errors'
import { recordSecurityAuditLog } from '@/middlewares/interceptors/audit-log.interceptor'
import * as courtRepo from './court.repo'
import {
  pricingRulesSchema,
  timeStringToMinutes,
  type AvailabilityQueryInput,
  type CourtPricingRule,
  type CreateCourtBodyInput,
  type ListVenueCourtsQueryInput,
  type UpdateCourtBodyInput,
} from './court.schema'

export interface CourtActor {
  userId: number
  role: UserRole
}

export interface CalculateCourtPriceInput {
  basePricePerHour: bigint
  pricingRules: unknown
  bookingDate: Date | string
  startTime: string
  endTime: string
}

export interface CalculateCourtPriceResult {
  courtPrice: bigint
  slotCategory: TimeSlotCategory
}

const CATEGORY_PRIORITY: TimeSlotCategory[] = [
  TimeSlotCategory.PEAK_HOUR,
  TimeSlotCategory.STANDARD,
  TimeSlotCategory.OFF_PEAK,
]

function getUtcDayOfWeek(bookingDate: Date | string): number {
  if (typeof bookingDate === 'string') {
    const [year, month, day] = bookingDate.split('-').map(Number)
    return new Date(Date.UTC(year, month - 1, day)).getUTCDay()
  }
  return bookingDate.getUTCDay()
}

function parseIsoDateToUtcMidnight(dateStr: string): Date {
  const [year, month, day] = dateStr.split('-').map(Number)
  return new Date(Date.UTC(year, month - 1, day))
}

function minutesToHHMM(totalMinutes: number): string {
  const hours = Math.floor(totalMinutes / 60)
  const minutes = totalMinutes % 60
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`
}

function dateTimeToMinutes(dt: Date): number {
  return dt.getUTCHours() * 60 + dt.getUTCMinutes()
}

export function parsePricingRules(raw: unknown): CourtPricingRule[] {
  if (!Array.isArray(raw)) {
    return []
  }
  const parsed = pricingRulesSchema.safeParse(raw)
  return parsed.success ? parsed.data : []
}

export function calculateCourtPrice(
  input: CalculateCourtPriceInput,
): CalculateCourtPriceResult {
  if (input.basePricePerHour < 0n) {
    throw new BadRequestError('Giá cơ bản không được âm')
  }

  const startMin = timeStringToMinutes(input.startTime)
  const endMin = timeStringToMinutes(input.endTime)

  if (
    !Number.isInteger(startMin) ||
    !Number.isInteger(endMin) ||
    startMin < 0 ||
    endMin > 1440 ||
    startMin >= endMin
  ) {
    throw new BadRequestError('Khung giờ đặt sân không hợp lệ')
  }

  const dayOfWeek = getUtcDayOfWeek(input.bookingDate)
  const applicableRules = parsePricingRules(input.pricingRules)
    .filter(
      (rule) =>
        rule.dayOfWeek === undefined ||
        rule.dayOfWeek.length === 0 ||
        rule.dayOfWeek.includes(dayOfWeek),
    )
    .map((rule) => ({
      ...rule,
      startMin: timeStringToMinutes(rule.startTime),
      endMin: timeStringToMinutes(rule.endTime),
      pricePerHourBigInt: BigInt(rule.pricePerHour),
    }))
    .sort((a, b) => a.startMin - b.startMin)

  const categoryMinutes: Record<TimeSlotCategory, number> = {
    [TimeSlotCategory.OFF_PEAK]: 0,
    [TimeSlotCategory.STANDARD]: 0,
    [TimeSlotCategory.PEAK_HOUR]: 0,
  }

  let totalPriceTimes60 = 0n
  let cursor = startMin

  for (const rule of applicableRules) {
    if (rule.endMin <= cursor) {
      continue
    }
    if (rule.startMin >= endMin) {
      break
    }

    if (rule.startMin > cursor) {
      const gapMinutes = rule.startMin - cursor
      totalPriceTimes60 += input.basePricePerHour * BigInt(gapMinutes)
      categoryMinutes[TimeSlotCategory.STANDARD] += gapMinutes
      cursor = rule.startMin
    }

    const overlapEnd = Math.min(endMin, rule.endMin)
    const overlapMinutes = overlapEnd - cursor
    if (overlapMinutes > 0) {
      totalPriceTimes60 += rule.pricePerHourBigInt * BigInt(overlapMinutes)
      categoryMinutes[rule.category] += overlapMinutes
      cursor = overlapEnd
    }
  }

  if (cursor < endMin) {
    const remainingMinutes = endMin - cursor
    totalPriceTimes60 += input.basePricePerHour * BigInt(remainingMinutes)
    categoryMinutes[TimeSlotCategory.STANDARD] += remainingMinutes
  }

  const courtPrice = (totalPriceTimes60 + 30n) / 60n

  let dominantCategory: TimeSlotCategory = TimeSlotCategory.STANDARD
  let maxMinutes = -1
  for (const category of CATEGORY_PRIORITY) {
    if (categoryMinutes[category] > maxMinutes) {
      maxMinutes = categoryMinutes[category]
      dominantCategory = category
    }
  }

  return {
    courtPrice,
    slotCategory: dominantCategory,
  }
}

async function assertVenueOwnership(
  venue: { id: number; ownerId: number },
  actor: CourtActor,
  targetEntity: 'Venue' | 'Court',
  targetId: number,
  req?: Request,
): Promise<void> {
  if (actor.role === UserRole.ADMIN) {
    return
  }

  if (venue.ownerId !== actor.userId) {
    if (req) {
      await recordSecurityAuditLog({
        req,
        actionType: SecurityActionType.ABAC_DENIED,
        targetEntity,
        targetId,
        details: `User #${actor.userId} attempted unauthorized action on ${targetEntity} #${targetId} owned by User #${venue.ownerId}`,
        severity: SeverityLevel.WARNING,
        userId: actor.userId,
      })
    }
    throw new ForbiddenError('Bạn không sở hữu cụm sân này nên không thể thao tác')
  }
}

export async function createCourt(
  input: CreateCourtBodyInput,
  actor: CourtActor,
  req?: Request,
) {
  const venue = await courtRepo.findVenueBasicById(input.venueId)
  if (!venue) {
    throw new NotFoundError('Cụm sân không tồn tại')
  }

  await assertVenueOwnership(venue, actor, 'Venue', venue.id, req)
  if (
    actor.role === UserRole.PARTNER &&
    (venue.status === VenueStatus.SUSPENDED ||
      venue.status === VenueStatus.REJECTED)
  ) {
    throw new ForbiddenError(
      'Cụm sân đang bị tạm ngưng hoặc từ chối nên không thể thêm sân con',
    )
  }

  return courtRepo.createCourt({
    venueId: input.venueId,
    sportType: input.sportType,
    name: input.name,
    surfaceType: input.surfaceType,
    isIndoor: input.isIndoor,
    basePricePerHour: input.basePricePerHour,
    pricingRules: input.pricingRules as unknown as Prisma.InputJsonValue,
  })
}

export async function updateCourt(
  courtId: number,
  input: UpdateCourtBodyInput,
  actor: CourtActor,
  req?: Request,
) {
  const court = await courtRepo.findCourtById(courtId)
  if (!court) {
    throw new NotFoundError('Sân con không tồn tại')
  }

  await assertVenueOwnership(court.venue, actor, 'Court', court.id, req)
  if (
    actor.role === UserRole.PARTNER &&
    (court.venue.status === VenueStatus.SUSPENDED ||
      court.venue.status === VenueStatus.REJECTED)
  ) {
    throw new ForbiddenError(
      'Cụm sân đang bị tạm ngưng hoặc từ chối nên không thể cập nhật sân con',
    )
  }

  return courtRepo.updateCourt(courtId, {
    ...(input.sportType !== undefined ? { sportType: input.sportType } : {}),
    ...(input.name !== undefined ? { name: input.name } : {}),
    ...(input.surfaceType !== undefined ? { surfaceType: input.surfaceType } : {}),
    ...(input.isIndoor !== undefined ? { isIndoor: input.isIndoor } : {}),
    ...(input.basePricePerHour !== undefined
      ? { basePricePerHour: input.basePricePerHour }
      : {}),
    ...(input.pricingRules !== undefined
      ? { pricingRules: input.pricingRules as unknown as Prisma.InputJsonValue }
      : {}),
    ...(input.status !== undefined ? { status: input.status } : {}),
  })
}

export async function listCourtsOfVenue(
  venueId: number,
  query: ListVenueCourtsQueryInput,
  actor?: CourtActor,
) {
  const venue = await courtRepo.findVenueBasicById(venueId)
  if (!venue) {
    throw new NotFoundError('Cụm sân không tồn tại')
  }

  const isOwnerOrAdmin =
    actor?.role === UserRole.ADMIN ||
    (actor !== undefined && venue.ownerId === actor.userId)

  if (venue.status !== VenueStatus.ACTIVE && !isOwnerOrAdmin) {
    throw new NotFoundError('Cụm sân không tồn tại')
  }

  const onlyAvailable = !(isOwnerOrAdmin && query.includeInactive === true)

  return courtRepo.listCourtsByVenue({
    venueId,
    sportType: query.sportType,
    onlyAvailable,
  })
}

export async function getVenueAvailability(
  venueId: number,
  query: AvailabilityQueryInput,
  now: Date = new Date(),
) {
  const venue = await courtRepo.findVenueBasicById(venueId)
  if (!venue || venue.status !== VenueStatus.ACTIVE) {
    throw new NotFoundError('Cụm sân không tồn tại hoặc chưa hoạt động')
  }

  const courts = await courtRepo.listCourtsByVenue({
    venueId,
    sportType: query.sportType,
    onlyAvailable: true,
  })

  const bookingDate = parseIsoDateToUtcMidnight(query.date)
  const openMin = dateTimeToMinutes(venue.openTime)
  const closeMin = dateTimeToMinutes(venue.closeTime)
  const step = query.slotDurationMinutes

  const slotWindows: Array<{
    startMin: number
    endMin: number
    startTime: string
    endTime: string
  }> = []

  for (let t = openMin; t + step <= closeMin; t += step) {
    slotWindows.push({
      startMin: t,
      endMin: t + step,
      startTime: minutesToHHMM(t),
      endTime: minutesToHHMM(t + step),
    })
  }

  const activeBookings = await courtRepo.findActiveBookingsOfCourtsOnDate(
    courts.map((c) => c.id),
    bookingDate,
    now,
  )

  const bookingsByCourt = new Map<
    number,
    Array<{ startMin: number; endMin: number }>
  >()

  for (const booking of activeBookings) {
    const list = bookingsByCourt.get(booking.courtId) ?? []
    list.push({
      startMin: dateTimeToMinutes(booking.startTime),
      endMin: dateTimeToMinutes(booking.endTime),
    })
    bookingsByCourt.set(booking.courtId, list)
  }

  const vnNow = new Date(now.getTime() + 7 * 60 * 60 * 1000)
  const vnTodayIso = vnNow.toISOString().slice(0, 10)
  const vnNowMinutes = vnNow.getUTCHours() * 60 + vnNow.getUTCMinutes()
  const isToday = query.date === vnTodayIso
  const isPastDate = query.date < vnTodayIso

  const courtItems = courts.map((court) => {
    const courtBookings = bookingsByCourt.get(court.id) ?? []

    const slots = slotWindows.map((win) => {
      const isBooked = courtBookings.some(
        (b) => b.startMin < win.endMin && b.endMin > win.startMin,
      )
      const isPast = isPastDate || (isToday && win.startMin <= vnNowMinutes)
      const { courtPrice, slotCategory } = calculateCourtPrice({
        basePricePerHour: court.basePricePerHour,
        pricingRules: court.pricingRules,
        bookingDate: query.date,
        startTime: win.startTime,
        endTime: win.endTime,
      })

      return {
        startTime: win.startTime,
        endTime: win.endTime,
        isBooked,
        isPast,
        price: courtPrice,
        slotCategory,
      }
    })

    return {
      courtId: court.id,
      name: court.name,
      sportType: court.sportType,
      surfaceType: court.surfaceType,
      isIndoor: court.isIndoor,
      basePricePerHour: court.basePricePerHour,
      slots,
    }
  })

  return {
    venueId: venue.id,
    venueName: venue.name,
    date: query.date,
    openTime: minutesToHHMM(openMin),
    closeTime: minutesToHHMM(closeMin),
    slotDurationMinutes: step,
    courts: courtItems,
  }
}
