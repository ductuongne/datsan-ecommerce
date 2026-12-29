import { mailConfig } from '@/config/mail.config'
import { createLogger } from '@/common/logger'

const logger = createLogger('MailService')

const COLORS = {
  primary: '#0F172A',
  secondary: '#475569',
  muted: '#64748B',
  background: '#F1F5F9',
  surface: '#FFFFFF',
  surfaceSubtle: '#F8FAFC',
  border: '#E2E8F0',
  booking: '#047857',
  bookingSoft: '#ECFDF5',
  shop: '#C2410C',
  shopSoft: '#FFF7ED',
  error: '#B91C1C',
  errorSoft: '#FEF2F2',
} as const

const FONT_SANS =
  "'Be Vietnam Pro', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif"
const FONT_MONO =
  "'JetBrains Mono', 'SFMono-Regular', Menlo, Monaco, Consolas, 'Liberation Mono', monospace"

type EmailTone = 'booking' | 'shop'

interface InfoRow {
  label: string
  value: string
  mono?: boolean
  highlightColor?: string
  isTotal?: boolean
}

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
}

function sanitizeHttpUrl(url: string): string {
  if (!url.startsWith('https://') && !url.startsWith('http://')) {
    throw new Error('Invalid URL protocol')
  }
  return escapeHtml(url)
}

function formatVndMail(amount: bigint): string {
  return `${amount.toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.')} đ`
}

function getTonePalette(tone: EmailTone): { accent: string; soft: string } {
  return tone === 'booking'
    ? { accent: COLORS.booking, soft: COLORS.bookingSoft }
    : { accent: COLORS.shop, soft: COLORS.shopSoft }
}

function renderPrimaryButton(label: string, safeUrl: string, accentColor: string): string {
  return `
    <table role="presentation" cellspacing="0" cellpadding="0" border="0" style="margin:24px 0 12px 0;">
      <tr>
        <td align="center" bgcolor="${accentColor}" style="border-radius:8px;">
          <a href="${safeUrl}" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:13px 26px;font-family:${FONT_SANS};font-size:15px;font-weight:700;line-height:1.2;color:#FFFFFF;text-decoration:none;border-radius:8px;">
            ${escapeHtml(label)}
          </a>
        </td>
      </tr>
    </table>
    <p style="margin:0 0 20px 0;font-family:${FONT_SANS};font-size:12px;line-height:1.5;color:${COLORS.muted};word-break:break-all;">
      Nếu nút không hoạt động, hãy sao chép liên kết sau vào trình duyệt:<br />
      <a href="${safeUrl}" target="_blank" rel="noopener noreferrer" style="color:${accentColor};text-decoration:underline;">${safeUrl}</a>
    </p>
  `
}

function renderInfoRows(rows: InfoRow[]): string {
  const rowsHtml = rows
    .map((row, index) => {
      const borderTop =
        index === 0
          ? ''
          : row.isTotal
            ? `border-top:2px solid ${COLORS.border};`
            : `border-top:1px solid ${COLORS.border};`
      const padding = row.isTotal ? '14px 0 4px 0' : '10px 0'
      const valueFont = row.mono ? FONT_MONO : FONT_SANS
      const valueSize = row.isTotal ? '16px' : '14px'
      const valueColor = row.highlightColor ?? COLORS.primary

      return `
        <tr>
          <td style="${borderTop}padding:${padding};font-family:${FONT_SANS};font-size:14px;line-height:1.5;color:${COLORS.secondary};vertical-align:top;">
            ${escapeHtml(row.label)}
          </td>
          <td align="right" style="${borderTop}padding:${padding};padding-left:16px;font-family:${valueFont};font-size:${valueSize};font-weight:700;line-height:1.5;color:${valueColor};vertical-align:top;">
            ${row.value}
          </td>
        </tr>
      `
    })
    .join('')

  return `
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin:20px 0;background-color:${COLORS.surfaceSubtle};border:1px solid ${COLORS.border};border-radius:10px;">
      <tr>
        <td style="padding:12px 18px;">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
            ${rowsHtml}
          </table>
        </td>
      </tr>
    </table>
  `
}

function renderCallout(contentHtml: string, borderColor: string, bgColor: string): string {
  return `
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin:18px 0 0 0;background-color:${bgColor};border-left:3px solid ${borderColor};border-radius:8px;">
      <tr>
        <td style="padding:12px 16px;font-family:${FONT_SANS};font-size:13px;line-height:1.6;color:${COLORS.primary};">
          ${contentHtml}
        </td>
      </tr>
    </table>
  `
}

