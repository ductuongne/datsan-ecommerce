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

function pickLabel(hasUnicodeFont: boolean, vi: string, ascii: string): string {
  return hasUnicodeFont ? vi : ascii
}

function formatVnd(amount: bigint, hasUnicodeFont: boolean): string {
  const unit = hasUnicodeFont ? 'đ' : 'd'
  return `${amount.toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.')} ${unit}`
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
): Promise<{ buffer: Buffer; signature: string; filename: string; issuedAt: string }> {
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
    amount: input.finalAmount.toString(),
    paymentStatus: input.paymentStatus,
    issuedAt: issuedAtIso,
    qrToken: input.qrToken,
    sig: signature,
  })
  const qrBuffer = await QRCode.toBuffer(qrPayload, { width: 180, margin: 1 })

  const { doc, fonts, hasUnicodeFont } = createPdfDoc()
  const t = (vi: string, ascii: string) => pickLabel(hasUnicodeFont, vi, ascii)
  const chunks: Buffer[] = []
  doc.on('data', (chunk: Buffer) => chunks.push(chunk))
  const pdfPromise = new Promise<Buffer>((resolve, reject) => {
    doc.on('end', () => resolve(Buffer.concat(chunks)))
    doc.on('error', reject)
  })

  doc.font(fonts.bold).fontSize(20).fillColor('#047857').text('DatSanVN')
  doc.font(fonts.bold).fontSize(14).fillColor('#0F172A').text(
    t('VÉ ĐẶT SÂN & CHECK-IN QR', 'VE DAT SAN & CHECK-IN QR'),
  )
  doc.moveDown(0.5)
  doc.font(fonts.regular).fontSize(10).fillColor('#475569')
    .text(`${t('Mã đặt sân', 'Ma dat san')}: ${input.bookingCode}`)
  doc.text(`${t('Ngày phát hành', 'Ngay phat hanh')}: ${formatDateTimeVn(input.issuedAt)} (${issuedAtIso})`)
  doc.moveDown(1)

  doc.font(fonts.bold).fontSize(12).fillColor('#0F172A').text(
    t('Thông tin sân & khách hàng', 'Thong tin san & khach hang'),
  )
  doc.font(fonts.regular).fontSize(10).fillColor('#1E293B')
  doc.text(`${t('Cụm sân', 'Cum san')}: ${input.venueName}`)
  doc.text(`${t('Địa chỉ', 'Dia chi')}: ${input.venueAddress}`)
  doc.text(`${t('Sân con', 'San con')}: ${input.courtName} (${input.sportType})`)
  doc.text(`${t('Khách hàng', 'Khach hang')}: ${input.customerName}`)
  doc.text(
    `${t('Ngày chơi', 'Ngay choi')}: ${formatDateVi(input.bookingDate)} | ${t('Giờ', 'Gio')}: ${formatTimeUtc(input.startTime)} - ${formatTimeUtc(input.endTime)}`,
  )
  doc.text(`${t('Trạng thái', 'Trang thai')}: ${input.status} | ${t('Thanh toán', 'Thanh toan')}: ${input.paymentStatus}`)
  doc.moveDown(1)

  doc.font(fonts.bold).fontSize(12).fillColor('#0F172A').text(
    t('Chi tiết thanh toán', 'Chi tiet thanh toan'),
  )
  doc.font(fonts.regular).fontSize(10)
  doc.text(`${t('Giá sân', 'Gia san')}: ${formatVnd(input.courtPrice, hasUnicodeFont)}`)
  doc.text(`${t('Giảm giá voucher', 'Giam gia voucher')}: -${formatVnd(input.voucherDiscount, hasUnicodeFont)}`)
  doc.font(fonts.bold).text(`${t('Tổng thanh toán', 'Tong thanh toan')}: ${formatVnd(input.finalAmount, hasUnicodeFont)}`)
  doc.moveDown(1)

  doc.image(qrBuffer, { width: 150 })
  doc.moveDown(0.5)
  doc.font(fonts.regular).fontSize(8).fillColor('#64748B')
  doc.text(`${t('Chữ ký xác thực (HMAC-SHA256)', 'Chu ky xac thuc (HMAC-SHA256)')}: ${signature}`)

  doc.end()
  const buffer = await pdfPromise
  return {
    buffer,
    signature,
    issuedAt: issuedAtIso,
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
): Promise<{ buffer: Buffer; signature: string; filename: string; issuedAt: string }> {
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
    paymentStatus: input.paymentStatus,
    issuedAt: issuedAtIso,
    sig: signature,
  })
  const qrBuffer = await QRCode.toBuffer(qrPayload, { width: 140, margin: 1 })

  const { doc, fonts, hasUnicodeFont } = createPdfDoc()
  const t = (vi: string, ascii: string) => pickLabel(hasUnicodeFont, vi, ascii)
  const chunks: Buffer[] = []
  doc.on('data', (chunk: Buffer) => chunks.push(chunk))
  const pdfPromise = new Promise<Buffer>((resolve, reject) => {
    doc.on('end', () => resolve(Buffer.concat(chunks)))
    doc.on('error', reject)
  })

  doc.font(fonts.bold).fontSize(20).fillColor('#C2410C').text('DatSanVN')
  doc.font(fonts.bold).fontSize(14).fillColor('#0F172A').text(
    t('HÓA ĐƠN ĐIỆN TỬ', 'HOA DON DIEN TU'),
  )
  doc.moveDown(0.5)
  doc.font(fonts.regular).fontSize(10).fillColor('#475569').text(`${t('Mã đơn hàng', 'Ma don hang')}: ${input.orderCode}`)
  doc.text(`${t('Cửa hàng', 'Cua hang')}: ${input.shopName}`)
  doc.text(`${t('Ngày phát hành', 'Ngay phat hanh')}: ${formatDateTimeVn(input.issuedAt)} (${issuedAtIso})`)
  doc.moveDown(1)

  doc.font(fonts.bold).fontSize(12).fillColor('#0F172A').text(
    t('Thông tin khách hàng', 'Thong tin khach hang'),
  )
  doc.font(fonts.regular).fontSize(10).fillColor('#1E293B')
  doc.text(`${t('Khách hàng', 'Khach hang')}: ${input.customerName} | ${t('SĐT', 'SDT')}: ${input.customerPhone}`)
  doc.text(`${t('Hình thức nhận', 'Hinh thuc nhan')}: ${input.fulfillmentType}`)
  doc.text(`${t('Địa chỉ', 'Dia chi')}: ${input.deliveryAddress}`)
  doc.text(`${t('Trạng thái', 'Trang thai')}: ${input.status} | ${t('Thanh toán', 'Thanh toan')}: ${input.paymentStatus}`)
  doc.moveDown(1)

  doc.font(fonts.bold).fontSize(12).fillColor('#0F172A').text(
    t('Danh sách sản phẩm', 'Danh sach san pham'),
  )
  doc.font(fonts.regular).fontSize(10)
  for (const item of input.items) {
    const lineTotal =
      item.unitPrice *
      BigInt(item.quantity) *
      BigInt(item.itemType === 'RENTAL' ? item.rentalSlots : 1)
    const unitLabel =
      item.itemType === 'RENTAL'
        ? t(`Thuê ${item.rentalSlots} ca`, `Thue ${item.rentalSlots} ca`)
        : t('Mua', 'Mua')
    doc.text(`- ${item.productName} (${unitLabel} x ${item.quantity}): ${formatVnd(lineTotal, hasUnicodeFont)}`)
  }
  doc.moveDown(0.75)

  doc.text(`${t('Tạm tính', 'Tam tinh')}: ${formatVnd(input.itemsSubTotal, hasUnicodeFont)}`)
  doc.text(`${t('Phí vận chuyển', 'Phi van chuyen')}: ${formatVnd(input.shippingFee, hasUnicodeFont)}`)
  doc.text(`${t('Giảm giá voucher', 'Giam gia voucher')}: -${formatVnd(input.voucherDiscount, hasUnicodeFont)}`)
  doc.font(fonts.bold).fontSize(11).text(`${t('Tổng thanh toán', 'Tong thanh toan')}: ${formatVnd(input.finalTotal, hasUnicodeFont)}`)
  doc.moveDown(1)

  doc.image(qrBuffer, { width: 120 })
  doc.moveDown(0.5)
  doc.font(fonts.regular).fontSize(8).fillColor('#64748B')
  doc.text(`${t('Chữ ký xác thực (HMAC-SHA256)', 'Chu ky xac thuc (HMAC-SHA256)')}: ${signature}`)

  doc.end()
  const buffer = await pdfPromise
  return {
    buffer,
    signature,
    issuedAt: issuedAtIso,
    filename: `invoice-${sanitizePdfFilename(input.orderCode)}.pdf`,
  }
}
