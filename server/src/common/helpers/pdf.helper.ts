import fs from 'node:fs'
import path from 'node:path'
import { createHmac, timingSafeEqual } from 'node:crypto'
import PDFDocument from 'pdfkit'
import QRCode from 'qrcode'
import { envConfig } from '@/config/env.config'

const FONTS_DIR = path.resolve(process.cwd(), 'assets/fonts')
const FONT_REGULAR = path.join(FONTS_DIR, 'BeVietnamPro-Regular.ttf')
const FONT_BOLD = path.join(FONTS_DIR, 'BeVietnamPro-Bold.ttf')

export interface DocumentSignaturePayload {
  docType: 'BOOKING_TICKET' | 'ORDER_INVOICE'
  code: string
  amount: string
  paymentStatus: string
  issuedAt: string
}

export function signDocumentPayload(payload: DocumentSignaturePayload): string {
  const canonical = [
    payload.docType,
    payload.code,
    payload.amount,
    payload.paymentStatus,
    payload.issuedAt,
  ].join('|')
  return createHmac('sha256', envConfig.QR_HMAC_SECRET)
    .update(canonical)
    .digest('hex')
}

export function verifyDocumentSignature(
  payload: DocumentSignaturePayload,
  signatureHex: string,
): boolean {
  const expected = signDocumentPayload(payload)
  const bufA = Buffer.from(signatureHex.trim(), 'hex')
  const bufB = Buffer.from(expected, 'hex')
  if (bufA.length === 0 || bufA.length !== bufB.length) return false
  return timingSafeEqual(bufA, bufB)
}

function formatVnd(amount: bigint): string {
  return `${amount.toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.')} d`
}

function formatDateVi(date: Date): string {
  return new Intl.DateTimeFormat('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(date)
}

function formatDateTimeVn(date: Date): string {
  return new Intl.DateTimeFormat('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone: 'Asia/Ho_Chi_Minh',
  }).format(date)
}

function formatTimeUtc(date: Date): string {
  const hh = String(date.getUTCHours()).padStart(2, '0')
  const mm = String(date.getUTCMinutes()).padStart(2, '0')
  return `${hh}:${mm}`
}

export function sanitizePdfFilename(raw: string): string {
  return raw.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 64) || 'document'
}

function createPdfDoc(): {
  doc: PDFKit.PDFDocument
  fonts: { regular: string; bold: string }
  hasUnicodeFont: boolean
} {
  const doc = new PDFDocument({ size: 'A4', margin: 48 })
  const hasUnicodeFont = fs.existsSync(FONT_REGULAR) && fs.existsSync(FONT_BOLD)
  if (hasUnicodeFont) {
    doc.registerFont('VN-Regular', FONT_REGULAR)
    doc.registerFont('VN-Bold', FONT_BOLD)
    return { doc, fonts: { regular: 'VN-Regular', bold: 'VN-Bold' }, hasUnicodeFont: true }
  }
  return { doc, fonts: { regular: 'Helvetica', bold: 'Helvetica-Bold' }, hasUnicodeFont: false }
}

export interface BookingTicketPdfInput {
  bookingCode: string
  venueName: string
  venueAddress: string
  courtName: string
  sportType: string
  customerName: string
  bookingDate: Date
  startTime: Date
  endTime: Date
  courtPrice: bigint
  voucherDiscount: bigint
  finalAmount: bigint
  paymentStatus: string
  status: string
  qrToken: string
  issuedAt: Date
}

export async function generateBookingTicketPdf(
  input: BookingTicketPdfInput,
): Promise<{ buffer: Buffer; signature: string; filename: string }> {
  const issuedAtIso = input.issuedAt.toISOString()
  const signature = signDocumentPayload({
    docType: 'BOOKING_TICKET',
    code: input.bookingCode,
    amount: input.finalAmount.toString(),
    paymentStatus: input.paymentStatus,
    issuedAt: issuedAtIso,
  })
  const qrPayload = JSON.stringify({
    type: 'BOOKING_TICKET',
    bookingCode: input.bookingCode,
    qrToken: input.qrToken,
    sig: signature.slice(0, 16),
  })
  const qrBuffer = await QRCode.toBuffer(qrPayload, { width: 180, margin: 1 })

  const { doc, fonts } = createPdfDoc()
  const chunks: Buffer[] = []
  doc.on('data', (chunk: Buffer) => chunks.push(chunk))
  const pdfPromise = new Promise<Buffer>((resolve, reject) => {
    doc.on('end', () => resolve(Buffer.concat(chunks)))
    doc.on('error', reject)
  })

  doc.font(fonts.bold).fontSize(20).fillColor('#047857').text('DatSanVN')
  doc.font(fonts.bold).fontSize(14).fillColor('#0F172A').text('VE DAT SAN & CHECK-IN QR')
  doc.moveDown(0.5)
  doc.font(fonts.regular).fontSize(10).fillColor('#475569').text(`Ma dat san: ${input.bookingCode}`)
  doc.text(`Ngay phat hanh: ${formatDateTimeVn(input.issuedAt)}`)
  doc.moveDown(1)

  doc.font(fonts.bold).fontSize(12).fillColor('#0F172A').text('Thong tin san & khach hang')
  doc.font(fonts.regular).fontSize(10).fillColor('#1E293B')
  doc.text(`Cum san: ${input.venueName}`)
  doc.text(`Dia chi: ${input.venueAddress}`)
  doc.text(`San con: ${input.courtName} (${input.sportType})`)
  doc.text(`Khach hang: ${input.customerName}`)
  doc.text(
    `Ngay choi: ${formatDateVi(input.bookingDate)} | Gio: ${formatTimeUtc(input.startTime)} - ${formatTimeUtc(input.endTime)}`,
  )
  doc.text(`Trang thai: ${input.status} | Thanh toan: ${input.paymentStatus}`)
  doc.moveDown(1)

  doc.font(fonts.bold).fontSize(12).fillColor('#0F172A').text('Chi tiet thanh toan')
  doc.font(fonts.regular).fontSize(10)
  doc.text(`Gia san: ${formatVnd(input.courtPrice)}`)
  doc.text(`Giam gia voucher: -${formatVnd(input.voucherDiscount)}`)
  doc.font(fonts.bold).text(`Tong thanh toan: ${formatVnd(input.finalAmount)}`)
  doc.moveDown(1)

  doc.image(qrBuffer, { width: 150 })
  doc.moveDown(0.5)
  doc.font(fonts.regular).fontSize(8).fillColor('#64748B')
  doc.text(`Chu ky xac thuc (HMAC-SHA256): ${signature}`)

  doc.end()
  const buffer = await pdfPromise
  return {
    buffer,
    signature,
    filename: `ticket-${sanitizePdfFilename(input.bookingCode)}.pdf`,
  }
}

