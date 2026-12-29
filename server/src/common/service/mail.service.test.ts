import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mockMailConfig = vi.hoisted(() => ({
  brevoApiKey: 'test-brevo-key',
  senderEmail: 'noreply@datsanvn.test',
  senderName: 'DatSanVN',
  brevoEndpoint: 'https://api.brevo.com/v3/smtp/email',
}))

vi.mock('@/config/mail.config', () => ({
  mailConfig: mockMailConfig,
}))

vi.mock('@/common/logger', () => ({
  createLogger: () => ({
    warn: vi.fn(),
    info: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  }),
}))

import {
  sendAbandonedCartReminderEmail,
  sendBookingConfirmationEmail,
  sendOrderConfirmationEmail,
  sendVerificationEmail,
} from './mail.service'

const mockFetch = vi.fn()

beforeEach(() => {
  vi.clearAllMocks()
  mockMailConfig.brevoApiKey = 'test-brevo-key'
  mockMailConfig.senderEmail = 'noreply@datsanvn.test'
  mockMailConfig.senderName = 'DatSanVN'
  vi.stubGlobal('fetch', mockFetch)
})

afterEach(() => {
  vi.unstubAllGlobals()
})

function mockBrevoOk(messageId = '<msg-1>') {
  mockFetch.mockResolvedValueOnce({
    ok: true,
    json: async () => ({ messageId }),
  })
}

function getLastBrevoBody(): {
  sender: { name: string; email: string }
  to: Array<{ email: string }>
  subject: string
  htmlContent: string
} {
  const call = mockFetch.mock.calls.at(-1)
  expect(call).toBeDefined()
  const init = call![1] as { body: string }
  return JSON.parse(init.body)
}

describe('mail.service', () => {
  it('bỏ qua gửi email khi thiếu Brevo API key hoặc senderEmail', async () => {
    mockMailConfig.brevoApiKey = ''
    const result = await sendVerificationEmail('user@example.com', '123456')

    expect(result).toEqual({ skipped: true })
    expect(mockFetch).not.toHaveBeenCalled()
  })

  it('sendVerificationEmail render layout chuẩn, escape HTML và gửi qua Brevo', async () => {
    mockBrevoOk()

    await sendVerificationEmail('user@example.com', '654321')

    expect(mockFetch).toHaveBeenCalledWith(
      mockMailConfig.brevoEndpoint,
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({
          'api-key': 'test-brevo-key',
          'content-type': 'application/json',
        }),
      }),
    )

    const payload = getLastBrevoBody()
    expect(payload.to).toEqual([{ email: 'user@example.com' }])
    expect(payload.subject).toBe('Mã xác thực OTP - DatSanVN')
    expect(payload.htmlContent).toContain('<!DOCTYPE html>')
    expect(payload.htmlContent).toContain('654321')
    expect(payload.htmlContent).toContain('#047857')
    expect(payload.htmlContent).toContain('10 phút')
  })

  it('sendAbandonedCartReminderEmail dùng tông màu shop (#C2410C), escape tên và chặn URL không hợp lệ', async () => {
    mockBrevoOk()

    await sendAbandonedCartReminderEmail(
      'buyer@example.com',
      '<script>alert(1)</script>',
      3,
      'https://datsan.vn/shop/cart',
    )

    const payload = getLastBrevoBody()
    expect(payload.subject).toBe('Giỏ hàng của bạn đang chờ - DatSanVN')
    expect(payload.htmlContent).toContain('#C2410C')
    expect(payload.htmlContent).toContain('3 sản phẩm')
    expect(payload.htmlContent).toContain('&lt;script&gt;alert(1)&lt;/script&gt;')
    expect(payload.htmlContent).not.toContain('<script>alert(1)</script>')
    expect(payload.htmlContent).toContain('https://datsan.vn/shop/cart')

    await expect(
      sendAbandonedCartReminderEmail(
        'buyer@example.com',
        'Nguyen Van A',
        2,
        'javascript:alert(1)',
      ),
    ).rejects.toThrow('Invalid URL protocol')
  })

  it('sendBookingConfirmationEmail render đầy đủ thông tin đặt sân, định dạng VND và nút vé QR', async () => {
    mockBrevoOk()

    await sendBookingConfirmationEmail({
      to: 'player@example.com',
      fullName: 'Trần Minh',
      bookingCode: 'BK-20261229-ABCD1234',
      venueName: 'Sân Cầu Lông Quận 7',
      courtName: 'Sân 3',
      bookingDateLabel: '29/12/2026',
      timeRangeLabel: '18:00 - 20:00',
      finalAmount: 240_000n,
      ticketUrl: 'https://datsan.vn/bookings/50',
    })

    const payload = getLastBrevoBody()
    expect(payload.subject).toBe('Xác nhận đặt sân BK-20261229-ABCD1234 - DatSanVN')
    expect(payload.htmlContent).toContain('BK-20261229-ABCD1234')
    expect(payload.htmlContent).toContain('Sân Cầu Lông Quận 7')
    expect(payload.htmlContent).toContain('Sân 3')
    expect(payload.htmlContent).toContain('29/12/2026')
    expect(payload.htmlContent).toContain('18:00 - 20:00')
    expect(payload.htmlContent).toContain('240.000 đ')
    expect(payload.htmlContent).toContain('https://datsan.vn/bookings/50')
    expect(payload.htmlContent).toContain('#047857')
  })

  it('sendOrderConfirmationEmail render thông tin đơn hàng tông màu shop và ném lỗi khi Brevo thất bại', async () => {
    mockBrevoOk()

    await sendOrderConfirmationEmail({
      to: 'shopper@example.com',
      fullName: 'Lê Hoa',
      orderCode: 'ORD-20261229-99887766',
      finalTotal: 1_250_000n,
      orderUrl: 'https://datsan.vn/orders/99',
    })

    const payload = getLastBrevoBody()
    expect(payload.subject).toBe('Xác nhận đơn hàng ORD-20261229-99887766 - DatSanVN')
    expect(payload.htmlContent).toContain('ORD-20261229-99887766')
    expect(payload.htmlContent).toContain('1.250.000 đ')
    expect(payload.htmlContent).toContain('https://datsan.vn/orders/99')
    expect(payload.htmlContent).toContain('#C2410C')

    mockFetch.mockResolvedValueOnce({
      ok: false,
      status: 500,
      text: async () => 'Internal Server Error',
    })

    await expect(
      sendOrderConfirmationEmail({
        to: 'shopper@example.com',
        fullName: 'Lê Hoa',
        orderCode: 'ORD-20261229-99887766',
        finalTotal: 100_000n,
        orderUrl: 'https://datsan.vn/orders/99',
      }),
    ).rejects.toThrow('Brevo send failed (500): Internal Server Error')
  })
})
