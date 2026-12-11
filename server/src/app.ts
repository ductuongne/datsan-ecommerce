import express, { Express } from 'express'
import cors from 'cors'
import helmet from 'helmet'
import pinoHttp from 'pino-http'
import { envConfig } from '@/config/env.config'
import { errorFilter } from '@/middlewares/filters/error.filter'
import { requestLogger } from '@/middlewares/interceptors/logger.interceptor'
import { uploadRouter } from '@/modules/upload/upload.routes'

// 6 Router tổng của 6 phân hệ + Webhook thanh toán
import { identityRouter } from '@/modules/identity/identity.routes'
import { bookingO2oRouter } from '@/modules/booking-o2o/booking-o2o.routes'
import { matchPaymentRouter } from '@/modules/match-payment/match-payment.routes'
import { sepayWebhookRouter } from '@/modules/match-payment/payment/payment.routes'
import { marketplaceRouter } from '@/modules/marketplace/marketplace.routes'
import { engagePromoRouter } from '@/modules/engage-promo/engage-promo.routes'
import { seoAnalyticsRouter } from '@/modules/seo-analytics/seo-analytics.routes'

export const createApp = (): Express => {
  const app = express()

  app.set('trust proxy', 1)
  app.use(helmet())
  app.use(
    cors({
      origin: envConfig.NODE_ENV === 'production' ? envConfig.CLIENT_URL : '*',
      credentials: true,
    }),
  )

  // BẮT BUỘC: Mount Webhook SePay/VietQR TRƯỚC express.json() để giữ nguyên rawBody kiểm tra chữ ký HMAC
  app.use('/api/v1/match-payment/payments/webhook', sepayWebhookRouter)

  app.use(express.json({ limit: '10mb' }))
  app.use(express.urlencoded({ extended: true }))
  app.use(pinoHttp({ autoLogging: false }))
  app.use(requestLogger)

  // Health Check
  app.get('/health', (_req, res) => {
    res.status(200).json({
      status: 'ok',
      service: 'sports-o2o-ecommerce-api',
      uptime: process.uptime(),
      timestamp: new Date().toISOString(),
    })
  })

  // Đăng ký 6 phân hệ API + Upload
  app.use('/api/v1/identity', identityRouter)
  app.use('/api/v1/booking-o2o', bookingO2oRouter)
  app.use('/api/v1/match-payment', matchPaymentRouter)
  app.use('/api/v1/marketplace', marketplaceRouter)
  app.use('/api/v1/engage-promo', engagePromoRouter)
  app.use('/api/v1/seo-analytics', seoAnalyticsRouter)
  app.use('/api/v1/common/upload', uploadRouter)

  // Xử lý 404 cho route không tồn tại
  app.use((req, res) => {
    res.status(404).json({
      success: false,
      statusCode: 404,
      message: `Không tìm thấy đường dẫn ${req.method} ${req.originalUrl}`,
    })
  })

  // Global Error Handler (Bắt buộc đặt cuối cùng)
  app.use(errorFilter)

  return app
}