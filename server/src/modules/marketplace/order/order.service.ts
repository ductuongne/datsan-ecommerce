import type { Request } from 'express'
import {
  BookingStatus,
  FulfillmentType,
  OrderItemType,
  OrderStatus,
  PaymentMode,
  PaymentStatus,
  Prisma,
  ProductBusinessType,
  ProductStatus,
  SecurityActionType,
  SeverityLevel,
  ShopStatus,
  UserRole,
  VenueStatus,
} from '@/generated/prisma/client'
import { prisma } from '@/database/prisma'
import { ORDER_CONSTANTS } from '@/common/constants'
import {
  normalizeLocationName,
  resolveVietnamProvince,
} from '@/common/constants/districts'
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from '@/common/errors'
import { extractClientIp, generateBusinessCode } from '@/common/helpers'
import { generateOrderInvoicePdf } from '@/common/helpers/pdf.helper'
import { recordSecurityAuditLog } from '@/middlewares/interceptors/audit-log.interceptor'
import {
  decrementOnlineStockInTx,
  incrementOnlineStockInTx,
} from '@/modules/marketplace/product/product.service'
import {
  decrementRentalStockInTx,
  decrementVenueSaleStockInTx,
  incrementRentalStockInTx,
  incrementVenueSaleStockInTx,
} from '@/modules/marketplace/venue-product/venue-product.service'
import { removeItemsFromUserCartInTx } from '@/modules/marketplace/cart/cart.service'
import {
  countPendingReturnsByOrderId,
  findRefundedReturnsByOrderId,
} from '@/modules/marketplace/return/return.service'
import {
  applyVoucherInTx,
  evaluateVoucherForUser,
  releaseVoucherInTx,
} from '@/modules/engage-promo/voucher/voucher.service'
import { creditOrderPartnerPayoutInTx } from '@/modules/match-payment/payment/partner-payout.service'
import {
  notifyReferralRewardEarned,
  processReferralRewardOnCompletion,
  revertReferralFirstPaymentIfNeededInTx,
} from '@/modules/engage-promo/referral/referral.service'
import {
  notifyShopOwner,
  notifyUser,
} from '@/modules/engage-promo/notification/notification.service'
import * as orderRepo from './order.repo'
import type {
  CancelOrderBodyInput,
  CreateOrderBodyInput,
  ListOrdersQueryInput,
  UpdateOrderStatusBodyInput,
} from './order.schema'

export const FLAT_DELIVERY_SHIPPING_FEE = 30_000n

const ALLOWED_RENTAL_BOOKING_STATUSES: ReadonlySet<BookingStatus> = new Set([
  BookingStatus.CONFIRMED,
  BookingStatus.CHECKED_IN,
])

const ALLOWED_STATUS_TRANSITIONS: Record<OrderStatus, readonly OrderStatus[]> = {
  [OrderStatus.PENDING]: [OrderStatus.CONFIRMED, OrderStatus.CANCELLED],
  [OrderStatus.CONFIRMED]: [
    OrderStatus.PREPARING,
    OrderStatus.DELIVERED,
    OrderStatus.COMPLETED,
    OrderStatus.CANCELLED,
  ],
  [OrderStatus.PREPARING]: [
    OrderStatus.SHIPPING,
    OrderStatus.DELIVERED,
    OrderStatus.COMPLETED,
    OrderStatus.CANCELLED,
  ],
  [OrderStatus.SHIPPING]: [OrderStatus.DELIVERED],
  [OrderStatus.DELIVERED]: [OrderStatus.COMPLETED],
  [OrderStatus.COMPLETED]: [],
  [OrderStatus.CANCELLED]: [],
}

export interface OrderActor {
  userId: number
  role: UserRole
}

class AbacDeniedOrderCancelError extends ForbiddenError {
  constructor() {
    super('Bạn không có quyền hủy đơn hàng này')
  }
}

function compareOrderItemLocks(
  a: { productId: number; itemType: OrderItemType },
  b: { productId: number; itemType: OrderItemType },
): number {
  if (a.productId !== b.productId) {
    return a.productId - b.productId
  }
  return a.itemType.localeCompare(b.itemType)
}

function calculateBookingDurationSlots(startTime: Date, endTime: Date): number {
  const startMinutes = startTime.getUTCHours() * 60 + startTime.getUTCMinutes()
  const endMinutes = endTime.getUTCHours() * 60 + endTime.getUTCMinutes()
  const diffMinutes = endMinutes - startMinutes
  if (diffMinutes <= 0) {
    return 0
  }
  return Math.ceil(diffMinutes / 60)
}

export function calculatePlatformCommission(
  netItemsAmount: bigint,
  commissionRate: Prisma.Decimal | number,
): bigint {
  if (netItemsAmount <= 0n) {
    return 0n
  }
  const basisPoints = BigInt(Math.round(Number(commissionRate) * 100))
  return (netItemsAmount * basisPoints + 5_000n) / 10_000n
}

