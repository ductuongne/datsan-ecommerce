import { mailConfig } from '@/config/mail.config'
import { createLogger } from '@/common/logger'

const logger = createLogger('MailService')

async function sendViaBrevo(to: string, subject: string, htmlContent: string) {
  if (!mailConfig.brevoApiKey || !mailConfig.senderEmail) {
    logger.warn({ to, subject }, 'Chưa cấu hình Brevo API Key/Sender Email — bỏ qua gửi mail thực')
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
  return sendViaBrevo(to, `Mã xác thực OTP – ${mailConfig.senderName}`, html)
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
  return sendViaBrevo(to, `Giỏ hàng của bạn đang chờ – ${mailConfig.senderName}`, html)
}