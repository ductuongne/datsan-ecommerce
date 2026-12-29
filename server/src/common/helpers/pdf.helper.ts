import fs from 'node:fs'
import path from 'node:path'
import { createHmac, timingSafeEqual } from 'node:crypto'
import PDFDocument from 'pdfkit'
import QRCode from 'qrcode'
import { envConfig } from '@/config/env.config'

const FONT_DIR_CANDIDATES = [
  path.resolve(process.cwd(), 'assets/fonts'),
  path.resolve(process.cwd(), 'server/assets/fonts'),
  path.resolve(__dirname, '../../../assets/fonts'),
]

function resolveFontPaths(): { regular: string; bold: string } | null {
  for (const dir of FONT_DIR_CANDIDATES) {
    const regular = path.join(dir, 'BeVietnamPro-Regular.ttf')
    const bold = path.join(dir, 'BeVietnamPro-Bold.ttf')
    if (fs.existsSync(regular) && fs.existsSync(bold)) {
      return { regular, bold }
    }
  }
  return null
}

const BOOKING_STATUS_LABELS: Record<string, string> = {
  PENDING_HOLD: 'Đang giữ chỗ',
  CONFIRMED: 'Đã xác nhận',
  CHECKED_IN: 'Đã check-in',
  COMPLETED: 'Hoàn tất',
  CANCELLED: 'Đã hủy',
}

const ORDER_STATUS_LABELS: Record<string, string> = {
  PENDING: 'Chờ xác nhận',
  PENDING_PAYMENT: 'Chờ thanh toán',
  CONFIRMED: 'Đã xác nhận',
  PREPARING: 'Đang chuẩn bị',
  SHIPPING: 'Đang giao hàng',
  DELIVERED: 'Đã giao hàng',
  READY_FOR_PICKUP: 'Sẵn sàng nhận',
  COMPLETED: 'Hoàn tất',
  CANCELLED: 'Đã hủy',
}

const PAYMENT_STATUS_LABELS: Record<string, string> = {
  PENDING: 'Chờ thanh toán',
  PAID: 'Đã thanh toán',
  FAILED: 'Thanh toán lỗi',
  REFUNDED: 'Đã hoàn tiền',
  PARTIALLY_REFUNDED: 'Hoàn tiền một phần',
}

const SPORT_LABELS: Record<string, string> = {
  FOOTBALL: 'Bóng đá',
  BADMINTON: 'Cầu lông',
  PICKLEBALL: 'Pickleball',
  TENNIS: 'Tennis',
  BASKETBALL: 'Bóng rổ',
  VOLLEYBALL: 'Bóng chuyền',
}

const FULFILLMENT_LABELS: Record<string, string> = {
  DELIVERY: 'Giao hàng tận nơi',
  PICKUP_AT_SHOP: 'Nhận tại cửa hàng',
  VENUE_DELIVERY: 'Giao tại sân',
  VENUE_PICKUP: 'Nhận tại sân',
}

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
  const fontPaths = resolveFontPaths()
  if (fontPaths) {
    doc.registerFont('VN-Regular', fontPaths.regular)
    doc.registerFont('VN-Bold', fontPaths.bold)
    return {
      doc,
      fonts: { regular: 'VN-Regular', bold: 'VN-Bold' },
      hasUnicodeFont: true,
    }
  }
  return {
    doc,
    fonts: { regular: 'Helvetica', bold: 'Helvetica-Bold' },
    hasUnicodeFont: false,
  }
}

const PAGE_WIDTH = 595.28
const PAGE_HEIGHT = 841.89
const MARGIN = 48
const CONTENT_WIDTH = PAGE_WIDTH - MARGIN * 2

function drawSectionHeading(
  doc: PDFKit.PDFDocument,
  fonts: { regular: string; bold: string },
  title: string,
  y: number,
  accentColor: string,
): number {
  doc.font(fonts.bold).fontSize(11).fillColor(accentColor).text(title, MARGIN, y, {
    width: CONTENT_WIDTH,
  })
  const lineY = doc.y + 4
  doc
    .moveTo(MARGIN, lineY)
    .lineTo(MARGIN + CONTENT_WIDTH, lineY)
    .strokeColor('#E2E8F0')
    .lineWidth(1)
    .stroke()
  return lineY + 10
}