export async function listOrders(query: ListOrdersQueryInput, actor: OrderActor) {
  const skip = (query.page - 1) * query.limit
  const commonFilters = {
    venueId: query.venueId,
    status: query.status,
    paymentStatus: query.paymentStatus,
    channel: query.channel,
    fulfillmentType: query.fulfillmentType,
    district: query.district ? normalizeLocationName(query.district) : undefined,
    utmSource: query.utmSource,
    sportType: query.sportType,
    from: query.from,
    to: query.to,
    search: query.search,
  }

  if (query.scope === 'all') {
    if (actor.role !== UserRole.ADMIN) {
      throw new ForbiddenError('Chỉ quản trị viên mới có thể xem toàn bộ đơn hàng hệ thống')
    }
    const { totalItems, items } = await orderRepo.findOrders(
      {
        ...(query.shopId !== undefined ? { shopId: query.shopId } : {}),
        ...commonFilters,
      },
      skip,
      query.limit,
    )
    return { items, pagination: { page: query.page, limit: query.limit, totalItems } }
  }

  if (query.scope === 'shop') {
    if (actor.role !== UserRole.PARTNER && actor.role !== UserRole.ADMIN) {
      throw new ForbiddenError('Chỉ đối tác hoặc quản trị viên mới được xem đơn hàng của cửa hàng')
    }
    let targetShopId: number | undefined
    if (actor.role === UserRole.ADMIN && query.shopId !== undefined) {
      targetShopId = query.shopId
    } else {
      const partnerShop = await orderRepo.findShopByOwnerId(actor.userId)
      if (!partnerShop) {
        return { items: [], pagination: { page: query.page, limit: query.limit, totalItems: 0 } }
      }
      targetShopId = partnerShop.id
    }
    const { totalItems, items } = await orderRepo.findOrders(
      {
        shopId: targetShopId,
        ...commonFilters,
      },
      skip,
      query.limit,
    )
    return { items, pagination: { page: query.page, limit: query.limit, totalItems } }
  }

  // Mặc định: đơn hàng cá nhân của người dùng đang đăng nhập
  const { totalItems, items } = await orderRepo.findOrders(
    {
      userId: actor.userId,
      ...commonFilters,
    },
    skip,
    query.limit,
  )

  return { items, pagination: { page: query.page, limit: query.limit, totalItems } }
}

export async function getOrderById(
  orderId: number,
  actor: OrderActor,
  req: Request,
) {
  const order = await orderRepo.findOrderById(orderId)
  if (!order) {
    throw new NotFoundError('Đơn hàng không tồn tại')
  }

  const isAllowed =
    actor.role === UserRole.ADMIN ||
    order.userId === actor.userId ||
    order.shop.ownerId === actor.userId

  if (!isAllowed) {
    await recordSecurityAuditLog({
      req,
      actionType: SecurityActionType.ABAC_DENIED,
      targetEntity: 'Order',
      targetId: orderId,
      details: `User #${actor.userId} attempted unauthorized read on Order #${orderId}`,
      severity: SeverityLevel.WARNING,
      userId: actor.userId,
    })
    throw new ForbiddenError('Bạn không có quyền xem đơn hàng này')
  }

  return order
}

