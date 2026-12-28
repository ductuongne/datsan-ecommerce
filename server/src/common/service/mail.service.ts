import { mailConfig } from '@/config/mail.config'
import { createLogger } from '@/common/logger'

const logger = createLogger('MailService')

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
  const html = `
    <div style="font-family:Arial,sans-serif;max-width:480px;margin:auto;padding:24px;border:1px solid #e5e7eb;border-radius:8px">
      <h2 style="color:#0f172a">Mã xác thực OTP</h2>
      <p style="color:#334155">Sử dụng mã dưới đây để xác thực tài khoản trên ${mailConfig.senderName}:</p>
      <div style="font-size:34px;font-weight:bold;letter-spacing:8px;text-align:center;color:#059669;padding:16px 0">${code}</div>
      <p style="color:#64748b;font-size:13px">Mã có hiệu lực trong <strong>10 phút</strong>. Không chia sẻ mã này cho bất kỳ ai.</p>
    </div>
  `
  return sendViaBrevo(to, `Mã xác thực OTP - ${mailConfig.senderName}`, html)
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
    throw new Error('Invalid checkout URL protocol')
  }
  return escapeHtml(url)
}

export const sendAbandonedCartReminderEmail = async (
  to: string,
  fullName: string,
  itemCount: number,
  checkoutUrl: string,
) => {
  const safeFullName = escapeHtml(fullName)
  const safeCheckoutUrl = sanitizeHttpUrl(checkoutUrl)
  const html = `
    <div style="font-family:Arial,sans-serif;max-width:520px;margin:auto;padding:24px;border:1px solid #e5e7eb;border-radius:8px">
      <h2 style="color:#0f172a">Xin chào ${safeFullName},</h2>
      <p style="color:#334155">Bạn vẫn còn <strong>${itemCount} dụng cụ thể thao</strong> đang chờ trong giỏ hàng.</p>
      <p style="margin:20px 0">
        <a href="${safeCheckoutUrl}" style="background:#059669;color:#ffffff;padding:12px 20px;text-decoration:none;border-radius:6px;font-weight:bold">
          Hoàn tất đơn hàng ngay
        </a>
      </p>
      <p style="color:#64748b;font-size:13px">Đừng bỏ lỡ ưu đãi khung giờ thấp điểm và mã giới thiệu đội bạn nhé!</p>
    </div>
  `
  return sendViaBrevo(to, `Giỏ hàng của bạn đang chờ - ${mailConfig.senderName}`, html)
}

function formatVndMail(amount: bigint): string {
  return `${amount.toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.')} đ`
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

  const html = `
    <div style="font-family:Arial,sans-serif;max-width:540px;margin:auto;padding:24px;border:1px solid #e2e8f0;border-radius:8px">
      <h2 style="color:#047857;margin-top:0">Xác nhận đặt sân thành công</h2>
      <p style="color:#334155">Xin chào <strong>${safeName}</strong>, lịch đặt sân của bạn đã được thanh toán và xác nhận.</p>
      <div style="background:#f8fafc;padding:16px;border-radius:6px;margin:16px 0;font-size:14px;color:#0f172a">
        <p style="margin:4px 0"><strong>Mã đặt sân:</strong> ${safeCode}</p>
        <p style="margin:4px 0"><strong>Cụm sân:</strong> ${safeVenue} - ${safeCourt}</p>
        <p style="margin:4px 0"><strong>Thời gian:</strong> ${safeDate} | ${safeTime}</p>
        <p style="margin:4px 0"><strong>Đã thanh toán:</strong> ${formatVndMail(params.finalAmount)}</p>
      </div>
      <p style="margin:20px 0">
        <a href="${safeTicketUrl}" style="background:#047857;color:#ffffff;padding:12px 20px;text-decoration:none;border-radius:6px;font-weight:bold">
          Mở vé QR check-in
        </a>
      </p>
      <p style="color:#64748b;font-size:13px">Mẹo: Mời thêm đội bạn qua link giới thiệu trong tài khoản để nhận voucher thưởng 50.000 đ!</p>
    </div>
  `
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

  const html = `
    <div style="font-family:Arial,sans-serif;max-width:540px;margin:auto;padding:24px;border:1px solid #e2e8f0;border-radius:8px">
      <h2 style="color:#c2410c;margin-top:0">Xác nhận đơn hàng ${safeCode}</h2>
      <p style="color:#334155">Xin chào <strong>${safeName}</strong>, đơn hàng dụng cụ thể thao của bạn đã được thanh toán thành công.</p>
      <p style="font-size:15px;color:#0f172a"><strong>Tổng thanh toán:</strong> ${formatVndMail(params.finalTotal)}</p>
      <p style="margin:20px 0">
        <a href="${safeOrderUrl}" style="background:#c2410c;color:#ffffff;padding:12px 20px;text-decoration:none;border-radius:6px;font-weight:bold">
          Theo dõi đơn hàng
        </a>
      </p>
      <p style="color:#64748b;font-size:13px">Cảm ơn bạn đã mua sắm tại ${mailConfig.senderName}.</p>
    </div>
  `
  return sendViaBrevo(
    params.to,
    `Xác nhận đơn hàng ${params.orderCode} - ${mailConfig.senderName}`,
    html,
  )
}