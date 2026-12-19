export type TimeSlotCategory = 'OFF_PEAK' | 'STANDARD' | 'PEAK_HOUR'

export const TIME_SLOT_LABELS: Record<TimeSlotCategory, string> = {
  OFF_PEAK: 'Giờ thấp điểm',
  STANDARD: 'Giờ tiêu chuẩn',
  PEAK_HOUR: 'Giờ cao điểm',
}

function normalizeIntegerBigInt(amount: string | number | bigint): bigint {
  const zero = BigInt(0)
  if (typeof amount === 'bigint') {
    return amount < zero ? zero : amount
  }
  if (typeof amount === 'number') {
    if (!Number.isFinite(amount) || amount <= 0) return zero
    return BigInt(Math.round(amount))
  }
  const trimmed = amount.trim()
  if (!trimmed) return zero
  if (/^-?\d+$/.test(trimmed)) {
    const parsed = BigInt(trimmed)
    return parsed < zero ? zero : parsed
  }
  if (/^-?\d+\.\d+$/.test(trimmed)) {
    const parsedNum = Number(trimmed)
    if (!Number.isFinite(parsedNum) || parsedNum <= 0) return zero
    return BigInt(Math.round(parsedNum))
  }
  return zero
}

export function formatVnd(amount: string | number | bigint): string {
  try {
    const value = normalizeIntegerBigInt(amount)
    const formatted = new Intl.NumberFormat('vi-VN').format(value)
    return `${formatted} đ`
  } catch {
    return '0 đ'
  }
}

export function formatDateVi(value: string | Date): string {
  const date = value instanceof Date ? value : new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  return new Intl.DateTimeFormat('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(date)
}

export function formatDateTimeVi(value: string | Date): string {
  const date = value instanceof Date ? value : new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  const datePart = formatDateVi(date)
  const timePart = new Intl.DateTimeFormat('vi-VN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(date)
  return `${datePart} ${timePart}`
}

export function formatTimeShort(value: string): string {
  if (!value) return ''
  if (/^\d{2}:\d{2}/.test(value)) {
    return value.slice(0, 5)
  }
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return new Intl.DateTimeFormat('vi-VN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(date)
}

export function formatTimeRange(startTime: string, endTime: string): string {
  return `${formatTimeShort(startTime)} - ${formatTimeShort(endTime)}`
}

export function formatSlotCategory(category: TimeSlotCategory): string {
  return TIME_SLOT_LABELS[category]
}

export function getVietnamTodayIso(now: Date = new Date()): string {
  const vnTime = new Date(now.getTime() + 7 * 60 * 60 * 1000)
  return vnTime.toISOString().slice(0, 10)
}