export async function createOrder(
  userId: number,
  input: CreateOrderBodyInput,
  req?: Request,
) {
  let bookingAbacDenied: { bookingId: number; ownerId: number } | null = null

  const createdOrder = await prisma.$transaction(async (tx) => {
    // 1. Xác thực Shop & kênh nhận hàng
    const shop = await orderRepo.findShopById(input.shopId, tx)
    if (!shop || shop.status !== ShopStatus.ACTIVE) {
      throw new NotFoundError('Cửa hàng không tồn tại hoặc đang tạm ngưng hoạt động')
    }
    if (shop.ownerId === userId) {
      throw new BadRequestError(
        'Chủ cửa hàng không thể tự đặt đơn hàng tại gian hàng của chính mình',
      )
    }

    if (input.fulfillmentType === FulfillmentType.DELIVERY && !shop.allowDelivery) {
      throw new BadRequestError('Cửa hàng này hiện chưa hỗ trợ giao hàng tận nhà')
    }

    if (input.fulfillmentType === FulfillmentType.PICKUP_AT_VENUE && !input.venueId) {
      throw new BadRequestError('Đơn nhận tại sân (PICKUP_AT_VENUE) bắt buộc phải chọn cụm sân (venueId)')
    }

    const venueId = input.fulfillmentType === FulfillmentType.PICKUP_AT_VENUE
      ? (input.venueId ?? null)
      : null

    if (venueId !== null) {
      const venue = await orderRepo.findVenueById(venueId, tx)
      if (!venue || venue.status !== VenueStatus.ACTIVE) {
        throw new NotFoundError('Cụm sân nhận hàng không tồn tại hoặc đang tạm ngưng hoạt động')
      }
      if (venue.ownerId === userId) {
        throw new BadRequestError(
          'Chủ cụm sân không thể tự đặt dịch vụ tại cụm sân của chính mình',
        )
      }
    }

    // 2. Chuẩn hóa & kiểm tra thông tin giao hàng nếu DELIVERY
    let shippingDistrict: string | null = null
    let normalizedDeliveryInfo: Prisma.InputJsonValue | undefined
    if (input.fulfillmentType === FulfillmentType.DELIVERY) {
      if (!input.deliveryInfo) {
        throw new BadRequestError('Vui lòng cung cấp thông tin giao hàng')
      }
      const province = resolveVietnamProvince(input.deliveryInfo.province)
      if (!province) {
        throw new BadRequestError(`Tỉnh/Thành phố "${input.deliveryInfo.province}" không hợp lệ`)
      }
      shippingDistrict = normalizeLocationName(input.deliveryInfo.district)
      normalizedDeliveryInfo = {
        ...input.deliveryInfo,
        province,
        district: shippingDistrict,
      }
    }

    // 3. Kiểm tra Booking nếu có đồ thuê (RENTAL) hoặc đơn có đính kèm bookingId
    const hasRentalItem = input.items.some((item) => item.itemType === OrderItemType.RENTAL)
    const bookingId = input.bookingId ?? null
    let maxAllowedRentalSlots = 0

    if (hasRentalItem && bookingId === null) {
      throw new BadRequestError('Thuê dụng cụ (RENTAL) bắt buộc phải gắn với lịch đặt sân hợp lệ')
    }

    if (bookingId !== null) {
      await orderRepo.lockBookingForOrderInTx(bookingId, tx)
      const booking = await orderRepo.findBookingForOrder(bookingId, tx)
      if (!booking) {
        throw new NotFoundError(`Lịch đặt sân #${bookingId} không tồn tại`)
      }
      if (booking.userId !== userId) {
        bookingAbacDenied = { bookingId, ownerId: booking.userId }
        return null
      }
      const txNow = new Date()
      if (
        booking.status === BookingStatus.CANCELLED ||
        booking.status === BookingStatus.COMPLETED
      ) {
        throw new BadRequestError(
          'Không thể gắn đơn hàng vào lịch đặt sân đã hủy hoặc đã hoàn tất',
        )
      }
      if (
        booking.status === BookingStatus.PENDING_HOLD &&
        booking.holdExpiresAt &&
        booking.holdExpiresAt <= txNow
      ) {
        throw new BadRequestError('Lịch giữ chỗ sân đã hết hạn thanh toán')
      }
      if (
        booking.paymentMode === PaymentMode.SPLIT_MATCH &&
        booking.status === BookingStatus.PENDING_HOLD
      ) {
        throw new BadRequestError(
          'Lịch đặt sân ghép đội cần hoàn tất chia tiền và xác nhận (CONFIRMED) trước khi đặt thêm dịch vụ tại sân',
        )
      }
      if (venueId === null || booking.court.venueId !== venueId) {
        throw new BadRequestError('Cụm sân trên đơn hàng phải trùng với cụm sân của lịch đặt sân')
      }
      if (hasRentalItem && !ALLOWED_RENTAL_BOOKING_STATUSES.has(booking.status)) {
        throw new BadRequestError(
          'Chỉ được thuê dụng cụ khi lịch đặt sân đã xác nhận (CONFIRMED) hoặc đã check-in (CHECKED_IN)',
        )
      }
      maxAllowedRentalSlots = calculateBookingDurationSlots(booking.startTime, booking.endTime)
    }

    // 4. Tải sản phẩm & cấu hình sản phẩm tại sân theo batch
    const uniqueProductIds = Array.from(new Set(input.items.map((item) => item.productId)))
    const [products, venueProducts] = await Promise.all([
      orderRepo.findProductsByIds(uniqueProductIds, tx),
      venueId !== null
        ? orderRepo.findVenueProductsByVenueAndProductIds(venueId, uniqueProductIds, tx)
        : Promise.resolve([]),
    ])

    const productMap = new Map(products.map((p) => [p.id, p]))
    const venueProductMap = new Map(venueProducts.map((vp) => [vp.productId, vp]))

    // 5. Xác thực từng dòng, chốt giá BigInt và trừ kho atomic
    let itemsSubTotal = 0n
    const preparedItems: Array<{
      productId: number
      itemType: OrderItemType
      productName: string
      unitPrice: bigint
      quantity: number
      rentalSlots: number
    }> = []

    // Sắp xếp khóa sản phẩm cố định để tránh AB-BA deadlock khi nhiều đơn trừ kho đồng thời
    const sortedInputItems = [...input.items].sort(compareOrderItemLocks)
    for (const reqItem of sortedInputItems) {
      const product = productMap.get(reqItem.productId)
      if (!product || product.status !== ProductStatus.ACTIVE) {
        throw new NotFoundError(`Sản phẩm #${reqItem.productId} không tồn tại hoặc đã ngừng bán`)
      }
      if (product.shopId !== shop.id) {
        throw new BadRequestError(
          `Sản phẩm "${product.name}" không thuộc cửa hàng #${shop.id}. Mỗi đơn hàng chỉ thuộc một cửa hàng`,
        )
      }

      if (reqItem.itemType === OrderItemType.RENTAL) {
        if (product.businessType === ProductBusinessType.SALE_ONLY) {
          throw new BadRequestError(`Sản phẩm "${product.name}" chỉ bán, không hỗ trợ cho thuê`)
        }
        if (reqItem.rentalSlots > maxAllowedRentalSlots) {
          throw new BadRequestError(
            `Số khung giờ thuê (${reqItem.rentalSlots}) vượt quá thời lượng lịch đặt sân (${maxAllowedRentalSlots} giờ)`,
          )
        }

        const vp = venueProductMap.get(product.id)
        if (!vp || !vp.isAvailable || vp.rentalPricePerSlot === null || vp.rentalPricePerSlot <= 0n) {
          throw new BadRequestError(`Dụng cụ "${product.name}" hiện không sẵn sàng cho thuê tại sân`)
        }

        await decrementRentalStockInTx(tx, venueId!, product.id, reqItem.quantity)

        const unitPrice = vp.rentalPricePerSlot
        itemsSubTotal += unitPrice * BigInt(reqItem.quantity) * BigInt(reqItem.rentalSlots)
        preparedItems.push({
          productId: product.id,
          itemType: OrderItemType.RENTAL,
          productName: product.name,
          unitPrice,
          quantity: reqItem.quantity,
          rentalSlots: reqItem.rentalSlots,
        })
        continue
      }

      // itemType === SALE
      if (product.businessType === ProductBusinessType.RENTAL_ONLY) {
        throw new BadRequestError(`Sản phẩm "${product.name}" chỉ cho thuê, không bán lẻ`)
      }

      if (input.fulfillmentType === FulfillmentType.DELIVERY) {
        if (!product.isSellOnline || product.salePrice <= 0n) {
          throw new BadRequestError(`Sản phẩm "${product.name}" không hỗ trợ bán giao tận nhà`)
        }
        await decrementOnlineStockInTx(tx, product.id, reqItem.quantity)

        const unitPrice = product.salePrice
        itemsSubTotal += unitPrice * BigInt(reqItem.quantity)
        preparedItems.push({
          productId: product.id,
          itemType: OrderItemType.SALE,
          productName: product.name,
          unitPrice,
          quantity: reqItem.quantity,
          rentalSlots: 1,
        })
      } else {
        const vp = venueProductMap.get(product.id)
        if (!vp || !vp.isAvailable) {
          throw new BadRequestError(`Sản phẩm "${product.name}" hiện không bán tại cụm sân đã chọn`)
        }
        const unitPrice = vp.venueSalePrice ?? product.salePrice
        if (unitPrice <= 0n) {
          throw new BadRequestError(`Sản phẩm "${product.name}" chưa có giá bán hợp lệ tại sân`)
        }

        await decrementVenueSaleStockInTx(tx, venueId!, product.id, reqItem.quantity)

        itemsSubTotal += unitPrice * BigInt(reqItem.quantity)
        preparedItems.push({
          productId: product.id,
          itemType: OrderItemType.SALE,
          productName: product.name,
          unitPrice,
          quantity: reqItem.quantity,
          rentalSlots: 1,
        })
      }
    }

    // 6. Tính phí ship, voucher và hoa hồng sàn (khớp DB CHECK)
    const shippingFee =
      input.fulfillmentType === FulfillmentType.DELIVERY ? FLAT_DELIVERY_SHIPPING_FEE : 0n

    const txNow = new Date()
    let voucherDiscount = 0n
    let appliedVoucherCode: string | null = null

    if (input.voucherCode) {
      const preview = await evaluateVoucherForUser(
        {
          userId,
          code: input.voucherCode,
          targetType: 'ORDER',
          orderAmount: itemsSubTotal,
          shopId: shop.id,
          now: txNow,
        },
        tx,
        req,
      )
      voucherDiscount = preview.discountAmount
      appliedVoucherCode = preview.code
    }

    const finalTotal = itemsSubTotal + shippingFee - voucherDiscount
    const platformCommission = calculatePlatformCommission(
      itemsSubTotal - voucherDiscount,
      shop.commissionRate,
    )

    // 7. Lưu Order + OrderItem
    const order = await orderRepo.createOrderWithItems(
      {
        orderCode: generateBusinessCode('ORD'),
        userId,
        shopId: shop.id,
        venueId,
        bookingId,
        channel: input.channel,
        voucherCode: appliedVoucherCode,
        fulfillmentType: input.fulfillmentType,
        shippingDistrict,
        itemsSubTotal,
        shippingFee,
        voucherDiscount,
        platformCommission,
        finalTotal,
        deliveryInfo: normalizedDeliveryInfo,
        pickupInfo: input.pickupInfo as Prisma.InputJsonValue | undefined,
        sessionId: input.sessionId ?? null,
        utmSource: input.utmSource ?? null,
        utmMedium: input.utmMedium ?? null,
        utmCampaign: input.utmCampaign ?? null,
        customerNote: input.customerNote ?? null,
        items: preparedItems,
      },
      tx,
    )

    // 8. Chốt lượt dùng voucher bằng optimistic lock & gắn VoucherRedemption -> orderId
    if (appliedVoucherCode) {
      const applied = await applyVoucherInTx(
        tx,
        {
          userId,
          code: appliedVoucherCode,
          targetType: 'ORDER',
          orderAmount: itemsSubTotal,
          shopId: shop.id,
          now: txNow,
          target: { orderId: order.id },
        },
        req,
      )
      if (applied.discountAmount !== voucherDiscount) {
        throw new ConflictError('Thông tin mã giảm giá vừa thay đổi, vui lòng thử lại')
      }
    }

    // 9. Xóa đúng các item đã checkout khỏi giỏ hàng của user
    if (input.clearFromCart) {
      await removeItemsFromUserCartInTx(
        tx,
        userId,
        preparedItems.map((item) => ({
          productId: item.productId,
          venueId,
          type: item.itemType,
        })),
      )
    }

    return order
  })

  if (!createdOrder && bookingAbacDenied !== null) {
    const denied: { bookingId: number; ownerId: number } = bookingAbacDenied
    if (req) {
      await recordSecurityAuditLog({
        req,
        actionType: SecurityActionType.ABAC_DENIED,
        targetEntity: 'Booking',
        targetId: denied.bookingId,
        details: `User #${userId} attempted to attach Booking #${denied.bookingId} owned by User #${denied.ownerId} to order`,
        severity: SeverityLevel.WARNING,
        userId,
      })
    }
    throw new ForbiddenError('Lịch đặt sân này không thuộc về tài khoản của bạn')
  }

  if (!createdOrder) {
    throw new BadRequestError('Không thể tạo đơn hàng')
  }

  notifyShopOwner(createdOrder.shopId, {
    type: 'ORDER_STATUS_UPDATED',
    title: 'Đơn hàng mới',
    message: `Bạn vừa nhận được đơn hàng ${createdOrder.orderCode}`,
    data: { orderId: createdOrder.id },
  })

  return createdOrder
}

