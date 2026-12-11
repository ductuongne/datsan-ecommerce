import { envConfig } from './env.config'

export const mailConfig = {
  brevoApiKey: envConfig.BREVO_API_KEY ?? '',
  senderEmail: envConfig.BREVO_SENDER_EMAIL || envConfig.MAIL_USER || '',
  senderName: envConfig.BREVO_SENDER_NAME,
  brevoEndpoint: 'https://api.brevo.com/v3/smtp/email',
}