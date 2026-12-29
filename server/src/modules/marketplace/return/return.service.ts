import type { Request } from 'express'
import {
  FulfillmentType,
  OrderItemType,
  OrderStatus,
  PaymentStatus,
  Prisma,
  ReturnStatus,
  SecurityActionType,
  SeverityLevel,
  UserRole,
} from '@/generated/prisma/client'
import { prisma } from '@/database/prisma'
import { ORDER_CONSTANTS } from '@/common/constants'
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from '@/common/errors'
import { extractClientIp } from '@/common/helpers'
import { recordSecurityAuditLog } from '@/middlewares/interceptors/audit-log.interceptor'
import { incrementOnlineStockInTx } from '@/modules/marketplace/product/product.service'
import { incrementVenueSaleStockInTx } from '@/modules/marketplace/venue-product/venue-product.service'
import {
  notifyShopOwner,
  notifyUser,
} from '@/modules/engage-promo/notification/notification.service'
import * as returnRepo from './return.repo'
import type {
  ApproveReturnBodyInput,
  CreateReturnRequestBodyInput,
  ListReturnRequestsQueryInput,
  RejectReturnBodyInput,
} from './return.schema'

const RETURN_WINDOW_MS = ORDER_CONSTANTS.RETURN_WINDOW_DAYS * 24 * 60 * 60 * 1000

export interface ReturnActor {
  userId: number
  role: UserRole
}

export function calculateReturnRefundAmount(params: {
  itemsSubTotal: bigint
  voucherDiscount: bigint
  grossReturn: bigint
  alreadyReturnedGross: bigint
  alreadyRefunded: bigint
}): bigint {
  if (params.itemsSubTotal <= 0n || params.grossReturn <= 0n) {
    return 0n
  }

  const maxOrderRefundable =
    params.itemsSubTotal > params.voucherDiscount
      ? params.itemsSubTotal - params.voucherDiscount
      : 0n
  const remainingCap =
    maxOrderRefundable > params.alreadyRefunded
      ? maxOrderRefundable - params.alreadyRefunded
      : 0n

  if (remainingCap <= 0n) {
    return 0n
  }

  if (params.alreadyReturnedGross + params.grossReturn >= params.itemsSubTotal) {
    return remainingCap
  }

  const allocatedVoucher =
    params.voucherDiscount > 0n
      ? (params.voucherDiscount * params.grossReturn + params.itemsSubTotal - 1n) /
        params.itemsSubTotal
      : 0n

  const rawRefund =
    params.grossReturn > allocatedVoucher ? params.grossReturn - allocatedVoucher : 0n

  return rawRefund > remainingCap ? remainingCap : rawRefund
}