async function restoreOrderStockAndVoucherInTx(
  tx: Prisma.TransactionClient,
  order: NonNullable<Awaited<ReturnType<typeof orderRepo.findOrderById>>>,
): Promise<void> {
  const sortedItems = [...order.items].sort(compareOrderItemLocks)
  for (const item of sortedItems) {
    if (order.fulfillmentType === FulfillmentType.DELIVERY) {
      await incrementOnlineStockInTx(tx, item.productId, item.quantity)
    } else if (order.venueId !== null) {
      if (item.itemType === OrderItemType.RENTAL) {
        await incrementRentalStockInTx(tx, order.venueId, item.productId, item.quantity)
      } else {
        await incrementVenueSaleStockInTx(tx, order.venueId, item.productId, item.quantity)
      }
    }
  }

  if (order.voucherCode) {
    await releaseVoucherInTx(tx, { orderId: order.id })
  }
}

export async function cancelOrderByCustomer(
  orderId: number,
  actor: OrderActor,
  input: CancelOrderBodyInput,
  req: Request,
) {
  let cancelledOrder: NonNullable<Awaited<ReturnType<typeof orderRepo.findOrderById>>>

  try {
    cancelledOrder = await prisma.$transaction(async (tx) => {
      const order = await orderRepo.findOrderById(orderId, tx)
      if (!order) {
        throw new NotFoundError('Đơn hàng không tồn tại')
      }

      if (actor.role !== UserRole.ADMIN && order.userId !== actor.userId) {
        throw new AbacDeniedOrderCancelError()
      }

      if (order.status === OrderStatus.CANCELLED || order.status === OrderStatus.COMPLETED) {
        throw new BadRequestError('Đơn hàng đã kết thúc nên không thể hủy')
      }

      if (order.paymentStatus === PaymentStatus.PAID) {
        throw new BadRequestError(
          'Đơn hàng đã thanh toán không thể tự hủy. Vui lòng liên hệ cửa hàng hoặc quản trị viên',
        )
      }

      if (order.status !== OrderStatus.PENDING && order.status !== OrderStatus.CONFIRMED) {
        throw new BadRequestError('Đơn hàng đang được chuẩn bị hoặc giao nên bạn không thể tự hủy')
      }

      const cancelReason = input.cancelReason ?? 'Khách hàng tự hủy đơn'
      const claimed = await orderRepo.claimOrderStatusTransition(
        orderId,
        [order.status],
        OrderStatus.CANCELLED,
        cancelReason,
        tx,
        true,
      )
      if (claimed !== 1) {
        throw new ConflictError('Trạng thái đơn hàng vừa thay đổi bởi thao tác khác, vui lòng thử lại')
      }

      await restoreOrderStockAndVoucherInTx(tx, order)

      const refreshed = await orderRepo.findOrderById(orderId, tx)
      if (refreshed && refreshed.status === OrderStatus.CANCELLED) {
        return refreshed
      }
      return {
        ...order,
        status: OrderStatus.CANCELLED,
        cancelReason,
      }
    })
  } catch (error) {
    if (error instanceof AbacDeniedOrderCancelError) {
      await recordSecurityAuditLog({
        req,
        actionType: SecurityActionType.ABAC_DENIED,
        targetEntity: 'Order',
        targetId: orderId,
        details: `User #${actor.userId} attempted unauthorized cancel on Order #${orderId}`,
        severity: SeverityLevel.WARNING,
        userId: actor.userId,
      })
    }
    throw error
  }

  notifyShopOwner(cancelledOrder.shopId, {
    type: 'ORDER_STATUS_UPDATED',
    title: 'Đơn hàng đã bị hủy',
    message: `Khách hàng vừa hủy đơn ${cancelledOrder.orderCode}`,
    data: { orderId: cancelledOrder.id },
  })

  return cancelledOrder
}

