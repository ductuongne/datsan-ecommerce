import { describe, expect, it, vi } from 'vitest'

vi.mock('@/config/env.config', () => ({
  envConfig: { QR_HMAC_SECRET: 'test-qr-hmac-secret-2026' },
}))

import { generateQrCheckinToken, verifyQrCheckinToken } from './qr.helper'

describe('qr.helper', () => {
  it('ký và xác thực QR check-in token hợp lệ', () => {
    const token = generateQrCheckinToken('BK-20261225-AABBCCDD', 101)
    const payload = verifyQrCheckinToken(token)
    expect(payload).toMatchObject({ bookingCode: 'BK-20261225-AABBCCDD', courtId: 101 })
    expect(typeof payload?.issuedAt).toBe('number')
  })

  it('từ chối token bị sửa payload, sai chữ ký hoặc sai định dạng', () => {
    const token = generateQrCheckinToken('BK-20261225-AABBCCDD', 101)
    const [encoded, sig] = token.split('.')
    expect(verifyQrCheckinToken(`${encoded}.tampered`)).toBeNull()
    expect(verifyQrCheckinToken(`${Buffer.from('{}').toString('base64url')}.${sig}`)).toBeNull()
    expect(verifyQrCheckinToken('invalid-token')).toBeNull()
  })
})
