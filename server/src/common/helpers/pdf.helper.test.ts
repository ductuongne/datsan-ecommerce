import { describe, it, expect, vi } from 'vitest'

vi.mock('@/config/env.config', () => ({
  envConfig: {
    QR_HMAC_SECRET: 'test-pdf-hmac-secret-key-2026',
  },
}))

import {
  generateBookingTicketPdf,
  generateOrderInvoicePdf,
  sanitizePdfFilename,
  signDocumentPayload,
  verifyDocumentSignature,
} from './pdf.helper'

describe('pdf.helper', () => {
  it('ký và xác thực HMAC-SHA256 đúng, từ chối khi dữ liệu hoặc chữ ký bị sửa', () => {
    const payload = {
      docType: 'BOOKING_TICKET' as const,
      code: 'BK-20261225-AAAABBBB',
      amount: '300000',
      paymentStatus: 'PAID',
      issuedAt: '2026-12-25T00:00:00.000Z',
    }
    const sig = signDocumentPayload(payload)
    expect(verifyDocumentSignature(payload, sig)).toBe(true)
    expect(verifyDocumentSignature({ ...payload, amount: '1000' }, sig)).toBe(false)
    expect(verifyDocumentSignature(payload, 'deadbeef')).toBe(false)
  })

  it('sanitizePdfFilename loại bỏ ký tự injection', () => {
    expect(sanitizePdfFilename('BK-2026\r\nContent-Type: evil/..pdf')).toBe(
      'BK-2026Content-Typeevilpdf',
    )
    expect(sanitizePdfFilename('***')).toBe('document')
  })

  it('xuất buffer PDF hợp lệ (%PDF-) cho vé đặt sân và hóa đơn điện tử', async () => {
    const ticket = await generateBookingTicketPdf({
      bookingCode: 'BK-20261225-11223344',
      venueName: 'Sân Cây Trâm GV',
      venueAddress: '19 Phạm Văn Chiêu, P.8, Gò Vấp, TP. Hồ Chí Minh',
      courtName: 'Sân 7 người số 1',
      sportType: 'FOOTBALL',
      customerName: 'Lê Hoàng Nam',
      bookingDate: new Date('2026-12-25T00:00:00.000Z'),
      startTime: new Date('1970-01-01T18:00:00.000Z'),
      endTime: new Date('1970-01-01T19:00:00.000Z'),
      courtPrice: 300_000n,
      voucherDiscount: 50_000n,
      finalAmount: 250_000n,
      paymentStatus: 'PAID',
      status: 'CONFIRMED',
      qrToken: 'signed-qr-token',
      issuedAt: new Date('2026-12-25T00:00:00.000Z'),
    })
    expect(ticket.buffer.subarray(0, 5).toString('ascii')).toBe('%PDF-')
    expect(ticket.filename).toBe('ticket-BK-20261225-11223344.pdf')
    expect(ticket.buffer.toString('latin1')).toContain('BeVietnamPro')
    expect(ticket.buffer.toString('latin1')).not.toContain('HMAC-SHA256')

    const invoice = await generateOrderInvoicePdf({
      orderCode: 'ORD-20261225-AABBCCDD',
      shopName: 'DatSanVN Store',
      customerName: 'Tran Thi B',
      customerPhone: '0901234567',
      fulfillmentType: 'DELIVERY',
      deliveryAddress: '123 Le Loi, Quan 1, TP. Ho Chi Minh',
      status: 'COMPLETED',
      paymentStatus: 'PAID',
      itemsSubTotal: 200_000n,
      shippingFee: 30_000n,
      voucherDiscount: 20_000n,
      finalTotal: 210_000n,
      items: [
        {
          productName: 'Bong da size 5',
          itemType: 'SALE',
          quantity: 1,
          rentalSlots: 1,
          unitPrice: 200_000n,
        },
      ],
      issuedAt: new Date('2026-12-25T00:00:00.000Z'),
    })
    expect(invoice.buffer.subarray(0, 5).toString('ascii')).toBe('%PDF-')
    expect(invoice.filename).toBe('invoice-ORD-20261225-AABBCCDD.pdf')
  })
})