async function restoreRentalStockOnCompleteInTx(
  tx: Prisma.TransactionClient,
  order: NonNullable<Awaited<ReturnType<typeof orderRepo.findOrderById>>>,
): Promise<void> {
  if (order.venueId === null) {
    return
  }
  const rentalItems = order.items
    .filter((item) => item.itemType === OrderItemType.RENTAL)
    .sort(compareOrderItemLocks)

  for (const item of rentalItems) {
    await incrementRentalStockInTx(
      tx,
      order.venueId,
      item.productId,
      item.quantity,
    )
  }
}

async function settleOrderCompletionInTx(
  tx: Prisma.TransactionClient,
  order: NonNullable<Awaited<ReturnType<typeof orderRepo.findOrderById>>>,
  req?: Request,
) {
  const pendingReturnCount = await countPendingReturnsByOrderId(order.id, tx)
  if (pendingReturnCount > 0) {
    throw new BadRequestError(
      'Đơn hàng đang có yêu cầu trả hàng chờ duyệt (PENDING), không thể hoàn tất giải ngân lúc này',
    )
  }

  const refundedReturns = await findRefundedReturnsByOrderId(order.id, tx)
  const returnedGrossTotal = refundedReturns.reduce(
    (sum, r) => sum + r.orderItem.unitPrice * BigInt(r.quantity),
    0n,
  )
  const refundedTotal = refundedReturns.reduce((sum, r) => sum + r.refundAmount, 0n)

  const remainingItemsSubTotal =
    order.itemsSubTotal > returnedGrossTotal ? order.itemsSubTotal - returnedGrossTotal : 0n
  const netItemsOriginal =
    order.itemsSubTotal > order.voucherDiscount ? order.itemsSubTotal - order.voucherDiscount : 0n
  const remainingNetItems =
    netItemsOriginal > refundedTotal ? netItemsOriginal - refundedTotal : 0n
  const returnedVoucherShare =
    returnedGrossTotal > refundedTotal ? returnedGrossTotal - refundedTotal : 0n
  const effectiveVoucherDiscount =
    order.voucherDiscount > returnedVoucherShare
      ? order.voucherDiscount - returnedVoucherShare
      : 0n
  const effectiveCommission = calculatePlatformCommission(
    remainingNetItems,
    order.shop.commissionRate,
  )

  if (effectiveCommission !== order.platformCommission) {
    await orderRepo.updateOrderPlatformCommissionInTx(order.id, effectiveCommission, tx)
  }

  const voucherShopId =
    effectiveVoucherDiscount > 0n
      ? await orderRepo.findOrderVoucherShopId(order.id, order.voucherCode, tx)
      : null

  await creditOrderPartnerPayoutInTx(tx, {
    orderId: order.id,
    orderCode: order.orderCode,
    shopId: order.shopId,
    partnerUserId: order.shop.ownerId,
    itemsSubTotal: remainingItemsSubTotal,
    shippingFee: order.shippingFee,
    voucherDiscount: effectiveVoucherDiscount,
    voucherShopId,
    platformCommission: effectiveCommission,
    req,
  })

  const effectiveFinalPaid =
    order.finalTotal > refundedTotal ? order.finalTotal - refundedTotal : 0n
  return processReferralRewardOnCompletion(order.userId, effectiveFinalPaid, tx)
}

