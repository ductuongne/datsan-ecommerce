/** Đổi chuỗi như '15m', '1h', '7d' thành mili giây. Ném lỗi nếu sai định dạng. */
const DURATION_UNIT_MS = {
  ms: 1,
  s: 1000,
  m: 60 * 1000,
  h: 60 * 60 * 1000,
  d: 24 * 60 * 60 * 1000,
} as const

type DurationUnit = keyof typeof DURATION_UNIT_MS

export function parseDurationToMs(raw: string, label = 'duration'): number {
  const match = /^(\d+)\s*(ms|s|m|h|d)$/i.exec(raw.trim())
  if (!match) {
    throw new Error(`Invalid duration format for ${label}: "${raw}"`)
  }
  const unit = match[2].toLowerCase() as DurationUnit
  return Number(match[1]) * DURATION_UNIT_MS[unit]
}