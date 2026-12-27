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
  baseUrl?: string,
): string {
  const normalizedFile = filename.replace(/^\/+/, '')
  // Line 1: prioritize explicit cloud base (S3/CDN for seed assets) without crashing local dev
  const cloudBase = (
    baseUrl !== undefined ? baseUrl : (process.env.SEED_IMAGE_BASE_URL ?? '')
  )
    .trim()
    .replace(/\/+$/, '')
  // Line 2: fall back to local relative /images path when no cloud base is configured
  if (cloudBase) {
    return `${cloudBase}/images/${normalizedFile}`
  }
  return `/images/${normalizedFile}`
}

export function calculateCommission(amount: bigint, ratePercent: number): bigint {
  const rateBps = BigInt(Math.round(ratePercent * 100))
  return (amount * rateBps + 5_000n) / 10_000n
}

export type Prng = () => number

export function createSeededRng(seed = 20260430): Prng {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function randInt(rng: Prng, min: number, max: number): number {
  return min + Math.floor(rng() * (max - min + 1))
}

export function pickOne<T>(rng: Prng, items: readonly T[]): T {
  return items[Math.floor(rng() * items.length)]
}

export function pickWeighted<T>(
  rng: Prng,
  entries: readonly { readonly value: T; readonly weight: number }[],
): T {
  const total = entries.reduce((sum, e) => sum + e.weight, 0)
  let r = rng() * total
  for (const entry of entries) {
    r -= entry.weight
    if (r <= 0) return entry.value
  }
  return entries[entries.length - 1].value
}

export function formatIsoDateUtc(date: Date): string {
  return date.toISOString().slice(0, 10)
}

export function isVietnamWeekend(offsetDays: number, baseDate: Date = new Date()): boolean {
  const d = dateOnly(offsetDays, baseDate)
  const dow = d.getUTCDay()
  return dow === 5 || dow === 6 || dow === 0
}

const DISTRICT_ALIAS_MAP: ReadonlyArray<[RegExp, string]> = [
  [/cầu giấy|dịch vọng/i, 'Quận Cầu Giấy'],
  [/bình thạnh/i, 'Quận Bình Thạnh'],
  [/thảo điền|thủ đức|bình trưng|linh xuân|long bình|hiệp bình/i, 'TP. Thủ Đức'],
  [/bạch mai|hai bà trưng/i, 'Quận Hai Bà Trưng'],
  [/phương liệt|định công|hoàng mai|tương mai|yên sở/i, 'Quận Hoàng Mai'],
  [/gia lâm/i, 'Huyện Gia Lâm'],
  [/bồ đề|việt hưng|long biên/i, 'Quận Long Biên'],
  [/tây hồ|quảng an/i, 'Quận Tây Hồ'],
  [/hà đông|la khê/i, 'Quận Hà Đông'],
  [/đống đa/i, 'Quận Đống Đa'],
  [/thanh xuân/i, 'Quận Thanh Xuân'],
  [/hoàn kiếm/i, 'Quận Hoàn Kiếm'],
  [/ba đình/i, 'Quận Ba Đình'],
  [/nam từ liêm|mỹ đình/i, 'Quận Nam Từ Liêm'],
  [/bắc từ liêm/i, 'Quận Bắc Từ Liêm'],
  [/hải châu|thạch thang|hòa cường/i, 'Quận Hải Châu'],
  [/nhà bè/i, 'Huyện Nhà Bè'],
  [/tân hưng|tân mỹ|quận 7/i, 'Quận 7'],
  [/quận 1\b/i, 'Quận 1'],
  [/quận 3\b/i, 'Quận 3'],
  [/gò vấp/i, 'Quận Gò Vấp'],
  [/phú nhuận/i, 'Quận Phú Nhuận'],
  [/tân bình/i, 'Quận Tân Bình'],
  [/tân phú/i, 'Quận Tân Phú'],
  [/bình tân/i, 'Quận Bình Tân'],
  [/tân triều|tam hiệp|trấn biên|trảng dài|biên hòa/i, 'TP. Biên Hòa'],
  [/trảng bom/i, 'Huyện Trảng Bom'],
  [/bình thủy/i, 'Quận Bình Thủy'],
  [/cái khế|tân an|ninh kiều/i, 'Quận Ninh Kiều'],
  [/lê chân/i, 'Quận Lê Chân'],
  [/hải an/i, 'Quận Hải An'],
  [/hồng bàng/i, 'Quận Hồng Bàng'],
  [/an lão/i, 'Huyện An Lão'],
]

export function normalizeSeedDistrict(
  rawDistrict: string,
  fullAddress: string,
  province: string,
): string {
  const combined = `${rawDistrict} ${fullAddress}`
  for (const [pattern, canonical] of DISTRICT_ALIAS_MAP) {
    if (pattern.test(combined)) return canonical
  }
  const cleaned = rawDistrict.trim()
  if (!cleaned || /^khu vực trung tâm$|^trung tâm$/i.test(cleaned)) {
    return `Trung tâm ${province.replace(/^TP\.\s*/i, '')}`
  }
  return cleaned
}

export async function runInBatches<T>(
  items: readonly T[],
  batchSize: number,
  worker: (item: T, index: number) => Promise<unknown>,
): Promise<void> {
  for (let i = 0; i < items.length; i += batchSize) {
    const slice = items.slice(i, i + batchSize)
    await Promise.all(slice.map((item, offset) => worker(item, i + offset)))
  }
}