export interface OrderInvoicePdfInput {
  orderCode: string
  shopName: string
  customerName: string
  customerPhone: string
  fulfillmentType: string
  deliveryAddress: string
  status: string
  paymentStatus: string
  itemsSubTotal: bigint
  shippingFee: bigint
  voucherDiscount: bigint
  finalTotal: bigint
  items: Array<{
    productName: string
    itemType: string
    quantity: number
    rentalSlots: number
    unitPrice: bigint
  }>
  issuedAt: Date
}

export async function generateOrderInvoicePdf(
  input: OrderInvoicePdfInput,
): Promise<{ buffer: Buffer; signature: string; filename: string }> {
  const issuedAtIso = input.issuedAt.toISOString()
  const signature = signDocumentPayload({
    docType: 'ORDER_INVOICE',
    code: input.orderCode,
    amount: input.finalTotal.toString(),
    paymentStatus: input.paymentStatus,
    issuedAt: issuedAtIso,
  })
  const qrPayload = JSON.stringify({
    type: 'ORDER_INVOICE',
    orderCode: input.orderCode,
    amount: input.finalTotal.toString(),
    sig: signature.slice(0, 16),
  })
  const qrBuffer = await QRCode.toBuffer(qrPayload, { width: 140, margin: 1 })

  const { doc, fonts } = createPdfDoc()
  const chunks: Buffer[] = []
  doc.on('data', (chunk: Buffer) => chunks.push(chunk))
  const pdfPromise = new Promise<Buffer>((resolve, reject) => {
    doc.on('end', () => resolve(Buffer.concat(chunks)))
    doc.on('error', reject)
  })

  doc.font(fonts.bold).fontSize(20).fillColor('#C2410C').text('DatSanVN')
  doc.font(fonts.bold).fontSize(14).fillColor('#0F172A').text('HOA DON DIEN TU')
  doc.moveDown(0.5)
  doc.font(fonts.regular).fontSize(10).fillColor('#475569').text(`Ma don hang: ${input.orderCode}`)
  doc.text(`Cua hang: ${input.shopName}`)
  doc.text(`Ngay phat hanh: ${formatDateTimeVn(input.issuedAt)}`)
  doc.moveDown(1)

  doc.font(fonts.bold).fontSize(12).fillColor('#0F172A').text('Thong tin khach hang')
  doc.font(fonts.regular).fontSize(10).fillColor('#1E293B')
  doc.text(`Khach hang: ${input.customerName} | SDT: ${input.customerPhone}`)
  doc.text(`Hinh thuc nhan: ${input.fulfillmentType}`)
  doc.text(`Dia chi: ${input.deliveryAddress}`)
  doc.text(`Trang thai: ${input.status} | Thanh toan: ${input.paymentStatus}`)
  doc.moveDown(1)

  doc.font(fonts.bold).fontSize(12).fillColor('#0F172A').text('Danh sach san pham')
  doc.font(fonts.regular).fontSize(10)
  for (const item of input.items) {
    const lineTotal =
      item.unitPrice *
      BigInt(item.quantity) *
      BigInt(item.itemType === 'RENTAL' ? item.rentalSlots : 1)
    const unitLabel = item.itemType === 'RENTAL' ? `Thue ${item.rentalSlots} ca` : 'Mua'
    doc.text(`- ${item.productName} (${unitLabel} x ${item.quantity}): ${formatVnd(lineTotal)}`)
  }
  doc.moveDown(0.75)

  doc.text(`Tam tinh: ${formatVnd(input.itemsSubTotal)}`)
  doc.text(`Phi van chuyen: ${formatVnd(input.shippingFee)}`)
  doc.text(`Giam gia voucher: -${formatVnd(input.voucherDiscount)}`)
  doc.font(fonts.bold).fontSize(11).text(`Tong thanh toan: ${formatVnd(input.finalTotal)}`)
  doc.moveDown(1)

  doc.image(qrBuffer, { width: 120 })
  doc.moveDown(0.5)
  doc.font(fonts.regular).fontSize(8).fillColor('#64748B')
  doc.text(`Chu ky xac thuc (HMAC-SHA256): ${signature}`)

  doc.end()
  const buffer = await pdfPromise
  return {
    buffer,
    signature,
    filename: `invoice-${sanitizePdfFilename(input.orderCode)}.pdf`,
  }
}
