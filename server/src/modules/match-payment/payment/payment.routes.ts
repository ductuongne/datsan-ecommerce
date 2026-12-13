import express, { Router } from 'express'
import { vietQrWebhookGuard } from '@/middlewares/guards/vietqr-webhook.guard'

export const paymentRouter = Router()
export const sepayWebhookRouter = Router()
sepayWebhookRouter.use(express.raw({ type: 'application/json' }), vietQrWebhookGuard)