export async function updateOrderStatus(
  orderId: number,
  input: UpdateOrderStatusBodyInput,
  req?: Request,
  actor?: OrderActor,
) {
  const actorRole = actor?.role ?? req?.user?.role
  const result = await prisma.$transaction(async (tx) => {
    await orderRepo.lockOrderForUpdateInTx(orderId, tx)
    const order = await orderRepo.findOrderById(orderId, tx)
    if (!order) {
      throw new NotFoundError('Đơn hàng không tồn tại')
    }
    if (order.status === input.status) {
      return { order, changed: false }
    }

    const allowedNext = ALLOWED_STATUS_TRANSITIONS[order.status]
    if (!allowedNext.includes(input.status)) {
      throw new BadRequestError(
        `Không thể chuyển trạng thái đơn hàng từ ${order.status} sang ${input.status}`,
      )
    }
    if (
      input.status === OrderStatus.SHIPPING &&
      order.fulfillmentType === FulfillmentType.PICKUP_AT_VENUE
    ) {
      throw new BadRequestError(
        'Đơn nhận tại sân (PICKUP_AT_VENUE) không có trạng thái SHIPPING',
      )
    }
    if (input.status === OrderStatus.DELIVERED) {
      const hasSaleItem = order.items.some((it) => it.itemType === OrderItemType.SALE)
      if (!hasSaleItem) {
        throw new BadRequestError(
          'Đơn chỉ gồm đồ thuê (RENTAL) không có trạng thái DELIVERED, vui lòng chuyển trực tiếp sang COMPLETED',
        )
      }
      if (
        order.fulfillmentType === FulfillmentType.DELIVERY &&
        order.status !== OrderStatus.SHIPPING
      ) {
        throw new BadRequestError(
          'Đơn giao tận nơi phải chuyển sang trạng thái đang giao (SHIPPING) trước khi xác nhận đã giao (DELIVERED)',
        )
      }
    }
    if (input.status === OrderStatus.COMPLETED) {
      const hasSaleItem = order.items.some((it) => it.itemType === OrderItemType.SALE)
      if (hasSaleItem && order.status !== OrderStatus.DELIVERED) {
        throw new BadRequestError(
          `Đơn hàng có sản phẩm mua (SALE) phải chuyển sang trạng thái đã giao (DELIVERED) để mở cửa sổ trả hàng ${ORDER_CONSTANTS.RETURN_WINDOW_DAYS} ngày trước khi hoàn tất`,
        )
      }
      if (order.status === OrderStatus.DELIVERED) {
        const deadlineMs =
          (order.deliveredAt?.getTime() ?? 0) +
          ORDER_CONSTANTS.RETURN_WINDOW_DAYS * 86_400_000
        if (actorRole !== UserRole.ADMIN && Date.now() < deadlineMs) {
          throw new BadRequestError(
            `Đơn hàng đang trong thời hạn trả hàng ${ORDER_CONSTANTS.RETURN_WINDOW_DAYS} ngày. Chỉ khách hàng xác nhận hài lòng hoặc hệ thống tự chốt sau hạn mới có thể hoàn tất`,
          )
        }
      }
    }

    const isCancelling = input.status === OrderStatus.CANCELLED
    if (!isCancelling && order.paymentStatus !== PaymentStatus.PAID) {
      throw new BadRequestError(
        'Chỉ có thể xác nhận hoặc xử lý đơn hàng đã được thanh toán (PAID)',
      )
    }

    const nextCancelReason = isCancelling
      ? (input.cancelReason ?? 'Cửa hàng/Quản trị viên hủy đơn')
      : undefined

    const requireUnpaid =
      isCancelling && order.paymentStatus !== PaymentStatus.PAID
    const requirePaid =
      !isCancelling || order.paymentStatus === PaymentStatus.PAID

    const transitionNow = new Date()
    const timestamps =
      input.status === OrderStatus.DELIVERED
        ? { deliveredAt: transitionNow }
        : input.status === OrderStatus.COMPLETED
          ? { completedAt: transitionNow }
          : undefined

    const claimed = await orderRepo.claimOrderStatusTransition(
      orderId,
      [order.status],
      input.status,
      nextCancelReason,
      tx,
      requireUnpaid,
      requirePaid,
      timestamps,
    )
    if (claimed !== 1) {
      throw new ConflictError(
        'Trạng thái đơn hàng vừa thay đổi bởi thao tác khác, vui lòng thử lại',
      )
    }

    let mintedReward: { id: number; code: string; ownerUserId: number | null } | null = null

    if (isCancelling) {
      await restoreOrderStockAndVoucherInTx(tx, order)
      if (order.paymentStatus === PaymentStatus.PAID) {
        await orderRepo.refundOrderToWalletInTx(
          {
            orderId: order.id,
            userId: order.userId,
            refundAmount: order.finalTotal,
            reason: nextCancelReason ?? 'Cửa hàng/Quản trị viên hủy đơn',
            ...(req
              ? {
                  ipAddress: extractClientIp(
                    req.headers['x-forwarded-for'],
                    req.ip,
                  ).slice(0, 45),
                  userAgent: String(req.headers['user-agent'] || 'unknown').slice(
                    0,
                    500,
                  ),
                }
              : {}),
          },
          tx,
        )
        await revertReferralFirstPaymentIfNeededInTx(
          order.userId,
          { orderId: order.id },
          tx,
        )
      }
    } else if (input.status === OrderStatus.DELIVERED) {
      await restoreRentalStockOnCompleteInTx(tx, order)
    } else if (input.status === OrderStatus.COMPLETED) {
      if (order.status !== OrderStatus.DELIVERED) {
        await restoreRentalStockOnCompleteInTx(tx, order)
      }
      mintedReward = await settleOrderCompletionInTx(tx, order, req)
    }

    const refreshed = await orderRepo.findOrderById(orderId, tx)
    const updatedOrder =
      refreshed && refreshed.status === input.status
        ? refreshed
        : {
            ...order,
            status: input.status,
            ...(nextCancelReason !== undefined
              ? { cancelReason: nextCancelReason }
              : {}),
            ...(timestamps?.deliveredAt !== undefined
              ? { deliveredAt: timestamps.deliveredAt }
              : {}),
            ...(timestamps?.completedAt !== undefined
              ? { completedAt: timestamps.completedAt }
              : {}),
            ...(isCancelling && order.paymentStatus === PaymentStatus.PAID
              ? { paymentStatus: PaymentStatus.REFUNDED }
              : {}),
          }
    return { order: updatedOrder, changed: true, mintedReward }
  })

  if (result.changed) {
    if (result.mintedReward) {
      notifyReferralRewardEarned(result.mintedReward)
    }
    notifyUser(result.order.userId, {
      type: 'ORDER_STATUS_UPDATED',
      title: 'Cập nhật trạng thái đơn hàng',
      message: `Đơn hàng ${result.order.orderCode} đã chuyển sang trạng thái ${result.order.status}`,
      data: { orderId: result.order.id, status: result.order.status },
    })
  }
  return result.order
}

