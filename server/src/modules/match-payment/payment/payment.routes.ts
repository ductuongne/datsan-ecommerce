import express, { Router } from 'express'
import { envConfig } from '@/config/env.config'
import { requireAuth } from '@/middlewares/guards/auth.guard'
import { requireAdmin } from '@/middlewares/guards/role.guard'
import { vietQrWebhookGuard } from '@/middlewares/guards/vietqr-webhook.guard'
import { validateRequest } from '@/middlewares/pipes/validate.pipe'
import { generalApiLimiter, webhookLimiter } from '@/middlewares/rate-limit.middleware'
import { idempotencyMiddleware } from '@/middlewares/idempotency.middleware'
import * as paymentController from './payment.controller'
import {
  createVietQrBodySchema,
  listAdminTransactionsQuerySchema,
  listMyTransactionsQuerySchema,
  payWithWalletBodySchema,
  sandboxVietQrBodySchema,
  sepayWebhookBodySchema,
  verifyDocumentBodySchema,
  walletTopupBodySchema,
  walletTopupStatusQuerySchema,
} from './payment.schema'

export const paymentRouter = Router()
export const sepayWebhookRouter = Router()

sepayWebhookRouter.use(
  webhookLimiter,
  express.raw({ type: 'application/json' }),
  vietQrWebhookGuard,
)
sepayWebhookRouter.post(
  '/',
  validateRequest({ body: sepayWebhookBodySchema }),
  paymentController.handleWebhook,
)

paymentRouter.use(generalApiLimiter)

paymentRouter.post(
  '/wallet',
  requireAuth,
  validateRequest({ body: payWithWalletBodySchema }),
  idempotencyMiddleware,
  paymentController.payWithWallet,
)

paymentRouter.post(
  '/vietqr',
  requireAuth,
  validateRequest({ body: createVietQrBodySchema }),
  paymentController.createVietQr,
)

paymentRouter.post(
  '/wallet/topup',
  requireAuth,
  validateRequest({ body: walletTopupBodySchema }),
  paymentController.createWalletTopup,
)

paymentRouter.get(
  '/wallet/topup/status',
  requireAuth,
  validateRequest({ query: walletTopupStatusQuerySchema }),
  paymentController.getWalletTopupStatus,
)

paymentRouter.get('/wallet', requireAuth, paymentController.getMyWallet)

paymentRouter.get(
  '/transactions',
  requireAuth,
  validateRequest({ query: listMyTransactionsQuerySchema }),
  paymentController.listMyTransactions,
)

paymentRouter.get(
  '/admin/transactions',
  requireAuth,
  requireAdmin,
  validateRequest({ query: listAdminTransactionsQuerySchema }),
  paymentController.listAdminTransactions,
)

const isSandboxRouteEnabled =
  envConfig.NODE_ENV !== 'production' &&
  envConfig.ENABLE_SANDBOX_PAYMENT !== false

if (isSandboxRouteEnabled) {
  paymentRouter.post(
    '/vietqr/sandbox-confirm',
    requireAuth,
    validateRequest({ body: sandboxVietQrBodySchema }),
    paymentController.simulateSandboxVietQr,
  )
}

paymentRouter.post(
  '/documents/verify',
  validateRequest({ body: verifyDocumentBodySchema }),
  paymentController.verifyDocument,
)
