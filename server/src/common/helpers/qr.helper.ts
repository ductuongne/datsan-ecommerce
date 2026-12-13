import { createHmac, timingSafeEqual } from 'node:crypto'
import { envConfig } from '@/config/env.config'

export interface QrTicketPayload {
  bookingCode: string
  courtId: number
  issuedAt: number
}

function signPayload(encodedPayload: string): string {
  return createHmac('sha256', envConfig.QR_HMAC_SECRET)
    .update(encodedPayload)
    .digest('base64url')
}

export function generateQrCheckinToken(bookingCode: string, courtId: number): string {
  const payload: QrTicketPayload = {
    bookingCode,
    courtId,
    issuedAt: Date.now(),
  }
  const encoded = Buffer.from(JSON.stringify(payload)).toString('base64url')
  const signature = signPayload(encoded)
  return `${encoded}.${signature}`
}

export function verifyQrCheckinToken(token: string): QrTicketPayload | null {
  const parts = token.split('.')
  if (parts.length !== 2) return null

  const [encoded, signature] = parts
  const expected = signPayload(encoded)
  const bufSig = Buffer.from(signature)
  const bufExp = Buffer.from(expected)

  if (bufSig.length !== bufExp.length || !timingSafeEqual(bufSig, bufExp)) {
    return null
  }

  try {
    const decoded = JSON.parse(
      Buffer.from(encoded, 'base64url').toString('utf8'),
    ) as Partial<QrTicketPayload>

    if (
      typeof decoded.bookingCode !== 'string' ||
      typeof decoded.courtId !== 'number' ||
      typeof decoded.issuedAt !== 'number'
    ) {
      return null
    }

    return {
      bookingCode: decoded.bookingCode,
      courtId: decoded.courtId,
      issuedAt: decoded.issuedAt,
    }
  } catch {
    return null
  }
}
