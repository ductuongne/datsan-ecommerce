import type { PrismaClient } from '@/generated/prisma/client'

export type SeedDbClient = PrismaClient

export const SEED_PASSWORD = 'Password123!'
export const SEED_ADMIN_EMAIL = 'admin@datsanvn.vn'

const VN_OFFSET_MS = 7 * 60 * 60 * 1000

export function timeOfDay(hours: number, minutes = 0): Date {
  return new Date(Date.UTC(1970, 0, 1, hours, minutes, 0))
}

export function dateOnly(offsetDays = 0, baseDate: Date = new Date()): Date {
  const vnTime = new Date(baseDate.getTime() + VN_OFFSET_MS)
  const year = vnTime.getUTCFullYear()
  const month = vnTime.getUTCMonth()
  const day = vnTime.getUTCDate() + offsetDays
  return new Date(Date.UTC(year, month, day))
}

export function daysFromNow(
  offsetDays: number,
  hours = 12,
  minutes = 0,
  baseDate: Date = new Date(),
): Date {
  const vnTime = new Date(baseDate.getTime() + VN_OFFSET_MS)
  const year = vnTime.getUTCFullYear()
  const month = vnTime.getUTCMonth()
  const day = vnTime.getUTCDate() + offsetDays
  const utcMs = Date.UTC(year, month, day, hours, minutes, 0) - VN_OFFSET_MS
  return new Date(utcMs)
}

export function minutesFromNow(offsetMinutes: number, baseDate: Date = new Date()): Date {
  return new Date(baseDate.getTime() + offsetMinutes * 60 * 1000)
}

export function buildImageUrl(
  filename: string,
  baseUrl: string = process.env.SEED_IMAGE_BASE_URL ?? process.env.CLIENT_URL ?? 'http://localhost:3000',
): string {
  const normalizedBase = baseUrl.replace(/\/+$/, '')
  const normalizedFile = filename.replace(/^\/+/, '')
  return `${normalizedBase}/images/${normalizedFile}`
}

export function calculateCommission(amount: bigint, ratePercent: number): bigint {
  const rateBps = BigInt(Math.round(ratePercent * 100))
  return (amount * rateBps + 5_000n) / 10_000n
}