export async function createReturnRequest(
  userId: number,
  input: CreateReturnRequestBodyInput,
  req?: Request,
  now: Date = new Date(),
) {
  let abacDeniedOwnerId: number | null = null

  const created = await prisma.$transaction(async (tx) => {
    const orderItem = await returnRepo.findOrderItemWithOrder(input.orderItemId, tx)
    if (!orderItem) {
      throw new NotFoundError(`Dòng đơn hàng #${input.orderItemId} không tồn tại`)
    }

    const order = orderItem.order
    if (order.userId !== userId) {
      abacDeniedOwnerId = order.userId
      return null
    }

    await returnRepo.lockOrderForUpdateInTx(order.id, tx)

    const freshItem = await returnRepo.findOrderItemWithOrder(input.orderItemId, tx)
    if (!freshItem) {
      throw new NotFoundError(`Dòng đơn hàng #${input.orderItemId} không tồn tại`)
    }
    const freshOrder = freshItem.order

    if (freshItem.itemType !== OrderItemType.SALE) {
      throw new BadRequestError('Chỉ hỗ trợ trả hàng cho sản phẩm mua (SALE), không áp dụng cho đồ thuê')
    }
    if (freshOrder.paymentStatus !== PaymentStatus.PAID) {
      throw new BadRequestError('Đơn hàng chưa được thanh toán nên không thể tạo yêu cầu trả hàng')
    }
    if (freshOrder.status !== OrderStatus.DELIVERED) {
      throw new BadRequestError(
        'Chỉ có thể yêu cầu trả hàng khi đơn hàng đã được giao (DELIVERED) và chưa hoàn tất',
      )
    }
    if (!freshOrder.deliveredAt) {
      throw new BadRequestError('Không xác định được thời điểm giao hàng để kiểm tra hạn trả hàng')
    }
    if (now.getTime() > freshOrder.deliveredAt.getTime() + RETURN_WINDOW_MS) {
      throw new BadRequestError(
        `Đã quá thời hạn ${ORDER_CONSTANTS.RETURN_WINDOW_DAYS} ngày kể từ khi nhận hàng nên không thể trả hàng`,
      )
    }

    const activeReturns = await returnRepo.findActiveReturnsByOrderId(freshOrder.id, tx)
    const usedQtyForItem = activeReturns
      .filter((r) => r.orderItemId === freshItem.id)
      .reduce((sum, r) => sum + r.quantity, 0)

    const remainingQty = freshItem.quantity - usedQtyForItem
    if (input.quantity > remainingQty) {
      throw new BadRequestError(
        remainingQty <= 0
          ? 'Toàn bộ số lượng sản phẩm này đã có yêu cầu trả hàng đang xử lý hoặc đã hoàn'
          : `Số lượng trả (${input.quantity}) vượt quá số lượng còn lại có thể trả (${remainingQty})`,
      )
    }

    const alreadyReturnedGross = activeReturns.reduce(
      (sum, r) => sum + r.orderItem.unitPrice * BigInt(r.quantity),
      0n,
    )
    const alreadyRefundedOrReserved = activeReturns.reduce((sum, r) => sum + r.refundAmount, 0n)
    const grossReturn = freshItem.unitPrice * BigInt(input.quantity)

    const estimatedRefund = calculateReturnRefundAmount({
      itemsSubTotal: freshOrder.itemsSubTotal,
      voucherDiscount: freshOrder.voucherDiscount,
      grossReturn,
      alreadyReturnedGross,
      alreadyRefunded: alreadyRefundedOrReserved,
    })

    return returnRepo.createReturnRequest(
      {
        orderItemId: freshItem.id,
        quantity: input.quantity,
        reason: input.reason,
        description: input.description,
        refundAmount: estimatedRefund,
        media: input.media,
      },
      tx,
    )
  })

  if (!created && abacDeniedOwnerId !== null) {
    if (req) {
      await recordSecurityAuditLog({
        req,
        actionType: SecurityActionType.ABAC_DENIED,
        targetEntity: 'OrderItem',
        targetId: input.orderItemId,
        details: `User #${userId} attempted to create return request on OrderItem #${input.orderItemId} owned by User #${abacDeniedOwnerId}`,
        severity: SeverityLevel.WARNING,
        userId,
      })
    }
    throw new ForbiddenError('Bạn không sở hữu đơn hàng này nên không thể yêu cầu trả hàng')
  }

  if (!created) {
    throw new BadRequestError('Không thể tạo yêu cầu trả hàng')
  }

  notifyShopOwner(created.orderItem.order.shopId, {
    type: 'RETURN_REQUEST_UPDATED',
    title: 'Yêu cầu trả hàng mới',
    message: `Khách hàng yêu cầu trả ${created.quantity}x "${created.orderItem.productName}" (Đơn ${created.orderItem.order.orderCode})`,
    data: {
      returnRequestId: created.id,
      orderId: created.orderItem.order.id,
      status: created.status,
    },
  })

  return created
}

export async function listReturnRequests(
  query: ListReturnRequestsQueryInput,
  actor: ReturnActor,
) {
  const skip = (query.page - 1) * query.limit
  const common = {
    orderId: query.orderId,
    status: query.status,
    search: query.search,
  }

  if (query.scope === 'all') {
    if (actor.role !== UserRole.ADMIN) {
      throw new ForbiddenError('Chỉ quản trị viên mới được xem toàn bộ yêu cầu trả hàng')
    }
    const { totalItems, items } = await returnRepo.findReturnRequests(
      { ...(query.shopId !== undefined ? { shopId: query.shopId } : {}), ...common },
      skip,
      query.limit,
    )
    return { items, pagination: { page: query.page, limit: query.limit, totalItems } }
  }

  if (query.scope === 'shop') {
    if (actor.role !== UserRole.PARTNER && actor.role !== UserRole.ADMIN) {
      throw new ForbiddenError('Chỉ đối tác hoặc quản trị viên mới được xem danh sách trả hàng của cửa hàng')
    }
    let targetShopId: number | undefined
    if (actor.role === UserRole.ADMIN && query.shopId !== undefined) {
      targetShopId = query.shopId
    } else {
      const partnerShop = await returnRepo.findShopByOwnerId(actor.userId)
      if (!partnerShop) {
        return { items: [], pagination: { page: query.page, limit: query.limit, totalItems: 0 } }
      }
      targetShopId = partnerShop.id
    }
    const { totalItems, items } = await returnRepo.findReturnRequests(
      { shopId: targetShopId, ...common },
      skip,
      query.limit,
    )
    return { items, pagination: { page: query.page, limit: query.limit, totalItems } }
  }

  const { totalItems, items } = await returnRepo.findReturnRequests(
    { userId: actor.userId, ...common },
    skip,
    query.limit,
  )
  return { items, pagination: { page: query.page, limit: query.limit, totalItems } }
}

