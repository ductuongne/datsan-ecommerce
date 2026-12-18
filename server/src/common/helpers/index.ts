import { randomBytes } from 'node:crypto'
import { envConfig } from '@/config/env.config'

/** Tính khoảng cách giữa 2 tọa độ GPS (đơn vị: km) bằng công thức Haversine */
export function calculateDistanceKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
): number {
  const R = 6371
  const toRad = (deg: number) => (deg * Math.PI) / 180
  const dLat = toRad(lat2 - lat1)
  const dLng = toRad(lng2 - lng1)
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2)
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
  return Math.round(R * c * 100) / 100
}

/** Chuyển chuỗi tiếng Việt thành slug URL chuẩn SEO (không dư dấu '-' đầu/cuối) */
export function toSlug(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '')
}

/** Sinh mã nghiệp vụ duy nhất (VD: BK-20261211-A1B2C3D4, ORD-..., MATCH-...) */
export function generateBusinessCode(prefix: string): string {
  const datePart = new Date().toISOString().slice(0, 10).replace(/-/g, '')
  const randomPart = randomBytes(4).toString('hex').toUpperCase()
  return `${prefix}-${datePart}-${randomPart}`
}

/** Sinh URL ảnh VietQR động theo cấu hình SePay */
export function buildVietQrUrl(
  amount: bigint | number | string,
  transferContent: string,
): string {
  const qrBaseUrl = envConfig.SEPAY_QR_BASE_URL || 'https://qr.sepay.vn/img'
  const accountNumber = envConfig.SEPAY_ACCOUNT_NUMBER
  const bankCode = envConfig.SEPAY_BANK_CODE

  if (!accountNumber || !bankCode) {
    throw new Error('Chưa cấu hình SEPAY_ACCOUNT_NUMBER hoặc SEPAY_BANK_CODE trong .env')
  }

  const normalizedAmount =
    typeof amount === 'number' ? String(Math.round(amount)) : String(amount).trim()

  const url = new URL(qrBaseUrl)
  url.searchParams.set('acc', accountNumber)
  url.searchParams.set('bank', bankCode)
  url.searchParams.set('amount', normalizedAmount)
  url.searchParams.set('des', transferContent)
  return url.toString()
}

/**
 * Ưu tiên req.ip (đã được Express xác thực theo `app.set('trust proxy', 1)`),
 * tránh việc client giả mạo phần tử đầu của header X-Forwarded-For.
 */
export function extractClientIp(
  forwardedHeader: string | string[] | undefined,
  fallbackIp: string | undefined,
): string {
  const normalizeIp = (ip: string) => ip.trim().replace(/^::ffff:/, '')
  if (fallbackIp && fallbackIp.trim().length > 0) {
    return normalizeIp(fallbackIp)
  }
  const rawForwarded = Array.isArray(forwardedHeader)
    ? forwardedHeader[forwardedHeader.length - 1]
    : forwardedHeader
  if (typeof rawForwarded === 'string' && rawForwarded.trim().length > 0) {
    const parts = rawForwarded
      .split(',')
      .map((p) => p.trim())
      .filter(Boolean)
    if (parts.length > 0) {
      return normalizeIp(parts[parts.length - 1])
    }
  }
  return '0.0.0.0'
}

/** Parse JSON an toàn, trả về null nếu chuỗi không hợp lệ */
export function parseJson<T>(raw: string): T | null {
  try {
    return JSON.parse(raw) as T
  } catch {
    return null
  }
}