function renderEmailLayout(params: {
  tone: EmailTone
  badge: string
  preheader: string
  title: string
  bodyHtml: string
}): string {
  const { accent, soft } = getTonePalette(params.tone)
  const safeSender = escapeHtml(mailConfig.senderName)
  const safeBadge = escapeHtml(params.badge)
  const safePreheader = escapeHtml(params.preheader)
  const safeTitle = escapeHtml(params.title)
  const year = new Date().getFullYear()

  return `<!DOCTYPE html>
<html lang="vi">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta name="x-apple-disable-message-reformatting" />
  <title>${safeTitle} - ${safeSender}</title>
</head>
<body style="margin:0;padding:0;background-color:${COLORS.background};font-family:${FONT_SANS};color:${COLORS.primary};-webkit-font-smoothing:antialiased;">
  <div style="display:none;font-size:1px;line-height:1px;max-height:0;max-width:0;opacity:0;overflow:hidden;mso-hide:all;">
    ${safePreheader}
  </div>
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" bgcolor="${COLORS.background}" style="background-color:${COLORS.background};padding:28px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width:560px;background-color:${COLORS.surface};border:1px solid ${COLORS.border};border-radius:12px;overflow:hidden;">
          <tr>
            <td height="4" bgcolor="${accent}" style="background-color:${accent};font-size:0;line-height:0;">&nbsp;</td>
          </tr>
          <tr>
            <td style="padding:20px 28px;border-bottom:1px solid ${COLORS.border};">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
                <tr>
                  <td align="left" valign="middle" style="font-family:${FONT_SANS};font-size:18px;font-weight:700;letter-spacing:-0.02em;color:${COLORS.primary};">
                    <span style="display:inline-block;width:10px;height:10px;border-radius:3px;background-color:${accent};margin-right:8px;vertical-align:middle;"></span>${safeSender}
                  </td>
                  <td align="right" valign="middle">
                    <span style="display:inline-block;padding:4px 10px;background-color:${soft};color:${accent};font-family:${FONT_SANS};font-size:11px;font-weight:700;letter-spacing:0.04em;border-radius:6px;text-transform:uppercase;">
                      ${safeBadge}
                    </span>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td style="padding:28px 28px 24px 28px;">
              <h1 style="margin:0 0 14px 0;font-family:${FONT_SANS};font-size:22px;font-weight:700;line-height:1.35;letter-spacing:-0.01em;color:${COLORS.primary};">
                ${safeTitle}
              </h1>
              ${params.bodyHtml}
            </td>
          </tr>
          <tr>
            <td bgcolor="${COLORS.surfaceSubtle}" style="background-color:${COLORS.surfaceSubtle};padding:16px 28px;border-top:1px solid ${COLORS.border};">
              <p style="margin:0;font-family:${FONT_SANS};font-size:12px;line-height:1.6;color:${COLORS.muted};">
                Email này được gửi tự động từ hệ thống <strong>${safeSender}</strong>. Vui lòng không trả lời trực tiếp email này.
              </p>
            </td>
          </tr>
        </table>
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width:560px;">
          <tr>
            <td align="center" style="padding:16px 12px 4px 12px;font-family:${FONT_SANS};font-size:12px;line-height:1.5;color:${COLORS.muted};">
              &copy; ${year} ${safeSender} &bull; Nền tảng đặt sân thể thao &amp; dụng cụ chính hãng
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`
}

async function sendViaBrevo(to: string, subject: string, htmlContent: string) {
  if (!mailConfig.brevoApiKey || !mailConfig.senderEmail) {
    logger.warn({ to, subject }, 'Chưa cấu hình Brevo API Key/Sender Email - bỏ qua gửi mail thực')
    return { skipped: true }
  }

  const response = await fetch(mailConfig.brevoEndpoint, {
    method: 'POST',
    signal: AbortSignal.timeout(10_000),
    headers: {
      accept: 'application/json',
      'api-key': mailConfig.brevoApiKey,
      'content-type': 'application/json',
    },
    body: JSON.stringify({
      sender: {
        name: mailConfig.senderName,
        email: mailConfig.senderEmail,
      },
      to: [{ email: to }],
      subject,
      htmlContent,
    }),
  })

  if (!response.ok) {
    const errorBody = await response.text()
    throw new Error(`Brevo send failed (${response.status}): ${errorBody}`)
  }

  return response.json()
}