function drawKeyValueRow(
  doc: PDFKit.PDFDocument,
  fonts: { regular: string; bold: string },
  label: string,
  value: string,
  y: number,
  options?: {
    x?: number
    width?: number
    labelWidth?: number
    valueBold?: boolean
    valueColor?: string
  },
): number {
  const x = options?.x ?? MARGIN
  const width = options?.width ?? CONTENT_WIDTH
  const labelWidth = options?.labelWidth ?? 135
  const valueX = x + labelWidth
  const valueWidth = width - labelWidth

  doc.font(fonts.regular).fontSize(9.5).fillColor('#64748B').text(label, x, y, {
    width: labelWidth - 8,
  })
  const labelBottom = doc.y

  doc
    .font(options?.valueBold ? fonts.bold : fonts.regular)
    .fontSize(9.5)
    .fillColor(options?.valueColor ?? '#0F172A')
    .text(value, valueX, y, {
      width: valueWidth,
    })
  const valueBottom = doc.y

  return Math.max(labelBottom, valueBottom) + 6
}

function measureKeyValueCardHeight(
  doc: PDFKit.PDFDocument,
  fonts: { regular: string; bold: string },
  rows: Array<{ label: string; value: string; valueBold?: boolean }>,
  options?: { width?: number; labelWidth?: number; padY?: number },
): number {
  const width = options?.width ?? CONTENT_WIDTH
  const labelWidth = options?.labelWidth ?? 135
  const padY = options?.padY ?? 14
  const valueWidth = width - labelWidth
  let total = padY
  for (const row of rows) {
    doc.font(fonts.regular).fontSize(9.5)
    const labelH = doc.heightOfString(row.label, { width: labelWidth - 8 })
    doc.font(row.valueBold ? fonts.bold : fonts.regular).fontSize(9.5)
    const valueH = doc.heightOfString(row.value, { width: valueWidth })
    total += Math.max(labelH, valueH) + 6
  }
  return total + 8
}

function drawKeyValueCard(
  doc: PDFKit.PDFDocument,
  fonts: { regular: string; bold: string },
  rows: Array<{
    label: string
    value: string
    valueBold?: boolean
    valueColor?: string
  }>,
  y: number,
): number {
  const cardPadX = 16
  const cardPadY = 14
  const innerWidth = CONTENT_WIDTH - cardPadX * 2
  const cardHeight = measureKeyValueCardHeight(doc, fonts, rows, {
    width: innerWidth,
    padY: cardPadY,
  })
  doc.roundedRect(MARGIN, y, CONTENT_WIDTH, cardHeight, 8).fill('#F8FAFC')
  let rowY = y + cardPadY
  for (const row of rows) {
    rowY = drawKeyValueRow(doc, fonts, row.label, row.value, rowY, {
      x: MARGIN + cardPadX,
      width: innerWidth,
      valueBold: row.valueBold,
      valueColor: row.valueColor,
    })
  }
  return y + cardHeight
}

function drawAmountRow(
  doc: PDFKit.PDFDocument,
  fonts: { regular: string; bold: string },
  label: string,
  amountText: string,
  y: number,
  options?: {
    bold?: boolean
    fontSize?: number
    labelColor?: string
    valueColor?: string
  },
): number {
  const fontSize = options?.fontSize ?? 10
  const fontName = options?.bold ? fonts.bold : fonts.regular
  doc
    .font(fontName)
    .fontSize(fontSize)
    .fillColor(options?.labelColor ?? '#334155')
    .text(label, MARGIN + 16, y, { width: CONTENT_WIDTH - 190 })
  doc
    .font(fontName)
    .fontSize(fontSize)
    .fillColor(options?.valueColor ?? '#0F172A')
    .text(amountText, MARGIN + CONTENT_WIDTH - 176, y, {
      width: 160,
      align: 'right',
    })
  return y + fontSize + 10
}

