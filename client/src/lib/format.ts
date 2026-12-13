export type TimeSlotCategory = 'OFF_PEAK' | 'STANDARD' | 'PEAK_HOUR'

export const TIME_SLOT_LABELS: Record<TimeSlotCategory, string> = {
  OFF_PEAK: 'Giờ thấp điểm',
  STANDARD: 'Giờ tiêu chuẩn',
  PEAK_HOUR: 'Giờ cao điểm',
}

export function formatVnd(amount: string | number | bigint): string {
  try {
    const value = typeof amount === 'bigint' ? amount : BigInt(String(amount).trim() || '0')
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

export function formatSlotCategory(category: TimeSlotCategory): string {
  return TIME_SLOT_LABELS[category]
}
