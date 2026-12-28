import { Request, Response } from 'express'
import { UnauthorizedError } from '@/common/errors'
import {
  sendPaginated,
  sendSuccess,
} from '@/middlewares/interceptors/transform.interceptor'
import * as paymentService from './payment.service'
import type {
  ListAdminTransactionsQueryInput,
  ListMyTransactionsQueryInput,
  PaymentTargetInput,
  SandboxVietQrBodyInput,
  SepayWebhookBodyInput,
  VerifyDocumentBodyInput,
  WalletTopupBodyInput,
  WalletTopupStatusQueryInput,
} from './payment.schema'

export async function payWithWallet(req: Request, res: Response) {
  if (!req.user) {
    throw new UnauthorizedError()
  }
  const data = await paymentService.payWithWallet(
    req.user.userId,
    req.body as PaymentTargetInput,
    req,
  )
  return sendSuccess(res, data)
}

export async function createVietQr(req: Request, res: Response) {
  if (!req.user) {
    throw new UnauthorizedError()
  }
  const data = await paymentService.createVietQrPayment(
    req.user.userId,
    req.body as PaymentTargetInput,
    req,
  )
  return sendSuccess(res, data)
}

export async function createWalletTopup(req: Request, res: Response) {
  if (!req.user) {
    throw new UnauthorizedError()
  }
  const data = await paymentService.createWalletTopup(
    req.user.userId,
    req.body as WalletTopupBodyInput,
  )
  return sendSuccess(res, data)
}

export async function handleWebhook(req: Request, res: Response) {
  const data = await paymentService.handleSepayWebhook(
    req.body as SepayWebhookBodyInput,
    req,
  )
  return sendSuccess(res, data)
}

export async function getMyWallet(req: Request, res: Response) {
  if (!req.user) {
    throw new UnauthorizedError()
  }
  const data = await paymentService.getMyWallet(req.user.userId)
  return sendSuccess(res, data)
}

export async function getWalletTopupStatus(req: Request, res: Response) {
  if (!req.user) {
    throw new UnauthorizedError()
  }
  const data = await paymentService.getWalletTopupStatus(
    req.user.userId,
    req.query as unknown as WalletTopupStatusQueryInput,
    req,
  )
  return sendSuccess(res, data)
}

export async function listMyTransactions(req: Request, res: Response) {
  if (!req.user) {
    throw new UnauthorizedError()
  }
  const result = await paymentService.listMyTransactions(
    req.user.userId,
    req.query as unknown as ListMyTransactionsQueryInput,
  )
  return sendPaginated(res, result.items, result.pagination)
}

export async function listAdminTransactions(req: Request, res: Response) {
  const result = await paymentService.listTransactionsForAdmin(
    req.query as unknown as ListAdminTransactionsQueryInput,
  )
  return sendPaginated(res, result.items, result.pagination)
}

export async function simulateSandboxVietQr(req: Request, res: Response) {
  if (!req.user) {
    throw new UnauthorizedError()
  }
  const data = await paymentService.simulateSandboxVietQrPayment(
    { userId: req.user.userId, role: req.user.role },
    req.body as SandboxVietQrBodyInput,
    req,
  )
  return sendSuccess(res, data)
}

export async function verifyDocument(req: Request, res: Response) {
  const data = paymentService.verifySignedDocument(
    req.body as VerifyDocumentBodyInput,
  )
  return sendSuccess(res, data)
}
