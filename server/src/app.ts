import express, { Express } from 'express'

// Hỗ trợ serialize kiểu BigInt (salePrice, finalTotal, discountValue, Message.id...) khi trả JSON
;(BigInt.prototype as unknown as { toJSON: () => string }).toJSON = function () {
  return this.toString()
}
import cors from 'cors'
import helmet from 'helmet'
import cookieParser from 'cookie-parser'
import pinoHttp from 'pino-http'
import { envConfig } from '@/config/env.config'
import { errorFilter } from '@/middlewares/filters/error.filter'
import { csrfGuard } from '@/middlewares/guards/csrf.guard'
import { requestLogger } from '@/middlewares/interceptors/logger.interceptor'
import { uploadRouter } from '@/modules/upload/upload.routes'
import { identityRouter } from '@/modules/identity/identity.routes'
import { bookingO2oRouter } from '@/modules/booking-o2o/booking-o2o.routes'
import { matchPaymentRouter } from '@/modules/match-payment/match-payment.routes'
import { sepayWebhookRouter } from '@/modules/match-payment/payment/payment.routes'
import { marketplaceRouter } from '@/modules/marketplace/marketplace.routes'
import { engagePromoRouter } from '@/modules/engage-promo/engage-promo.routes'
import { seoAnalyticsRouter } from '@/modules/seo-analytics/seo-analytics.routes'
import { aiRouter } from '@/modules/ai/ai.routes'

export const createApp = (): Express => {
  const app = express()

  app.set('trust proxy', 1)
  app.use(helmet())
  app.use(
    cors({
      origin: envConfig.CLIENT_URL,
      credentials: true,
      exposedHeaders: [
        'Content-Disposition',
        'X-Document-Signature',
        'X-Document-Issued-At',
        'X-Idempotent-Replayed',
      ],
    }),
  )
  app.use(cookieParser())

  // Mount SePay/VietQR webhook BEFORE express.json() to preserve rawBody for HMAC verification
  app.use('/api/v1/match-payment/payments/webhook', sepayWebhookRouter)

  app.use(express.urlencoded({ extended: true }))
  app.use(pinoHttp({ autoLogging: false }))
  app.use(requestLogger)

  app.get('/health', (_req, res) => {
    res.status(200).json({
      data: {
        status: 'ok',
        service: 'datsanvn-api',
        uptime: process.uptime(),
        timestamp: new Date().toISOString(),
      },
    })
  })

  app.use(csrfGuard)

  // Mount upload route with 15mb limit BEFORE the global 1mb JSON parser
  app.use('/api/v1/common/upload', express.json({ limit: '15mb' }), uploadRouter)
  app.use(express.json({ limit: '1mb' }))

  app.use('/api/v1/identity', identityRouter)
  app.use('/api/v1/booking-o2o', bookingO2oRouter)
  app.use('/api/v1/match-payment', matchPaymentRouter)
  app.use('/api/v1/marketplace', marketplaceRouter)
  app.use('/api/v1/engage-promo', engagePromoRouter)
  app.use('/api/v1/seo-analytics', seoAnalyticsRouter)
  app.use('/api/v1/ai', aiRouter)

  app.use((req, res) => {
    res.status(404).json({
      error: {
        code: 'NOT_FOUND',
        message: `Không tìm thấy đường dẫn ${req.method} ${req.originalUrl}`,
      },
    })
  })

  app.use(errorFilter)

  return app
}