import {
  BookingStatus,
  CourtStatus,
  Prisma,
  SportType,
} from '@/generated/prisma/client'
import { prisma } from '@/database/prisma'

type DbClient = Prisma.TransactionClient | typeof prisma

const venueBasicSelect = {
  id: true,
  ownerId: true,
  name: true,
  status: true,
  openTime: true,
  closeTime: true,
} as const satisfies Prisma.VenueSelect

export async function findVenueBasicById(venueId: number, db: DbClient = prisma) {
  return db.venue.findUnique({
    where: { id: venueId },
    select: venueBasicSelect,
  })
}

export async function findCourtById(id: number, db: DbClient = prisma) {
  return db.court.findUnique({
    where: { id },
    include: {
      venue: {
        select: venueBasicSelect,
      },
    },
  })
}

export async function listCourtsByVenue(
  filter: {
    venueId: number
    sportType?: SportType
    onlyAvailable?: boolean
  },
  db: DbClient = prisma,
) {
  return db.court.findMany({
    where: {
      venueId: filter.venueId,
      ...(filter.sportType ? { sportType: filter.sportType } : {}),
      ...(filter.onlyAvailable ? { status: CourtStatus.AVAILABLE } : {}),
    },
    orderBy: [{ sportType: 'asc' }, { id: 'asc' }],
  })
}

export async function createCourt(
  data: {
    venueId: number
    sportType: SportType
    name: string
    surfaceType: string
    isIndoor: boolean
    basePricePerHour: bigint
    pricingRules: Prisma.InputJsonValue
  },
  db: DbClient = prisma,
) {
  return db.court.create({
    data,
  })
}

export async function updateCourt(
  id: number,
  data: Prisma.CourtUpdateInput,
  db: DbClient = prisma,
) {
  return db.court.update({
    where: { id },
    data,
  })
}

export async function findActiveBookingsOfCourtsOnDate(
  courtIds: number[],
  bookingDate: Date,
  now: Date,
  db: DbClient = prisma,
) {
  if (courtIds.length === 0) {
    return []
  }

  return db.booking.findMany({
    where: {
      courtId: { in: courtIds },
      bookingDate,
      OR: [
        {
          status: {
            in: [
              BookingStatus.CONFIRMED,
              BookingStatus.CHECKED_IN,
              BookingStatus.COMPLETED,
            ],
          },
        },
        {
          status: BookingStatus.PENDING_HOLD,
          holdExpiresAt: { gt: now },
        },
      ],
    },
    select: {
      id: true,
      courtId: true,
      startTime: true,
      endTime: true,
      status: true,
      holdExpiresAt: true,
    },
  })
}