export async function getReturnRequestById(
  returnId: number,
  actor: ReturnActor,
  req?: Request,
) {
  const record = await returnRepo.findReturnRequestById(returnId)
  if (!record) {
    throw new NotFoundError('Yêu cầu trả hàng không tồn tại')
  }

  const order = record.orderItem.order
  const isAllowed =
    actor.role === UserRole.ADMIN ||
    order.userId === actor.userId ||
    order.shop.ownerId === actor.userId

  if (!isAllowed) {
    if (req) {
      await recordSecurityAuditLog({
        req,
        actionType: SecurityActionType.ABAC_DENIED,
        targetEntity: 'ReturnRequest',
        targetId: returnId,
        details: `User #${actor.userId} attempted unauthorized read on ReturnRequest #${returnId}`,
        severity: SeverityLevel.WARNING,
        userId: actor.userId,
      })
    }
    throw new ForbiddenError('Bạn không có quyền xem yêu cầu trả hàng này')
  }

  return record
}

export async function cancelReturnRequestByCustomer(
  returnId: number,
  actor: ReturnActor,
  req?: Request,
) {
  let abacDenied = false

  const updated = await prisma.$transaction(async (tx) => {
    const existing = await returnRepo.findReturnRequestById(returnId, tx)
    if (!existing) {
      throw new NotFoundError('Yêu cầu trả hàng không tồn tại')
    }

    const order = existing.orderItem.order
    if (actor.role !== UserRole.ADMIN && order.userId !== actor.userId) {
      abacDenied = true
      return null
    }

    await returnRepo.lockOrderForUpdateInTx(order.id, tx)

    const fresh = await returnRepo.findReturnRequestById(returnId, tx)
    if (!fresh) {
      throw new NotFoundError('Yêu cầu trả hàng không tồn tại')
    }
    if (fresh.status !== ReturnStatus.PENDING) {
      throw new BadRequestError('Chỉ có thể hủy yêu cầu trả hàng đang ở trạng thái chờ duyệt (PENDING)')
    }

    const claimed = await returnRepo.claimReturnStatusTransitionInTx(
      returnId,
      { status: ReturnStatus.CANCELLED, resolvedAt: new Date() },
      tx,
    )
    if (claimed !== 1) {
      throw new ConflictError('Trạng thái yêu cầu trả hàng vừa thay đổi, vui lòng thử lại')
    }

    return returnRepo.findReturnRequestById(returnId, tx)
  })

  if (abacDenied) {
    if (req) {
      await recordSecurityAuditLog({
        req,
        actionType: SecurityActionType.ABAC_DENIED,
        targetEntity: 'ReturnRequest',
        targetId: returnId,
        details: `User #${actor.userId} attempted unauthorized cancel on ReturnRequest #${returnId}`,
        severity: SeverityLevel.WARNING,
        userId: actor.userId,
      })
    }
    throw new ForbiddenError('Bạn không có quyền hủy yêu cầu trả hàng này')
  }

  if (!updated) {
    throw new NotFoundError('Yêu cầu trả hàng không tồn tại')
  }

  notifyShopOwner(updated.orderItem.order.shopId, {
    type: 'RETURN_REQUEST_UPDATED',
    title: 'Khách đã hủy yêu cầu trả hàng',
    message: `Khách hàng đã hủy yêu cầu trả hàng #${updated.id} của đơn ${updated.orderItem.order.orderCode}`,
    data: { returnRequestId: updated.id, orderId: updated.orderItem.order.id, status: updated.status },
  })

  return updated
}