export const sendVerificationEmail = async (to: string, code: string) => {
  const safeCode = escapeHtml(code)
  const safeSender = escapeHtml(mailConfig.senderName)

  const bodyHtml = `
    <p style="margin:0 0 18px 0;font-family:${FONT_SANS};font-size:15px;line-height:1.6;color:${COLORS.secondary};">
      Sử dụng mã OTP bên dưới để hoàn tất xác thực tài khoản của bạn trên <strong>${safeSender}</strong>:
    </p>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin:20px 0;">
      <tr>
        <td align="center" bgcolor="${COLORS.bookingSoft}" style="background-color:${COLORS.bookingSoft};border:1px dashed ${COLORS.booking};border-radius:10px;padding:20px 16px;">
          <div style="font-family:${FONT_MONO};font-size:34px;font-weight:700;letter-spacing:10px;line-height:1.2;color:${COLORS.booking};padding-left:10px;">
            ${safeCode}
          </div>
          <div style="margin-top:8px;font-family:${FONT_SANS};font-size:12px;color:${COLORS.secondary};">
            Có hiệu lực trong <strong>10 phút</strong>
          </div>
        </td>
      </tr>
    </table>
    ${renderCallout(
      '<strong>Lưu ý bảo mật:</strong> Tuyệt đối không chia sẻ mã xác thực này cho bất kỳ ai, kể cả nhân viên hỗ trợ. Nếu bạn không yêu cầu mã này, hãy bỏ qua email.',
      COLORS.error,
      COLORS.errorSoft,
    )}
  `

  const html = renderEmailLayout({
    tone: 'booking',
    badge: 'Xác thực OTP',
    preheader: `Mã OTP xác thực tài khoản ${mailConfig.senderName} của bạn (hiệu lực 10 phút).`,
    title: 'Mã xác thực tài khoản',
    bodyHtml,
  })

  return sendViaBrevo(to, `Mã xác thực OTP - ${mailConfig.senderName}`, html)
}

export const sendAbandonedCartReminderEmail = async (
  to: string,
  fullName: string,
  itemCount: number,
  checkoutUrl: string,
) => {
  const safeFullName = escapeHtml(fullName)
  const safeCheckoutUrl = sanitizeHttpUrl(checkoutUrl)

  const bodyHtml = `
    <p style="margin:0 0 14px 0;font-family:${FONT_SANS};font-size:15px;line-height:1.6;color:${COLORS.secondary};">
      Xin chào <strong style="color:${COLORS.primary};">${safeFullName}</strong>,
    </p>
    <p style="margin:0 0 18px 0;font-family:${FONT_SANS};font-size:15px;line-height:1.6;color:${COLORS.secondary};">
      Bạn vẫn còn dụng cụ thể thao đang chờ hoàn tất trong giỏ hàng. Thanh toán sớm để giữ tồn kho và nhận ưu đãi tốt nhất nhé!
    </p>
    ${renderInfoRows([
      {
        label: 'Sản phẩm trong giỏ',
        value: `${itemCount} sản phẩm`,
        highlightColor: COLORS.shop,
      },
      {
        label: 'Trạng thái',
        value: 'Đang chờ thanh toán',
      },
    ])}
    ${renderPrimaryButton('Hoàn tất đơn hàng ngay', safeCheckoutUrl, COLORS.shop)}
    ${renderCallout(
      '<strong>Mẹo tiết kiệm:</strong> Áp dụng mã ưu đãi khung giờ thấp điểm hoặc voucher giới thiệu bạn bè ngay tại bước thanh toán.',
      COLORS.shop,
      COLORS.shopSoft,
    )}
  `

  const html = renderEmailLayout({
    tone: 'shop',
    badge: 'Giỏ hàng',
    preheader: `Bạn còn ${itemCount} sản phẩm thể thao đang chờ hoàn tất thanh toán.`,
    title: 'Giỏ hàng của bạn đang chờ!',
    bodyHtml,
  })

  return sendViaBrevo(to, `Giỏ hàng của bạn đang chờ - ${mailConfig.senderName}`, html)
}