export async function confirmOrderReceivedByCustomer(
  orderId: number,
  actor: OrderActor,
  req?: Request,
) {
  let abacDenied = false
  const result = await prisma.$transaction(async (tx) => {
    await orderRepo.lockOrderForUpdateInTx(orderId, tx)
    const order = await orderRepo.findOrderById(orderId, tx)
    if (!order) {
      throw new NotFoundError('Đơn hàng không tồn tại')
    }
    if (actor.role !== UserRole.ADMIN && order.userId !== actor.userId) {
      abacDenied = true
      return null
    }
    if (order.status !== OrderStatus.DELIVERED || order.paymentStatus !== PaymentStatus.PAID) {
      throw new BadRequestError('Chỉ có thể xác nhận hoàn tất cho đơn hàng đang ở trạng thái đã giao (DELIVERED)')
    }

    const now = new Date()
    const claimed = await orderRepo.claimOrderStatusTransition(
      orderId,
      [OrderStatus.DELIVERED],
      OrderStatus.COMPLETED,
      undefined,
      tx,
      false,
      true,
      { completedAt: now },
    )
    if (claimed !== 1) {
      throw new ConflictError('Trạng thái đơn hàng vừa thay đổi, vui lòng thử lại')
    }

    const mintedReward = await settleOrderCompletionInTx(tx, order, req)
    const refreshed = await orderRepo.findOrderById(orderId, tx)
    return {
      order: refreshed ?? { ...order, status: OrderStatus.COMPLETED, completedAt: now },
      mintedReward,
    }
  })

  if (abacDenied) {
    if (req) {
      await recordSecurityAuditLog({
        req,
        actionType: SecurityActionType.ABAC_DENIED,
        targetEntity: 'Order',
        targetId: orderId,
        details: `User #${actor.userId} attempted unauthorized confirm-received on Order #${orderId}`,
        severity: SeverityLevel.WARNING,
        userId: actor.userId,
      })
    }
    throw new ForbiddenError('Bạn không có quyền xác nhận hoàn tất đơn hàng này')
  }

  if (!result) throw new NotFoundError('Đơn hàng không tồn tại')

  if (result.mintedReward) {
    notifyReferralRewardEarned(result.mintedReward)
  }
  notifyShopOwner(result.order.shopId, {
    type: 'ORDER_STATUS_UPDATED',
    title: 'Đơn hàng đã hoàn tất & giải ngân',
    message: `Khách hàng đã xác nhận hài lòng đơn ${result.order.orderCode}. Tiền hàng đã được chuyển vào ví của bạn.`,
    data: { orderId: result.order.id, status: OrderStatus.COMPLETED },
  })
  return result.order
}