export async function approveReturnRequest(
  returnId: number,
  actor: ReturnActor,
  input: ApproveReturnBodyInput,
  req?: Request,
) {
  let abacDenied = false
  const auditMeta = req
    ? {
        ipAddress: extractClientIp(req.headers['x-forwarded-for'], req.ip).slice(0, 45),
        userAgent: String(req.headers['user-agent'] || 'unknown').slice(0, 500),
      }
    : undefined

  const updated = await prisma.$transaction(async (tx) => {
    const existing = await returnRepo.findReturnRequestById(returnId, tx)
    if (!existing) {
      throw new NotFoundError('Yêu cầu trả hàng không tồn tại')
    }

    const order = existing.orderItem.order
    if (actor.role !== UserRole.ADMIN && order.shop.ownerId !== actor.userId) {
      abacDenied = true
      return null
    }

    await returnRepo.lockOrderForUpdateInTx(order.id, tx)

    const fresh = await returnRepo.findReturnRequestById(returnId, tx)
    if (!fresh) {
      throw new NotFoundError('Yêu cầu trả hàng không tồn tại')
    }
    if (fresh.status !== ReturnStatus.PENDING) {
      throw new BadRequestError('Chỉ có thể duyệt yêu cầu trả hàng đang ở trạng thái chờ duyệt (PENDING)')
    }
    if (fresh.orderItem.order.status !== OrderStatus.DELIVERED) {
      throw new BadRequestError('Đơn hàng không còn ở trạng thái đã giao (DELIVERED) để duyệt trả hàng')
    }
    if (fresh.orderItem.order.paymentStatus !== PaymentStatus.PAID) {
      throw new BadRequestError('Đơn hàng chưa được thanh toán nên không thể duyệt hoàn tiền')
    }

    const priorRefunded = await returnRepo.findRefundedReturnsByOrderId(order.id, tx)
    const alreadyReturnedGross = priorRefunded.reduce(
      (sum, r) => sum + r.orderItem.unitPrice * BigInt(r.quantity),
      0n,
    )
    const alreadyRefunded = priorRefunded.reduce((sum, r) => sum + r.refundAmount, 0n)
    const grossReturn = fresh.orderItem.unitPrice * BigInt(fresh.quantity)

    const finalRefundAmount = calculateReturnRefundAmount({
      itemsSubTotal: fresh.orderItem.order.itemsSubTotal,
      voucherDiscount: fresh.orderItem.order.voucherDiscount,
      grossReturn,
      alreadyReturnedGross,
      alreadyRefunded,
    })

    const claimed = await returnRepo.claimReturnStatusTransitionInTx(
      returnId,
      {
        status: ReturnStatus.REFUNDED,
        refundAmount: finalRefundAmount,
        restock: input.restock,
        resolvedAt: new Date(),
      },
      tx,
    )
    if (claimed !== 1) {
      throw new ConflictError('Yêu cầu trả hàng vừa được xử lý bởi thao tác khác')
    }

    await returnRepo.creditReturnRefundToWalletInTx(
      {
        returnRequestId: fresh.id,
        orderId: order.id,
        orderCode: order.orderCode,
        userId: order.userId,
        refundAmount: finalRefundAmount,
        reason: fresh.reason,
        actorUserId: actor.userId,
        actorRole: actor.role,
        ...(auditMeta ?? {}),
      },
      tx,
    )

    const totalRefundedAfter = alreadyRefunded + finalRefundAmount
    const netOriginal =
      order.itemsSubTotal > order.voucherDiscount
        ? order.itemsSubTotal - order.voucherDiscount
        : 0n
    const remainingNet =
      netOriginal > totalRefundedAfter ? netOriginal - totalRefundedAfter : 0n
    const basisPoints = BigInt(Math.round(Number(order.shop.commissionRate) * 100))
    const nextCommission =
      remainingNet > 0n ? (remainingNet * basisPoints + 5_000n) / 10_000n : 0n
    await returnRepo.updateOrderPlatformCommissionInTx(order.id, nextCommission, tx)

    if (input.restock) {
      if (order.fulfillmentType === FulfillmentType.DELIVERY) {
        await incrementOnlineStockInTx(tx, fresh.orderItem.productId, fresh.quantity)
      } else if (order.venueId !== null) {
        await incrementVenueSaleStockInTx(tx, order.venueId, fresh.orderItem.productId, fresh.quantity)
      }
    }

    return returnRepo.findReturnRequestById(returnId, tx)
  })

  if (abacDenied) {
    if (req) {
      await recordSecurityAuditLog({
        req,
        actionType: SecurityActionType.ABAC_DENIED,
        targetEntity: 'ReturnRequest',
        targetId: returnId,
        details: `User #${actor.userId} (${actor.role}) attempted unauthorized approve on ReturnRequest #${returnId}`,
        severity: SeverityLevel.WARNING,
        userId: actor.userId,
      })
    }
    throw new ForbiddenError('Bạn không sở hữu cửa hàng này nên không thể duyệt trả hàng')
  }

  if (!updated) {
    throw new NotFoundError('Yêu cầu trả hàng không tồn tại')
  }

  notifyUser(updated.orderItem.order.userId, {
    type: 'RETURN_REQUEST_UPDATED',
    title: 'Yêu cầu trả hàng đã được chấp nhận',
    message: `Yêu cầu trả hàng #${updated.id} (Đơn ${updated.orderItem.order.orderCode}) đã được duyệt. ${updated.refundAmount.toString()}đ đã được hoàn vào ví nội bộ của bạn.`,
    data: {
      returnRequestId: updated.id,
      orderId: updated.orderItem.order.id,
      status: updated.status,
      refundAmount: updated.refundAmount.toString(),
    },
  })

  return updated
}

