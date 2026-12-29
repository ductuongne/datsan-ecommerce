import { Request, Response } from 'express'
import { UnauthorizedError } from '@/common/errors'
import {
  sendPaginated,
  sendSuccess,
} from '@/middlewares/interceptors/transform.interceptor'
import * as orderService from './order.service'
import type {
  CancelOrderBodyInput,
  CreateOrderBodyInput,
  ListOrdersQueryInput,
  UpdateOrderStatusBodyInput,
} from './order.schema'

export async function list(req: Request, res: Response) {
  if (!req.user) {
    throw new UnauthorizedError()
  }
  const result = await orderService.listOrders(
    req.query as unknown as ListOrdersQueryInput,
    { userId: req.user.userId, role: req.user.role },
  )
  return sendPaginated(res, result.items, result.pagination)
}

export async function getById(req: Request, res: Response) {
  if (!req.user) {
    throw new UnauthorizedError()
  }
  const data = await orderService.getOrderById(
    Number(req.params.orderId),
    { userId: req.user.userId, role: req.user.role },
    req,
  )
  return sendSuccess(res, data)
}

export async function create(req: Request, res: Response) {
  if (!req.user) {
    throw new UnauthorizedError()
  }
  const data = await orderService.createOrder(
    req.user.userId,
    req.body as CreateOrderBodyInput,
    req,
  )
  return sendSuccess(res, data, 201)
}

export async function cancel(req: Request, res: Response) {
  if (!req.user) {
    throw new UnauthorizedError()
  }
  const data = await orderService.cancelOrderByCustomer(
    Number(req.params.orderId),
    { userId: req.user.userId, role: req.user.role },
    req.body as CancelOrderBodyInput,
    req,
  )
  return sendSuccess(res, data)
}

export async function confirmReceived(req: Request, res: Response) {
  if (!req.user) {
    throw new UnauthorizedError()
  }
  const data = await orderService.confirmOrderReceivedByCustomer(
    Number(req.params.orderId),
    { userId: req.user.userId, role: req.user.role },
    req,
  )
  return sendSuccess(res, data)
}

export async function updateStatus(req: Request, res: Response) {
  if (!req.user) {
    throw new UnauthorizedError()
  }
  const data = await orderService.updateOrderStatus(
    Number(req.params.orderId),
    req.body as UpdateOrderStatusBodyInput,
    req,
    { userId: req.user.userId, role: req.user.role },
  )
  return sendSuccess(res, data)
}

export async function downloadInvoicePdf(req: Request, res: Response) {
  if (!req.user) {
    throw new UnauthorizedError()
  }
  const { buffer, signature, filename, issuedAt } =
    await orderService.getOrderInvoicePdf(
      Number(req.params.orderId),
      { userId: req.user.userId, role: req.user.role },
      req,
    )

  res.setHeader('Content-Type', 'application/pdf')
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`)
  res.setHeader('X-Document-Signature', signature)
  res.setHeader('X-Document-Issued-At', issuedAt)
  return res.status(200).send(buffer)
}