function drawFooter(
  doc: PDFKit.PDFDocument,
  fonts: { regular: string; bold: string },
  text: string,
): void {
  const footerY = PAGE_HEIGHT - 52
  doc
    .moveTo(MARGIN, footerY - 8)
    .lineTo(MARGIN + CONTENT_WIDTH, footerY - 8)
    .strokeColor('#E2E8F0')
    .lineWidth(0.75)
    .stroke()
  doc
    .font(fonts.regular)
    .fontSize(8)
    .fillColor('#94A3B8')
    .text(text, MARGIN, footerY, {
      width: CONTENT_WIDTH,
      align: 'center',
    })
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

  const accent = '#047857'
  const accentSoft = '#ECFDF5'

  // Top accent bar
  doc.rect(0, 0, PAGE_WIDTH, 8).fill(accent)

  // Header
  doc.font(fonts.bold).fontSize(22).fillColor(accent).text('DatSanVN', MARGIN, 36)
  doc
    .font(fonts.regular)
    .fontSize(9)
    .fillColor('#64748B')
    .text(t('Hệ thống đặt sân thể thao trực tuyến', 'He thong dat san the thao truc tuyen'), MARGIN, 64)

  doc
    .font(fonts.bold)
    .fontSize(15)
    .fillColor('#0F172A')
    .text(t('HÓA ĐƠN & VÉ ĐẶT SÂN', 'HOA DON & VE DAT SAN'), MARGIN + 220, 36, {
      width: CONTENT_WIDTH - 220,
      align: 'right',
    })
  doc
    .font(fonts.bold)
    .fontSize(10)
    .fillColor(accent)
    .text(`${t('Mã đặt sân', 'Ma dat san')}: ${input.bookingCode}`, MARGIN + 220, 58, {
      width: CONTENT_WIDTH - 220,
      align: 'right',
    })
  doc
    .font(fonts.regular)
    .fontSize(9)
    .fillColor('#64748B')
    .text(`${t('Ngày phát hành', 'Ngay phat hanh')}: ${formatDateTimeVn(input.issuedAt)}`, MARGIN + 220, 74, {
      width: CONTENT_WIDTH - 220,
      align: 'right',
    })

  let y = 104
  doc
    .moveTo(MARGIN, y)
    .lineTo(MARGIN + CONTENT_WIDTH, y)
    .strokeColor('#E2E8F0')
    .lineWidth(1)
    .stroke()
  y += 20

  // Venue & Customer info card
  y = drawSectionHeading(
    doc,
    fonts,
    t('THÔNG TIN SÂN & KHÁCH HÀNG', 'THONG TIN SAN & KHACH HANG'),
    y,
    accent,
  )

  const sportLabel = hasUnicodeFont
    ? (SPORT_LABELS[input.sportType] ?? input.sportType)
    : input.sportType
  const statusLabel = hasUnicodeFont
    ? (BOOKING_STATUS_LABELS[input.status] ?? input.status)
    : input.status
  const paymentLabel = hasUnicodeFont
    ? (PAYMENT_STATUS_LABELS[input.paymentStatus] ?? input.paymentStatus)
    : input.paymentStatus

  y = drawKeyValueCard(
    doc,
    fonts,
    [
      { label: t('Cụm sân', 'Cum san'), value: input.venueName, valueBold: true },
      { label: t('Địa chỉ', 'Dia chi'), value: input.venueAddress },
      { label: t('Sân con', 'San con'), value: `${input.courtName} (${sportLabel})` },
      { label: t('Khách hàng', 'Khach hang'), value: input.customerName, valueBold: true },
      {
        label: t('Ngày & giờ chơi', 'Ngay & gio choi'),
        value: `${formatDateVi(input.bookingDate)}  |  ${formatTimeUtc(input.startTime)} - ${formatTimeUtc(input.endTime)}`,
        valueBold: true,
        valueColor: accent,
      },
      { label: t('Trạng thái đặt sân', 'Trang thai dat san'), value: statusLabel },
      {
        label: t('Trạng thái thanh toán', 'Trang thai thanh toan'),
        value: paymentLabel,
        valueBold: true,
        valueColor: input.paymentStatus === 'PAID' ? accent : '#0F172A',
      },
    ],
    y,
  )

  y += 24

  // Payment details
  y = drawSectionHeading(
    doc,
    fonts,
    t('CHI TIẾT THANH TOÁN', 'CHI TIET THANH TOAN'),
    y,
    accent,
  )

  y = drawAmountRow(
    doc,
    fonts,
    t('Giá sân', 'Gia san'),
    formatVnd(input.courtPrice, hasUnicodeFont),
    y,
  )
  y = drawAmountRow(
    doc,
    fonts,
    t('Giảm giá voucher', 'Giam gia voucher'),
    `-${formatVnd(input.voucherDiscount, hasUnicodeFont)}`,
    y,
    { labelColor: '#475569', valueColor: input.voucherDiscount > 0n ? accent : '#475569' },
  )

  // Total highlight box
  const totalBoxY = y + 4
  doc.roundedRect(MARGIN, totalBoxY, CONTENT_WIDTH, 40, 8).fill(accentSoft)
  drawAmountRow(
    doc,
    fonts,
    t('Tổng thanh toán', 'Tong thanh toan'),
    formatVnd(input.finalAmount, hasUnicodeFont),
    totalBoxY + 13,
    { bold: true, fontSize: 12, labelColor: '#0F172A', valueColor: accent },
  )

  y = totalBoxY + 64

  // QR Check-in box
  const qrBoxHeight = 152
  doc
    .roundedRect(MARGIN, y, CONTENT_WIDTH, qrBoxHeight, 8)
    .fillAndStroke('#FFFFFF', '#E2E8F0')
  doc.image(qrBuffer, MARGIN + 18, y + 16, { width: 120, height: 120 })
  doc
    .font(fonts.bold)
    .fontSize(11)
    .fillColor('#0F172A')
    .text(t('MÃ QR CHECK-IN TẠI SÂN', 'MA QR CHECK-IN TAI SAN'), MARGIN + 160, y + 36, {
      width: CONTENT_WIDTH - 180,
    })
  doc
    .font(fonts.regular)
    .fontSize(9.5)
    .fillColor('#475569')
    .text(
      t(
        'Vui lòng xuất trình mã QR này cho nhân viên lễ tân khi đến sân để check-in nhanh chóng.',
        'Vui long xuat trinh ma QR nay cho nhan vien le tan khi den san de check-in nhanh chong.',
      ),
      MARGIN + 160,
      y + 58,
      { width: CONTENT_WIDTH - 180, lineGap: 3 },
    )
  doc
    .font(fonts.bold)
    .fontSize(9.5)
    .fillColor(accent)
    .text(`${t('Mã đặt sân', 'Ma dat san')}: ${input.bookingCode}`, MARGIN + 160, y + 108, {
      width: CONTENT_WIDTH - 180,
    })

  drawFooter(
    doc,
    fonts,
    t(
      'DatSanVN · Hóa đơn điện tử được phát hành tự động',
      'DatSanVN · Hoa don dien tu duoc phat hanh tu dong',
    ),
  )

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

  const accent = '#C2410C'
  const accentSoft = '#FFF7ED'

  // Top accent bar
  doc.rect(0, 0, PAGE_WIDTH, 8).fill(accent)

  // Header
  doc.font(fonts.bold).fontSize(22).fillColor(accent).text('DatSanVN', MARGIN, 36)
  doc
    .font(fonts.regular)
    .fontSize(9)
    .fillColor('#64748B')
    .text(t('Cửa hàng & cho thuê dụng cụ thể thao', 'Cua hang & cho thue dung cu the thao'), MARGIN, 64)

  doc
    .font(fonts.bold)
    .fontSize(15)
    .fillColor('#0F172A')
    .text(t('HÓA ĐƠN ĐIỆN TỬ', 'HOA DON DIEN TU'), MARGIN + 220, 36, {
      width: CONTENT_WIDTH - 220,
      align: 'right',
    })
  doc
    .font(fonts.bold)
    .fontSize(10)
    .fillColor(accent)
    .text(`${t('Mã đơn hàng', 'Ma don hang')}: ${input.orderCode}`, MARGIN + 220, 58, {
      width: CONTENT_WIDTH - 220,
      align: 'right',
    })
  doc
    .font(fonts.regular)
    .fontSize(9)
    .fillColor('#64748B')
    .text(`${t('Ngày phát hành', 'Ngay phat hanh')}: ${formatDateTimeVn(input.issuedAt)}`, MARGIN + 220, 74, {
      width: CONTENT_WIDTH - 220,
      align: 'right',
    })

  let y = 104
  doc
    .moveTo(MARGIN, y)
    .lineTo(MARGIN + CONTENT_WIDTH, y)
    .strokeColor('#E2E8F0')
    .lineWidth(1)
    .stroke()
  y += 20

  // Customer info
  y = drawSectionHeading(
    doc,
    fonts,
    t('THÔNG TIN ĐƠN HÀNG & KHÁCH HÀNG', 'THONG TIN DON HANG & KHACH HANG'),
    y,
    accent,
  )

  const fulfillmentLabel = hasUnicodeFont
    ? (FULFILLMENT_LABELS[input.fulfillmentType] ?? input.fulfillmentType)
    : input.fulfillmentType
  const statusLabel = hasUnicodeFont
    ? (ORDER_STATUS_LABELS[input.status] ?? input.status)
    : input.status
  const paymentLabel = hasUnicodeFont
    ? (PAYMENT_STATUS_LABELS[input.paymentStatus] ?? input.paymentStatus)
    : input.paymentStatus

  y = drawKeyValueCard(
    doc,
    fonts,
    [
      { label: t('Cửa hàng', 'Cua hang'), value: input.shopName, valueBold: true },
      {
        label: t('Khách hàng', 'Khach hang'),
        value: `${input.customerName}  |  ${input.customerPhone}`,
        valueBold: true,
      },
      { label: t('Hình thức nhận', 'Hinh thuc nhan'), value: fulfillmentLabel },
      { label: t('Địa chỉ', 'Dia chi'), value: input.deliveryAddress },
      {
        label: t('Trạng thái đơn', 'Trang thai don'),
        value: `${statusLabel}  |  ${paymentLabel}`,
      },
    ],
    y,
  )

  y += 22

  // Items table
  y = drawSectionHeading(
    doc,
    fonts,
    t('DANH SÁCH SẢN PHẨM', 'DANH SACH SAN PHAM'),
    y,
    accent,
  )

  doc.rect(MARGIN, y, CONTENT_WIDTH, 26).fill('#F1F5F9')
  doc.font(fonts.bold).fontSize(9).fillColor('#475569')
  doc.text(t('Sản phẩm', 'San pham'), MARGIN + 10, y + 8, { width: 210 })
  doc.text(t('Hình thức', 'Hinh thuc'), MARGIN + 225, y + 8, { width: 85 })
  doc.text(t('SL', 'SL'), MARGIN + 312, y + 8, { width: 32, align: 'right' })
  doc.text(t('Đơn giá', 'Don gia'), MARGIN + 348, y + 8, { width: 70, align: 'right' })
  doc.text(t('Thành tiền', 'Thanh tien'), MARGIN + 422, y + 8, {
    width: CONTENT_WIDTH - 432,
    align: 'right',
  })
  y += 32

  for (const item of input.items) {
    const lineTotal =
      item.unitPrice *
      BigInt(item.quantity) *
      BigInt(item.itemType === 'RENTAL' ? item.rentalSlots : 1)
    const unitLabel =
      item.itemType === 'RENTAL'
        ? t(`Thuê ${item.rentalSlots} ca`, `Thue ${item.rentalSlots} ca`)
        : t('Mua', 'Mua')

    doc.font(fonts.regular).fontSize(9.5).fillColor('#0F172A')
    const startY = y
    doc.text(item.productName, MARGIN + 10, startY, { width: 210 })
    const nameBottom = doc.y
    doc.fillColor('#475569').text(unitLabel, MARGIN + 225, startY, { width: 85 })
    doc.text(String(item.quantity), MARGIN + 312, startY, { width: 32, align: 'right' })
    doc.text(formatVnd(item.unitPrice, hasUnicodeFont), MARGIN + 348, startY, {
      width: 70,
      align: 'right',
    })
    doc.font(fonts.bold).fillColor('#0F172A').text(
      formatVnd(lineTotal, hasUnicodeFont),
      MARGIN + 422,
      startY,
      { width: CONTENT_WIDTH - 432, align: 'right' },
    )

    y = Math.max(nameBottom, startY + 14) + 8
    doc
      .moveTo(MARGIN, y)
      .lineTo(MARGIN + CONTENT_WIDTH, y)
      .strokeColor('#E2E8F0')
      .lineWidth(0.5)
      .stroke()
    y += 8
  }

  y += 8

  // Summary
  y = drawAmountRow(
    doc,
    fonts,
    t('Tạm tính', 'Tam tinh'),
    formatVnd(input.itemsSubTotal, hasUnicodeFont),
    y,
  )
  y = drawAmountRow(
    doc,
    fonts,
    t('Phí vận chuyển', 'Phi van chuyen'),
    formatVnd(input.shippingFee, hasUnicodeFont),
    y,
  )
  y = drawAmountRow(
    doc,
    fonts,
    t('Giảm giá voucher', 'Giam gia voucher'),
    `-${formatVnd(input.voucherDiscount, hasUnicodeFont)}`,
    y,
    { labelColor: '#475569', valueColor: input.voucherDiscount > 0n ? accent : '#475569' },
  )

  const totalBoxY = y + 4
  doc.roundedRect(MARGIN, totalBoxY, CONTENT_WIDTH, 40, 8).fill(accentSoft)
  drawAmountRow(
    doc,
    fonts,
    t('Tổng thanh toán', 'Tong thanh toan'),
    formatVnd(input.finalTotal, hasUnicodeFont),
    totalBoxY + 13,
    { bold: true, fontSize: 12, labelColor: '#0F172A', valueColor: accent },
  )

  y = totalBoxY + 60

  // QR lookup box
  const qrBoxHeight = 128
  if (y + qrBoxHeight < PAGE_HEIGHT - 70) {
    doc
      .roundedRect(MARGIN, y, CONTENT_WIDTH, qrBoxHeight, 8)
      .fillAndStroke('#FFFFFF', '#E2E8F0')
    doc.image(qrBuffer, MARGIN + 18, y + 14, { width: 100, height: 100 })
    doc
      .font(fonts.bold)
      .fontSize(10.5)
      .fillColor('#0F172A')
      .text(t('MÃ QR TRA CỨU ĐƠN HÀNG', 'MA QR TRA CUU DON HANG'), MARGIN + 140, y + 32, {
        width: CONTENT_WIDTH - 160,
      })
    doc
      .font(fonts.regular)
      .fontSize(9)
      .fillColor('#475569')
      .text(
        t(
          'Quét mã QR để xem nhanh thông tin đơn hàng và trạng thái thanh toán.',
          'Quet ma QR de xem nhanh thong tin don hang va trang thai thanh toan.',
        ),
        MARGIN + 140,
        y + 52,
        { width: CONTENT_WIDTH - 160, lineGap: 3 },
      )
    doc
      .font(fonts.bold)
      .fontSize(9.5)
      .fillColor(accent)
      .text(`${t('Mã đơn hàng', 'Ma don hang')}: ${input.orderCode}`, MARGIN + 140, y + 92, {
        width: CONTENT_WIDTH - 160,
      })
  }

  drawFooter(
    doc,
    fonts,
    t(
      'DatSanVN · Hóa đơn điện tử được phát hành tự động',
      'DatSanVN · Hoa don dien tu duoc phat hanh tu dong',
    ),
  )

  doc.end()
  const buffer = await pdfPromise
  return {
    buffer,
    signature,
    issuedAt: issuedAtIso,
    filename: `invoice-${sanitizePdfFilename(input.orderCode)}.pdf`,
  }
}