export async function rejectReturnRequest(
  returnId: number,
  actor: ReturnActor,
  input: RejectReturnBodyInput,
  req?: Request,
) {
  let abacDenied = false

  const updated = await prisma.$transaction(async (tx) => {
    const existing = await returnRepo.findReturnRequestById(returnId, tx)
    if (!existing) {
      throw new NotFoundError('Yêu cầu trả hàng không tồn tại')
    }

    const order = existing.orderItem.order
    if (actor.role !== UserRole.ADMIN && order.shop.ownerId !== actor.userId) {
      abacDenied = true
      return null
    }

    await returnRepo.lockOrderForUpdateInTx(order.id, tx)

    const fresh = await returnRepo.findReturnRequestById(returnId, tx)
    if (!fresh) {
      throw new NotFoundError('Yêu cầu trả hàng không tồn tại')
    }
    if (fresh.status !== ReturnStatus.PENDING) {
      throw new BadRequestError('Chỉ có thể từ chối yêu cầu trả hàng đang ở trạng thái chờ duyệt (PENDING)')
    }
    if (fresh.orderItem.order.status !== OrderStatus.DELIVERED) {
      throw new BadRequestError('Đơn hàng không còn ở trạng thái đã giao (DELIVERED) để từ chối trả hàng')
    }

    const claimed = await returnRepo.claimReturnStatusTransitionInTx(
      returnId,
      {
        status: ReturnStatus.REJECTED,
        rejectReason: input.rejectReason,
        resolvedAt: new Date(),
      },
      tx,
    )
    if (claimed !== 1) {
      throw new ConflictError('Yêu cầu trả hàng vừa được xử lý bởi thao tác khác')
    }

    return returnRepo.findReturnRequestById(returnId, tx)
  })

  if (abacDenied) {
    if (req) {
      await recordSecurityAuditLog({
        req,
        actionType: SecurityActionType.ABAC_DENIED,
        targetEntity: 'ReturnRequest',
        targetId: returnId,
        details: `User #${actor.userId} (${actor.role}) attempted unauthorized reject on ReturnRequest #${returnId}`,
        severity: SeverityLevel.WARNING,
        userId: actor.userId,
      })
    }
    throw new ForbiddenError('Bạn không sở hữu cửa hàng này nên không thể từ chối trả hàng')
  }

  if (!updated) {
    throw new NotFoundError('Yêu cầu trả hàng không tồn tại')
  }

  notifyUser(updated.orderItem.order.userId, {
    type: 'RETURN_REQUEST_UPDATED',
    title: 'Yêu cầu trả hàng bị từ chối',
    message: `Yêu cầu trả hàng #${updated.id} (Đơn ${updated.orderItem.order.orderCode}) bị từ chối: ${input.rejectReason}`,
    data: {
      returnRequestId: updated.id,
      orderId: updated.orderItem.order.id,
      status: updated.status,
    },
  })

  return updated
}

export async function countPendingReturnsByOrderId(
  orderId: number,
  db: Prisma.TransactionClient | typeof prisma = prisma,
) {
  return returnRepo.countPendingReturnsByOrderId(orderId, db)
}

export async function findRefundedReturnsByOrderId(
  orderId: number,
  db: Prisma.TransactionClient | typeof prisma = prisma,
) {
  return returnRepo.findRefundedReturnsByOrderId(orderId, db)
}

export async function sumRefundedQtyByOrderItemId(
  orderItemId: number,
  db: Prisma.TransactionClient | typeof prisma = prisma,
) {
  return returnRepo.sumRefundedQtyByOrderItemId(orderItemId, db)
}

export async function sumActiveReturnQtyByOrderItemId(
  orderItemId: number,
  db: Prisma.TransactionClient | typeof prisma = prisma,
) {
  return returnRepo.sumActiveReturnQtyByOrderItemId(orderItemId, db)
}