export async function autoCompleteDeliveredOrderInTx(
  tx: Prisma.TransactionClient,
  orderId: number,
  cutoffDate: Date,
  now: Date = new Date(),
) {
  await orderRepo.lockOrderForUpdateInTx(orderId, tx)
  const order = await orderRepo.findOrderById(orderId, tx)
  if (
    !order ||
    order.status !== OrderStatus.DELIVERED ||
    order.paymentStatus !== PaymentStatus.PAID ||
    !order.deliveredAt ||
    order.deliveredAt > cutoffDate
  ) {
    return { completed: false as const, mintedReward: null }
  }

  const pendingReturns = await countPendingReturnsByOrderId(order.id, tx)
  if (pendingReturns > 0) {
    return { completed: false as const, mintedReward: null }
  }

  const claimed = await orderRepo.claimOrderStatusTransition(
    order.id,
    [OrderStatus.DELIVERED],
    OrderStatus.COMPLETED,
    undefined,
    tx,
    false,
    true,
    { completedAt: now },
  )
  if (claimed !== 1) {
    return { completed: false as const, mintedReward: null }
  }

  const mintedReward = await settleOrderCompletionInTx(tx, order)
  return { completed: true as const, order, mintedReward }
}

export async function expireUnpaidOrderInTx(
  tx: Prisma.TransactionClient,
  orderId: number,
  cutoffDate: Date,
): Promise<{ expired: boolean }> {
  const order = await orderRepo.findOrderById(orderId, tx)
  if (
    !order ||
    order.status !== OrderStatus.PENDING ||
    order.paymentStatus !== PaymentStatus.PENDING ||
    order.createdAt >= cutoffDate
  ) {
    return { expired: false }
  }

  const claimed = await orderRepo.claimExpiredUnpaidOrder(
    orderId,
    cutoffDate,
    'Hết thời gian thanh toán đơn hàng',
    tx,
  )
  if (claimed !== 1) {
    return { expired: false }
  }

  await restoreOrderStockAndVoucherInTx(tx, order)
  return { expired: true }
}

export async function expireAttachedPendingOrdersInTx(
  tx: Prisma.TransactionClient,
  bookingId: number,
  now: Date = new Date(),
): Promise<number> {
  const attachedPendingOrders = await orderRepo.findAttachedPendingOrdersByBooking(
    bookingId,
    tx,
  )
  const expiryCutoff = new Date(now.getTime() + 60_000)
  let expiredCount = 0
  for (const attached of attachedPendingOrders) {
    const res = await expireUnpaidOrderInTx(tx, attached.id, expiryCutoff)
    if (res.expired) expiredCount += 1
  }
  return expiredCount
}

export async function getOrderInvoicePdf(
  orderId: number,
  actor: OrderActor,
  req: Request,
) {
  const order = await getOrderById(orderId, actor, req)
  if (order.status === OrderStatus.CANCELLED) {
    throw new BadRequestError('Đơn hàng đã bị hủy nên không thể xuất hóa đơn PDF')
  }
  if (order.paymentStatus !== PaymentStatus.PAID) {
    throw new BadRequestError(
      'Chỉ có thể xuất hóa đơn điện tử sau khi đơn hàng đã được thanh toán (PAID)',
    )
  }
  const delivery =
    order.deliveryInfo &&
    typeof order.deliveryInfo === 'object' &&
    !Array.isArray(order.deliveryInfo)
      ? (order.deliveryInfo as Record<string, unknown>)
      : null
  const pickup =
    order.pickupInfo &&
    typeof order.pickupInfo === 'object' &&
    !Array.isArray(order.pickupInfo)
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
      ? `Nhận tại sân: ${order.venue.name} (${order.venue.district})`
      : '-'

  return generateOrderInvoicePdf({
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
}