export const sendBookingConfirmationEmail = async (params: {
  to: string
  fullName: string
  bookingCode: string
  venueName: string
  courtName: string
  bookingDateLabel: string
  timeRangeLabel: string
  finalAmount: bigint
  ticketUrl: string
}) => {
  const safeName = escapeHtml(params.fullName)
  const safeCode = escapeHtml(params.bookingCode)
  const safeVenue = escapeHtml(params.venueName)
  const safeCourt = escapeHtml(params.courtName)
  const safeDate = escapeHtml(params.bookingDateLabel)
  const safeTime = escapeHtml(params.timeRangeLabel)
  const safeTicketUrl = sanitizeHttpUrl(params.ticketUrl)

  const bodyHtml = `
    <p style="margin:0 0 14px 0;font-family:${FONT_SANS};font-size:15px;line-height:1.6;color:${COLORS.secondary};">
      Xin chào <strong style="color:${COLORS.primary};">${safeName}</strong>,
    </p>
    <p style="margin:0 0 6px 0;font-family:${FONT_SANS};font-size:15px;line-height:1.6;color:${COLORS.secondary};">
      Lịch đặt sân của bạn đã được thanh toán và xác nhận thành công. Vui lòng xuất trình vé QR tại quầy khi đến sân.
    </p>
    ${renderInfoRows([
      { label: 'Mã đặt sân', value: safeCode, mono: true },
      { label: 'Cụm sân', value: safeVenue },
      { label: 'Sân thi đấu', value: safeCourt },
      { label: 'Ngày chơi', value: safeDate },
      { label: 'Khung giờ', value: safeTime, mono: true },
      {
        label: 'Đã thanh toán',
        value: escapeHtml(formatVndMail(params.finalAmount)),
        mono: true,
        highlightColor: COLORS.booking,
        isTotal: true,
      },
    ])}
    ${renderPrimaryButton('Mở vé QR check-in', safeTicketUrl, COLORS.booking)}
    ${renderCallout(
      '<strong>Ưu đãi dành cho bạn:</strong> Chia sẻ link giới thiệu trong trang tài khoản cho đồng đội để nhận ngay voucher thưởng <strong>50.000 đ</strong> khi họ hoàn tất giao dịch đầu tiên.',
      COLORS.booking,
      COLORS.bookingSoft,
    )}
  `

  const html = renderEmailLayout({
    tone: 'booking',
    badge: 'Đặt sân thành công',
    preheader: `Vé đặt sân ${params.bookingCode} tại ${params.venueName} (${params.bookingDateLabel} • ${params.timeRangeLabel}) đã sẵn sàng.`,
    title: 'Xác nhận đặt sân thành công',
    bodyHtml,
  })

  return sendViaBrevo(
    params.to,
    `Xác nhận đặt sân ${params.bookingCode} - ${mailConfig.senderName}`,
    html,
  )
}

export const sendOrderConfirmationEmail = async (params: {
  to: string
  fullName: string
  orderCode: string
  finalTotal: bigint
  orderUrl: string
}) => {
  const safeName = escapeHtml(params.fullName)
  const safeCode = escapeHtml(params.orderCode)
  const safeOrderUrl = sanitizeHttpUrl(params.orderUrl)
  const safeSender = escapeHtml(mailConfig.senderName)

  const bodyHtml = `
    <p style="margin:0 0 14px 0;font-family:${FONT_SANS};font-size:15px;line-height:1.6;color:${COLORS.secondary};">
      Xin chào <strong style="color:${COLORS.primary};">${safeName}</strong>,
    </p>
    <p style="margin:0 0 6px 0;font-family:${FONT_SANS};font-size:15px;line-height:1.6;color:${COLORS.secondary};">
      Đơn hàng dụng cụ thể thao của bạn đã được thanh toán thành công và chuyển tới cửa hàng để chuẩn bị.
    </p>
    ${renderInfoRows([
      { label: 'Mã đơn hàng', value: safeCode, mono: true },
      { label: 'Trạng thái thanh toán', value: 'Đã thanh toán' },
      {
        label: 'Tổng thanh toán',
        value: escapeHtml(formatVndMail(params.finalTotal)),
        mono: true,
        highlightColor: COLORS.shop,
        isTotal: true,
      },
    ])}
    ${renderPrimaryButton('Theo dõi đơn hàng', safeOrderUrl, COLORS.shop)}
    ${renderCallout(
      `Cảm ơn bạn đã tin tưởng mua sắm tại <strong>${safeSender}</strong>. Bạn có thể theo dõi tiến độ đóng gói và giao nhận trực tiếp trong mục Đơn hàng của tôi.`,
      COLORS.shop,
      COLORS.shopSoft,
    )}
  `

  const html = renderEmailLayout({
    tone: 'shop',
    badge: 'Đơn hàng xác nhận',
    preheader: `Đơn hàng ${params.orderCode} (${formatVndMail(params.finalTotal)}) đã được thanh toán thành công.`,
    title: 'Xác nhận đơn hàng thành công',
    bodyHtml,
  })

  return sendViaBrevo(
    params.to,
    `Xác nhận đơn hàng ${params.orderCode} - ${mailConfig.senderName}`,
    html,
  )
}
