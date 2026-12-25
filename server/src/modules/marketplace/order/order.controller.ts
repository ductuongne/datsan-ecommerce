import { Request, Response } from 'express'
import { UnauthorizedError } from '@/common/errors'
import { generateOrderInvoicePdf } from '@/common/helpers/pdf.helper'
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

export async function updateStatus(req: Request, res: Response) {
  const data = await orderService.updateOrderStatus(
    Number(req.params.orderId),
    req.body as UpdateOrderStatusBodyInput,
    req,
  )
  return sendSuccess(res, data)
}

export async function downloadInvoicePdf(req: Request, res: Response) {
  if (!req.user) {
    throw new UnauthorizedError()
  }
  const order = await orderService.getOrderById(
    Number(req.params.orderId),
    { userId: req.user.userId, role: req.user.role },
    req,
  )
  const delivery =
    order.deliveryInfo && typeof order.deliveryInfo === 'object' && !Array.isArray(order.deliveryInfo)
      ? (order.deliveryInfo as Record<string, unknown>)
      : null
  const pickup =
    order.pickupInfo && typeof order.pickupInfo === 'object' && !Array.isArray(order.pickupInfo)
      ? (order.pickupInfo as Record<string, unknown>)
      : null

  const customerName =
    (typeof delivery?.receiverName === 'string' && delivery.receiverName) ||
    (typeof pickup?.receiverName === 'string' && pickup.receiverName) ||
    order.user?.fullName ||
    `User #${order.userId}`
  const customerPhone =
    (typeof delivery?.phoneNumber === 'string' && delivery.phoneNumber) ||
    (typeof pickup?.phoneNumber === 'string' && pickup.phoneNumber) ||
    order.user?.phoneNumber ||
    '-'
  const deliveryAddress = delivery
    ? [delivery.fullAddress, delivery.district, delivery.province]
        .filter((v): v is string => typeof v === 'string' && v.length > 0)
        .join(', ')
    : order.venue
      ? `Nhan tai san: ${order.venue.name} (${order.venue.district})`
      : '-'

  const { buffer, signature, filename, issuedAt } = await generateOrderInvoicePdf({
    orderCode: order.orderCode,
    shopName: order.shop.name,
    customerName,
    customerPhone,
    fulfillmentType: order.fulfillmentType,
    deliveryAddress,
    status: order.status,
    paymentStatus: order.paymentStatus,
    itemsSubTotal: order.itemsSubTotal,
    shippingFee: order.shippingFee,
    voucherDiscount: order.voucherDiscount,
    finalTotal: order.finalTotal,
    items: (order.items ?? []).map((it) => ({
      productName: it.productName,
      itemType: it.itemType,
      quantity: it.quantity,
      rentalSlots: it.rentalSlots,
      unitPrice: it.unitPrice,
    })),
    issuedAt: new Date(),
  })

  res.setHeader('Content-Type', 'application/pdf')
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`)
  res.setHeader('X-Document-Signature', signature)
  res.setHeader('X-Document-Issued-At', issuedAt)
  return res.status(200).send(buffer)
}
