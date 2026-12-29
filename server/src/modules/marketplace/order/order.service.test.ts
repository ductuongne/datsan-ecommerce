import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { Request } from 'express'
import {
  BookingStatus,
  DiscountType,
  FulfillmentType,
  OrderChannel,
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
import { BadRequestError, ConflictError, ForbiddenError, NotFoundError } from '@/common/errors'

vi.mock('@/config/env.config', () => ({
  envConfig: {
    NODE_ENV: 'test',
  },
}))

vi.mock('@/database/prisma', () => ({
  prisma: {
    $transaction: vi.fn(),
  },
}))

vi.mock('@/middlewares/interceptors/audit-log.interceptor', () => ({
  recordSecurityAuditLog: vi.fn().mockResolvedValue(undefined),
}))

vi.mock('@/modules/marketplace/product/product.service', () => ({
  decrementOnlineStockInTx: vi.fn().mockResolvedValue(undefined),
  incrementOnlineStockInTx: vi.fn().mockResolvedValue(undefined),
}))

vi.mock('@/modules/marketplace/venue-product/venue-product.service', () => ({
  decrementVenueSaleStockInTx: vi.fn().mockResolvedValue(undefined),
  incrementVenueSaleStockInTx: vi.fn().mockResolvedValue(undefined),
  decrementRentalStockInTx: vi.fn().mockResolvedValue(undefined),
  incrementRentalStockInTx: vi.fn().mockResolvedValue(undefined),
}))

vi.mock('@/modules/marketplace/cart/cart.service', () => ({
  removeItemsFromUserCartInTx: vi.fn().mockResolvedValue(undefined),
}))

vi.mock('@/modules/marketplace/return/return.service', () => ({
  countPendingReturnsByOrderId: vi.fn().mockResolvedValue(0),
  findRefundedReturnsByOrderId: vi.fn().mockResolvedValue([]),
}))

vi.mock('@/modules/engage-promo/voucher/voucher.service', () => ({
  evaluateVoucherForUser: vi.fn(),
  applyVoucherInTx: vi.fn(),
  releaseVoucherInTx: vi.fn().mockResolvedValue(null),
}))

vi.mock('@/modules/match-payment/payment/partner-payout.service', () => ({
  creditOrderPartnerPayoutInTx: vi.fn().mockResolvedValue({
    credited: true,
    providerTransId: 'PAYOUT-ORD-1',
    payoutAmount: 212_000n,
    platformVoucherSubsidy: 20_000n,
    shopVoucherDiscount: 0n,
  }),
}))

vi.mock('@/modules/engage-promo/notification/notification.service', () => ({
  notifyShopOwner: vi.fn(),
  notifyUser: vi.fn(),
}))

vi.mock('@/modules/engage-promo/referral/referral.service', () => ({
  notifyReferralRewardEarned: vi.fn(),
  processReferralRewardOnCompletion: vi.fn().mockResolvedValue(null),
  revertReferralFirstPaymentIfNeededInTx: vi.fn().mockResolvedValue(false),
}))

vi.mock('@/common/helpers/pdf.helper', () => ({
  generateOrderInvoicePdf: vi.fn().mockResolvedValue({
    buffer: Buffer.from('%PDF-1.4'),
    signature: 'b'.repeat(64),
    issuedAt: '2026-12-25T00:00:00.000Z',
    filename: 'invoice-ORD-20261214-ABCD1234.pdf',
  }),
}))

vi.mock('./order.repo')

import { generateOrderInvoicePdf } from '@/common/helpers/pdf.helper'

import { prisma } from '@/database/prisma'
import { recordSecurityAuditLog } from '@/middlewares/interceptors/audit-log.interceptor'
import {
  decrementOnlineStockInTx,
  incrementOnlineStockInTx,
} from '@/modules/marketplace/product/product.service'
import {
  decrementRentalStockInTx,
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
  notifyShopOwner,
  notifyUser,
} from '@/modules/engage-promo/notification/notification.service'
import {
  notifyReferralRewardEarned,
  processReferralRewardOnCompletion,
  revertReferralFirstPaymentIfNeededInTx,
} from '@/modules/engage-promo/referral/referral.service'
import * as orderRepo from './order.repo'
import * as orderService from './order.service'

type OrderDetail = NonNullable<Awaited<ReturnType<typeof orderRepo.findOrderById>>>

const fakeTx = {
  $queryRaw: vi.fn().mockResolvedValue([{ id: 77 }]),
} as unknown as Prisma.TransactionClient
const fakeReq = {
  method: 'GET',
  originalUrl: '/api/v1/marketplace/orders/1',
  headers: {},
  ip: '127.0.0.1',
} as unknown as Request

function makeOrder(overrides: Partial<OrderDetail> = {}): OrderDetail {
  return {
    id: 1,
    orderCode: 'ORD-20261214-ABCD1234',
    userId: 50,
    shopId: 5,
    venueId: null,
    bookingId: null,
    channel: OrderChannel.MARKETPLACE,
    voucherCode: 'SALE20K',
    fulfillmentType: FulfillmentType.DELIVERY,
    shippingDistrict: 'Quận 7',
    itemsSubTotal: 200_000n,
    shippingFee: 30_000n,
    voucherDiscount: 20_000n,
    platformCommission: 18_000n,
    finalTotal: 210_000n,
    paymentStatus: PaymentStatus.PENDING,
    status: OrderStatus.PENDING,
    deliveryInfo: null,
    pickupInfo: null,
    sessionId: 'sess-1',
    utmSource: 'facebook',
    utmMedium: 'cpc',
    utmCampaign: 'winter',
    cancelReason: null,
    customerNote: null,
    deliveredAt: null,
    completedAt: null,
    createdAt: new Date('2026-12-14T10:00:00.000Z'),
    updatedAt: new Date('2026-12-14T10:00:00.000Z'),
    user: { id: 50, fullName: 'Khách A', email: 'a@example.com', phoneNumber: '0909111222' },
    shop: {
      id: 5,
      ownerId: 10,
      name: 'Shop A',
      slug: 'shop-a',
      commissionRate: new Prisma.Decimal('10.00'),
    },
    venue: null,
    booking: null,
    items: [
      {
        id: 11,
        orderId: 1,
        productId: 100,
        itemType: OrderItemType.SALE,
        productName: 'Bóng đá FIFA',
        unitPrice: 100_000n,
        quantity: 2,
        rentalSlots: 1,
        product: {
          id: 100,
          name: 'Bóng đá FIFA',
          slug: 'bong-da-fifa',
          thumbnailUrl: 'https://cdn.example.com/ball.jpg',
          specs: 'Size 5',
        },
        review: null,
        returnRequests: [],
      },
    ],
    ...overrides,
  }
}

describe('order.service', () => {
  beforeEach(() => {
    vi.mocked(prisma.$transaction).mockImplementation((async (
      cb: (tx: Prisma.TransactionClient) => Promise<unknown>,
    ) => cb(fakeTx)) as unknown as typeof prisma.$transaction)
  })

  describe('calculatePlatformCommission', () => {
    it('tính chính xác hoa hồng bằng BigInt với tỷ lệ có phần thập phân', () => {
      expect(
        orderService.calculatePlatformCommission(180_000n, new Prisma.Decimal('10.00')),
      ).toBe(18_000n)
      expect(
        orderService.calculatePlatformCommission(200_000n, new Prisma.Decimal('12.50')),
      ).toBe(25_000n)
      expect(orderService.calculatePlatformCommission(0n, 10)).toBe(0n)
    })
  })

  describe('getOrderById (ABAC)', () => {
    it('chặn người lạ xem đơn hàng của người khác và ghi SecurityAuditLog ABAC_DENIED', async () => {
      vi.mocked(orderRepo.findOrderById).mockResolvedValue(makeOrder({ id: 7, userId: 50 }))

      await expect(
        orderService.getOrderById(7, { userId: 99, role: UserRole.USER }, fakeReq),
      ).rejects.toThrow(ForbiddenError)

      expect(recordSecurityAuditLog).toHaveBeenCalledWith(
        expect.objectContaining({
          actionType: SecurityActionType.ABAC_DENIED,
          targetEntity: 'Order',
          targetId: 7,
          severity: SeverityLevel.WARNING,
        }),
      )
    })

    it('cho phép chủ đơn hàng và chủ shop xem chi tiết đơn', async () => {
      const order = makeOrder({ id: 7, userId: 50 })
      vi.mocked(orderRepo.findOrderById).mockResolvedValue(order)

      await expect(
        orderService.getOrderById(7, { userId: 50, role: UserRole.USER }, fakeReq),
      ).resolves.toEqual(order)
      await expect(
        orderService.getOrderById(7, { userId: 10, role: UserRole.PARTNER }, fakeReq),
      ).resolves.toEqual(order)
    })
  })

  describe('createOrder', () => {
    it('tạo đơn DELIVERY có voucher: trừ kho online, tính đúng finalTotal + platformCommission, xóa giỏ và báo chủ shop', async () => {
      vi.mocked(orderRepo.findShopById).mockResolvedValue({
        id: 5,
        ownerId: 10,
        name: 'Shop A',
        commissionRate: new Prisma.Decimal('10.00'),
        allowDelivery: true,
        status: ShopStatus.ACTIVE,
      })
      vi.mocked(orderRepo.findProductsByIds).mockResolvedValue([
        {
          id: 100,
          shopId: 5,
          name: 'Bóng đá FIFA',
          businessType: ProductBusinessType.SALE_ONLY,
          salePrice: 100_000n,
          onlineStockQty: 20,
          isSellOnline: true,
          status: ProductStatus.ACTIVE,
        },
      ])
      vi.mocked(evaluateVoucherForUser).mockResolvedValue({
        voucherId: 3,
        code: 'SALE20K',
        discountType: DiscountType.FIXED_AMOUNT,
        discountValue: 20_000n,
        discountAmount: 20_000n,
        finalAmount: 180_000n,
        voucher: {} as never,
      })
      vi.mocked(applyVoucherInTx).mockResolvedValue({
        voucherId: 3,
        code: 'SALE20K',
        discountAmount: 20_000n,
        finalAmount: 180_000n,
        redemption: {} as never,
      })

      const created = makeOrder()
      vi.mocked(orderRepo.createOrderWithItems).mockResolvedValue(created)

      const result = await orderService.createOrder(50, {
        shopId: 5,
        channel: OrderChannel.MARKETPLACE,
        fulfillmentType: FulfillmentType.DELIVERY,
        items: [{ productId: 100, itemType: OrderItemType.SALE, quantity: 2, rentalSlots: 1 }],
        voucherCode: 'SALE20K',
        deliveryInfo: {
          receiverName: 'Khách A',
          phoneNumber: '0909111222',
          province: 'TP. Hồ Chí Minh',
          district: '  Quận   7 ',
          fullAddress: '123 Nguyễn Thị Thập',
        },
        sessionId: 'sess-1',
        utmSource: 'facebook',
        clearFromCart: true,
      })

      expect(decrementOnlineStockInTx).toHaveBeenCalledWith(fakeTx, 100, 2)
      expect(orderRepo.createOrderWithItems).toHaveBeenCalledWith(
        expect.objectContaining({
          shippingDistrict: 'Quận 7',
          itemsSubTotal: 200_000n,
          shippingFee: 30_000n,
          voucherDiscount: 20_000n,
          platformCommission: 18_000n,
          finalTotal: 210_000n,
          venueId: null,
        }),
        fakeTx,
      )
      expect(applyVoucherInTx).toHaveBeenCalledWith(
        fakeTx,
        expect.objectContaining({
          code: 'SALE20K',
          target: { orderId: created.id },
        }),
        undefined,
      )
      expect(removeItemsFromUserCartInTx).toHaveBeenCalledWith(fakeTx, 50, [
        { productId: 100, venueId: null, type: OrderItemType.SALE },
      ])
      expect(notifyShopOwner).toHaveBeenCalledWith(
        5,
        expect.objectContaining({ type: 'ORDER_STATUS_UPDATED' }),
      )
      expect(result).toEqual(created)
    })

    it('chặn chủ cửa hàng tự đặt đơn tại gian hàng của chính mình', async () => {
      vi.mocked(orderRepo.findShopById).mockResolvedValueOnce({
        id: 5,
        ownerId: 50,
        name: 'Shop A',
        commissionRate: new Prisma.Decimal('10.00'),
        allowDelivery: true,
        status: ShopStatus.ACTIVE,
      })

      await expect(
        orderService.createOrder(50, {
          shopId: 5,
          channel: OrderChannel.MARKETPLACE,
          fulfillmentType: FulfillmentType.DELIVERY,
          items: [{ productId: 100, itemType: OrderItemType.SALE, quantity: 1, rentalSlots: 1 }],
          deliveryInfo: {
            receiverName: 'Khách A',
            phoneNumber: '0909111222',
            province: 'TP. Hồ Chí Minh',
            district: 'Quận 7',
            fullAddress: '123 Nguyễn Thị Thập',
          },
          clearFromCart: false,
        }),
      ).rejects.toThrow(BadRequestError)
    })

    it('chặn thuê dụng cụ (RENTAL) khi booking chưa CONFIRMED/CHECKED_IN hoặc rentalSlots vượt thời lượng đặt sân', async () => {
      vi.mocked(orderRepo.findShopById).mockResolvedValue({
        id: 5,
        ownerId: 10,
        name: 'Shop Sân',
        commissionRate: new Prisma.Decimal('10.00'),
        allowDelivery: false,
        status: ShopStatus.ACTIVE,
      })
      vi.mocked(orderRepo.findVenueById).mockResolvedValue({
        id: 20,
        ownerId: 10,
        name: 'Sân Phú Mỹ',
        status: VenueStatus.ACTIVE,
      })

      // Case 1: Booking đang PENDING_HOLD
      vi.mocked(orderRepo.findBookingForOrder).mockResolvedValueOnce({
        id: 77,
        userId: 50,
        paymentMode: PaymentMode.FULL_PAYMENT,
        status: BookingStatus.PENDING_HOLD,
        holdExpiresAt: null,
        startTime: new Date('1970-01-01T18:00:00.000Z'),
        endTime: new Date('1970-01-01T20:00:00.000Z'),
        court: { venueId: 20 },
      })

      await expect(
        orderService.createOrder(50, {
          shopId: 5,
          venueId: 20,
          bookingId: 77,
          channel: OrderChannel.VENUE_PAGE,
          fulfillmentType: FulfillmentType.PICKUP_AT_VENUE,
          items: [{ productId: 200, itemType: OrderItemType.RENTAL, quantity: 1, rentalSlots: 2 }],
          clearFromCart: false,
        }),
      ).rejects.toThrow(BadRequestError)

      // Case 1b: Booking SPLIT_MATCH đang PENDING_HOLD bị chặn kể cả với đơn SALE
      vi.mocked(orderRepo.findBookingForOrder).mockResolvedValueOnce({
        id: 77,
        userId: 50,
        paymentMode: PaymentMode.SPLIT_MATCH,
        status: BookingStatus.PENDING_HOLD,
        holdExpiresAt: new Date(Date.now() + 60 * 60_000),
        startTime: new Date('1970-01-01T18:00:00.000Z'),
        endTime: new Date('1970-01-01T20:00:00.000Z'),
        court: { venueId: 20 },
      })

      await expect(
        orderService.createOrder(50, {
          shopId: 5,
          venueId: 20,
          bookingId: 77,
          channel: OrderChannel.VENUE_PAGE,
          fulfillmentType: FulfillmentType.PICKUP_AT_VENUE,
          items: [{ productId: 100, itemType: OrderItemType.SALE, quantity: 1, rentalSlots: 1 }],
          clearFromCart: false,
        }),
      ).rejects.toThrow(BadRequestError)

      // Case 2: Booking CONFIRMED 1 giờ (18:00-19:00) nhưng đòi thuê 2 slots
      vi.mocked(orderRepo.findBookingForOrder).mockResolvedValueOnce({
        id: 77,
        userId: 50,
        paymentMode: PaymentMode.FULL_PAYMENT,
        status: BookingStatus.CONFIRMED,
        holdExpiresAt: null,
        startTime: new Date('1970-01-01T18:00:00.000Z'),
        endTime: new Date('1970-01-01T19:00:00.000Z'),
        court: { venueId: 20 },
      })
      vi.mocked(orderRepo.findProductsByIds).mockResolvedValueOnce([
        {
          id: 200,
          shopId: 5,
          name: 'Vợt thuê Yonex',
          businessType: ProductBusinessType.RENTAL_ONLY,
          salePrice: 0n,
          onlineStockQty: 0,
          isSellOnline: false,
          status: ProductStatus.ACTIVE,
        },
      ])
      vi.mocked(orderRepo.findVenueProductsByVenueAndProductIds).mockResolvedValueOnce([
        {
          id: 1,
          venueId: 20,
          productId: 200,
          venueStockQty: 0,
          rentalStockQty: 5,
          venueSalePrice: null,
          rentalPricePerSlot: 40_000n,
          isAvailable: true,
        },
      ])

      await expect(
        orderService.createOrder(50, {
          shopId: 5,
          venueId: 20,
          bookingId: 77,
          channel: OrderChannel.VENUE_PAGE,
          fulfillmentType: FulfillmentType.PICKUP_AT_VENUE,
          items: [{ productId: 200, itemType: OrderItemType.RENTAL, quantity: 1, rentalSlots: 2 }],
          clearFromCart: false,
        }),
      ).rejects.toThrow(BadRequestError)
    })

    it('tạo đơn thuê dụng cụ (RENTAL) hợp lệ: shippingFee = 0n, tính unitPrice * qty * rentalSlots và trừ kho thuê', async () => {
      vi.mocked(orderRepo.findShopById).mockResolvedValue({
        id: 5,
        ownerId: 10,
        name: 'Shop Sân',
        commissionRate: new Prisma.Decimal('10.00'),
        allowDelivery: false,
        status: ShopStatus.ACTIVE,
      })
      vi.mocked(orderRepo.findVenueById).mockResolvedValue({
        id: 20,
        ownerId: 10,
        name: 'Sân Phú Mỹ',
        status: VenueStatus.ACTIVE,
      })
      vi.mocked(orderRepo.findBookingForOrder).mockResolvedValue({
        id: 77,
        userId: 50,
        paymentMode: PaymentMode.FULL_PAYMENT,
        status: BookingStatus.CONFIRMED,
        holdExpiresAt: null,
        startTime: new Date('1970-01-01T18:00:00.000Z'),
        endTime: new Date('1970-01-01T20:00:00.000Z'),
        court: { venueId: 20 },
      })
      vi.mocked(orderRepo.findProductsByIds).mockResolvedValue([
        {
          id: 200,
          shopId: 5,
          name: 'Vợt thuê Yonex',
          businessType: ProductBusinessType.RENTAL_ONLY,
          salePrice: 0n,
          onlineStockQty: 0,
          isSellOnline: false,
          status: ProductStatus.ACTIVE,
        },
      ])
      vi.mocked(orderRepo.findVenueProductsByVenueAndProductIds).mockResolvedValue([
        {
          id: 1,
          venueId: 20,
          productId: 200,
          venueStockQty: 0,
          rentalStockQty: 5,
          venueSalePrice: null,
          rentalPricePerSlot: 40_000n,
          isAvailable: true,
        },
      ])
      const created = makeOrder({
        fulfillmentType: FulfillmentType.PICKUP_AT_VENUE,
        venueId: 20,
        bookingId: 77,
        itemsSubTotal: 160_000n,
        shippingFee: 0n,
        voucherDiscount: 0n,
        finalTotal: 160_000n,
      })
      vi.mocked(orderRepo.createOrderWithItems).mockResolvedValue(created)

      await orderService.createOrder(50, {
        shopId: 5,
        venueId: 20,
        bookingId: 77,
        channel: OrderChannel.VENUE_PAGE,
        fulfillmentType: FulfillmentType.PICKUP_AT_VENUE,
        items: [{ productId: 200, itemType: OrderItemType.RENTAL, quantity: 2, rentalSlots: 2 }],
        clearFromCart: false,
      })

      expect(decrementRentalStockInTx).toHaveBeenCalledWith(fakeTx, 20, 200, 2)
      expect(orderRepo.createOrderWithItems).toHaveBeenCalledWith(
        expect.objectContaining({
          venueId: 20,
          bookingId: 77,
          itemsSubTotal: 160_000n,
          shippingFee: 0n,
          finalTotal: 160_000n,
          platformCommission: 16_000n,
        }),
        fakeTx,
      )
    })

    it('sắp xếp các dòng sản phẩm theo thứ tự cố định trước khi trừ kho để tránh AB-BA deadlock', async () => {
      vi.mocked(decrementOnlineStockInTx).mockClear()
      vi.mocked(orderRepo.findShopById).mockResolvedValue({
        id: 5,
        ownerId: 10,
        name: 'Shop A',
        commissionRate: new Prisma.Decimal('10.00'),
        allowDelivery: true,
        status: ShopStatus.ACTIVE,
      })
      vi.mocked(orderRepo.findProductsByIds).mockResolvedValue([
        {
          id: 200,
          shopId: 5,
          name: 'Sản phẩm 200',
          businessType: ProductBusinessType.SALE_ONLY,
          salePrice: 50_000n,
          onlineStockQty: 10,
          isSellOnline: true,
          status: ProductStatus.ACTIVE,
        },
        {
          id: 100,
          shopId: 5,
          name: 'Sản phẩm 100',
          businessType: ProductBusinessType.SALE_ONLY,
          salePrice: 100_000n,
          onlineStockQty: 10,
          isSellOnline: true,
          status: ProductStatus.ACTIVE,
        },
      ])
      vi.mocked(orderRepo.createOrderWithItems).mockResolvedValue(makeOrder())

      await orderService.createOrder(50, {
        shopId: 5,
        channel: OrderChannel.MARKETPLACE,
        fulfillmentType: FulfillmentType.DELIVERY,
        items: [
          { productId: 200, itemType: OrderItemType.SALE, quantity: 1, rentalSlots: 1 },
          { productId: 100, itemType: OrderItemType.SALE, quantity: 3, rentalSlots: 1 },
        ],
        deliveryInfo: {
          receiverName: 'Khách A',
          phoneNumber: '0909111222',
          province: 'TP. Hồ Chí Minh',
          district: 'Quận 7',
          fullAddress: '123 Nguyễn Thị Thập',
        },
        clearFromCart: false,
      })

      expect(decrementOnlineStockInTx).toHaveBeenNthCalledWith(1, fakeTx, 100, 3)
      expect(decrementOnlineStockInTx).toHaveBeenNthCalledWith(2, fakeTx, 200, 1)
    })
  })

  describe('cancelOrderByCustomer & updateOrderStatus', () => {
    it('chặn khách tự hủy đơn đã thanh toán (PAID)', async () => {
      vi.mocked(orderRepo.findOrderById).mockResolvedValue(
        makeOrder({ paymentStatus: PaymentStatus.PAID, status: OrderStatus.CONFIRMED }),
      )

      await expect(
        orderService.cancelOrderByCustomer(
          1,
          { userId: 50, role: UserRole.USER },
          { cancelReason: 'Đổi ý' },
          fakeReq,
        ),
      ).rejects.toThrow(BadRequestError)
    })

    it('hủy đơn DELIVERY chưa thanh toán: hoàn kho online và nhả voucher', async () => {
      const order = makeOrder({
        id: 1,
        fulfillmentType: FulfillmentType.DELIVERY,
        voucherCode: 'SALE20K',
      })
      const cancelled = makeOrder({ status: OrderStatus.CANCELLED })
      vi.mocked(orderRepo.findOrderById)
        .mockResolvedValueOnce(order)
        .mockResolvedValueOnce(cancelled)
      vi.mocked(orderRepo.claimOrderStatusTransition).mockResolvedValueOnce(1)

      await orderService.cancelOrderByCustomer(
        1,
        { userId: 50, role: UserRole.USER },
        { cancelReason: 'Đặt nhầm sản phẩm' },
        fakeReq,
      )

      expect(orderRepo.claimOrderStatusTransition).toHaveBeenCalledWith(
        1,
        [order.status],
        OrderStatus.CANCELLED,
        'Đặt nhầm sản phẩm',
        fakeTx,
        true,
      )
      expect(incrementOnlineStockInTx).toHaveBeenCalledWith(fakeTx, 100, 2)
      expect(releaseVoucherInTx).toHaveBeenCalledWith(fakeTx, { orderId: 1 })
    })

    it('Partner/Admin hủy đơn PICKUP_AT_VENUE gồm cả SALE và RENTAL: hoàn đúng từng kho tại sân và báo khách', async () => {
      const pickupOrder = makeOrder({
        id: 2,
        venueId: 20,
        fulfillmentType: FulfillmentType.PICKUP_AT_VENUE,
        paymentStatus: PaymentStatus.PAID,
        status: OrderStatus.CONFIRMED,
        voucherCode: null,
        items: [
          {
            id: 21,
            orderId: 2,
            productId: 100,
            itemType: OrderItemType.SALE,
            productName: 'Nước suối',
            unitPrice: 10_000n,
            quantity: 3,
            rentalSlots: 1,
            product: { id: 100, name: 'Nước suối', slug: 'nuoc-suoi', thumbnailUrl: '', specs: null },
            review: null,
            returnRequests: [],
          },
          {
            id: 22,
            orderId: 2,
            productId: 200,
            itemType: OrderItemType.RENTAL,
            productName: 'Vợt thuê',
            unitPrice: 40_000n,
            quantity: 1,
            rentalSlots: 2,
            product: { id: 200, name: 'Vợt thuê', slug: 'vot-thue', thumbnailUrl: '', specs: null },
            review: null,
            returnRequests: [],
          },
        ],
      })
      vi.mocked(orderRepo.findOrderById)
        .mockResolvedValueOnce(pickupOrder)
        .mockResolvedValueOnce({
          ...pickupOrder,
          status: OrderStatus.CANCELLED,
        })
      vi.mocked(orderRepo.claimOrderStatusTransition).mockResolvedValueOnce(1)

      await orderService.updateOrderStatus(2, { status: OrderStatus.CANCELLED })

      expect(orderRepo.claimOrderStatusTransition).toHaveBeenCalledWith(
        2,
        [OrderStatus.CONFIRMED],
        OrderStatus.CANCELLED,
        'Cửa hàng/Quản trị viên hủy đơn',
        fakeTx,
        false,
        true,
        undefined,
      )
      expect(incrementVenueSaleStockInTx).toHaveBeenCalledWith(fakeTx, 20, 100, 3)
      expect(incrementRentalStockInTx).toHaveBeenCalledWith(fakeTx, 20, 200, 1)
      expect(orderRepo.refundOrderToWalletInTx).toHaveBeenCalledWith(
        {
          orderId: 2,
          userId: 50,
          refundAmount: pickupOrder.finalTotal,
          reason: 'Cửa hàng/Quản trị viên hủy đơn',
        },
        fakeTx,
      )
      expect(revertReferralFirstPaymentIfNeededInTx).toHaveBeenCalledWith(
        50,
        { orderId: 2 },
        fakeTx,
      )
      expect(notifyUser).toHaveBeenCalledWith(
        50,
        expect.objectContaining({ type: 'ORDER_STATUS_UPDATED' }),
      )
    })

    it('ném ConflictError và không hoàn kho trùng khi hủy đồng thời (claimOrderStatusTransition = 0)', async () => {
      vi.mocked(incrementOnlineStockInTx).mockClear()
      vi.mocked(releaseVoucherInTx).mockClear()

      const order = makeOrder({
        id: 9,
        userId: 50,
        status: OrderStatus.PENDING,
        paymentStatus: PaymentStatus.PENDING,
        voucherCode: 'SALE20K',
      })
      vi.mocked(orderRepo.findOrderById).mockResolvedValueOnce(order)
      vi.mocked(orderRepo.claimOrderStatusTransition).mockResolvedValueOnce(0)

      await expect(
        orderService.cancelOrderByCustomer(
          9,
          { userId: 50, role: UserRole.USER },
          { cancelReason: 'Hủy đồng thời' },
          fakeReq,
        ),
      ).rejects.toThrow(ConflictError)

      expect(incrementOnlineStockInTx).not.toHaveBeenCalled()
      expect(releaseVoucherInTx).not.toHaveBeenCalled()
    })

    it('chặn người lạ hủy đơn và ghi SecurityAuditLog ABAC_DENIED ngoài transaction', async () => {
      vi.mocked(orderRepo.claimOrderStatusTransition).mockClear()
      vi.mocked(recordSecurityAuditLog).mockClear()

      vi.mocked(orderRepo.findOrderById).mockResolvedValueOnce(
        makeOrder({ id: 10, userId: 50 }),
      )

      await expect(
        orderService.cancelOrderByCustomer(
          10,
          { userId: 99, role: UserRole.USER },
          { cancelReason: 'Hủy hộ' },
          fakeReq,
        ),
      ).rejects.toThrow(ForbiddenError)

      expect(orderRepo.claimOrderStatusTransition).not.toHaveBeenCalled()
      expect(recordSecurityAuditLog).toHaveBeenCalledWith(
        expect.objectContaining({
          actionType: SecurityActionType.ABAC_DENIED,
          targetEntity: 'Order',
          targetId: 10,
          severity: SeverityLevel.WARNING,
          userId: 99,
        }),
      )
    })

    it('bỏ qua thông báo khi cập nhật trạng thái trùng với trạng thái hiện tại (no-op)', async () => {
      vi.mocked(orderRepo.claimOrderStatusTransition).mockClear()
      vi.mocked(notifyUser).mockClear()

      vi.mocked(orderRepo.findOrderById).mockResolvedValueOnce(
        makeOrder({ id: 11, status: OrderStatus.CONFIRMED }),
      )

      const result = await orderService.updateOrderStatus(11, {
        status: OrderStatus.CONFIRMED,
      })

      expect(orderRepo.claimOrderStatusTransition).not.toHaveBeenCalled()
      expect(notifyUser).not.toHaveBeenCalled()
      expect(result.status).toBe(OrderStatus.CONFIRMED)
    })

    it('chặn chuyển đơn PICKUP_AT_VENUE sang trạng thái SHIPPING và chặn chuyển sai state machine', async () => {
      vi.mocked(orderRepo.findOrderById).mockResolvedValueOnce(
        makeOrder({
          fulfillmentType: FulfillmentType.PICKUP_AT_VENUE,
          paymentStatus: PaymentStatus.PAID,
          status: OrderStatus.PREPARING,
        }),
      )
      await expect(
        orderService.updateOrderStatus(1, { status: OrderStatus.SHIPPING }),
      ).rejects.toThrow(BadRequestError)

      vi.mocked(orderRepo.findOrderById).mockResolvedValueOnce(
        makeOrder({ status: OrderStatus.COMPLETED }),
      )
      await expect(
        orderService.updateOrderStatus(1, { status: OrderStatus.CANCELLED }),
      ).rejects.toThrow(BadRequestError)

      vi.mocked(orderRepo.findOrderById).mockResolvedValueOnce(
        makeOrder({
          fulfillmentType: FulfillmentType.DELIVERY,
          paymentStatus: PaymentStatus.PAID,
          status: OrderStatus.CONFIRMED,
        }),
      )
      await expect(
        orderService.updateOrderStatus(1, { status: OrderStatus.COMPLETED }),
      ).rejects.toThrow(BadRequestError)

      vi.mocked(orderRepo.findOrderById).mockResolvedValueOnce(
        makeOrder({
          fulfillmentType: FulfillmentType.DELIVERY,
          paymentStatus: PaymentStatus.PAID,
          status: OrderStatus.PREPARING,
        }),
      )
      await expect(
        orderService.updateOrderStatus(1, { status: OrderStatus.COMPLETED }),
      ).rejects.toThrow(BadRequestError)
    })

    it('hoàn tất đơn PAID: hoàn kho rental và cộng ví chủ shop phân biệt voucher sàn, voucher shop, không voucher', async () => {
      vi.mocked(creditOrderPartnerPayoutInTx).mockClear()
      vi.mocked(orderRepo.findOrderVoucherShopId).mockClear()
      vi.mocked(incrementRentalStockInTx).mockClear()

      // 1. Voucher sàn (voucherShopId = null) kèm item RENTAL
      const platformVoucherOrder = makeOrder({
        id: 31,
        venueId: 20,
        fulfillmentType: FulfillmentType.PICKUP_AT_VENUE,
        paymentStatus: PaymentStatus.PAID,
        status: OrderStatus.CONFIRMED,
        itemsSubTotal: 200_000n,
        shippingFee: 0n,
        voucherCode: 'SAN20K',
        voucherDiscount: 20_000n,
        platformCommission: 18_000n,
        items: [
          {
            id: 310,
            orderId: 31,
            productId: 200,
            itemType: OrderItemType.RENTAL,
            productName: 'Vợt thuê',
            unitPrice: 50_000n,
            quantity: 2,
            rentalSlots: 2,
            product: { id: 200, name: 'Vợt thuê', slug: 'vot-thue', thumbnailUrl: '', specs: null },
            review: null,
            returnRequests: [],
          },
        ],
      })
      vi.mocked(orderRepo.findOrderById)
        .mockResolvedValueOnce(platformVoucherOrder)
        .mockResolvedValueOnce({ ...platformVoucherOrder, status: OrderStatus.COMPLETED })
      vi.mocked(orderRepo.claimOrderStatusTransition).mockResolvedValueOnce(1)
      vi.mocked(orderRepo.findOrderVoucherShopId).mockResolvedValueOnce(null)
      const mintedVoucher = { id: 888, code: 'REWARD-ORD31', ownerUserId: 99 }
      vi.mocked(processReferralRewardOnCompletion).mockResolvedValueOnce(mintedVoucher as never)

      await orderService.updateOrderStatus(31, { status: OrderStatus.COMPLETED }, fakeReq)
      expect(incrementRentalStockInTx).toHaveBeenCalledWith(fakeTx, 20, 200, 2)
      expect(orderRepo.findOrderVoucherShopId).toHaveBeenCalledWith(31, 'SAN20K', fakeTx)
      expect(creditOrderPartnerPayoutInTx).toHaveBeenCalledWith(fakeTx, {
        orderId: 31,
        orderCode: platformVoucherOrder.orderCode,
        shopId: platformVoucherOrder.shopId,
        partnerUserId: platformVoucherOrder.shop.ownerId,
        itemsSubTotal: 200_000n,
        shippingFee: 0n,
        voucherDiscount: 20_000n,
        voucherShopId: null,
        platformCommission: 18_000n,
        req: fakeReq,
      })
      expect(processReferralRewardOnCompletion).toHaveBeenCalledWith(
        platformVoucherOrder.userId,
        platformVoucherOrder.finalTotal,
        fakeTx,
      )
      expect(notifyReferralRewardEarned).toHaveBeenCalledWith(mintedVoucher)

      // 2. Voucher shop (voucherShopId = shopId)
      const shopVoucherOrder = makeOrder({
        id: 32,
        paymentStatus: PaymentStatus.PAID,
        status: OrderStatus.DELIVERED,
        deliveredAt: new Date(Date.now() - 11 * 86_400_000),
        voucherCode: 'SHOP30K',
        voucherDiscount: 30_000n,
        platformCommission: 17_000n,
        shippingFee: 30_000n,
      })
      vi.mocked(orderRepo.findOrderById)
        .mockResolvedValueOnce(shopVoucherOrder)
        .mockResolvedValueOnce({ ...shopVoucherOrder, status: OrderStatus.COMPLETED })
      vi.mocked(orderRepo.claimOrderStatusTransition).mockResolvedValueOnce(1)
      vi.mocked(orderRepo.findOrderVoucherShopId).mockResolvedValueOnce(shopVoucherOrder.shopId)

      await orderService.updateOrderStatus(32, { status: OrderStatus.COMPLETED }, fakeReq)
      expect(creditOrderPartnerPayoutInTx).toHaveBeenLastCalledWith(fakeTx, {
        orderId: 32,
        orderCode: shopVoucherOrder.orderCode,
        shopId: shopVoucherOrder.shopId,
        partnerUserId: shopVoucherOrder.shop.ownerId,
        itemsSubTotal: shopVoucherOrder.itemsSubTotal,
        shippingFee: 30_000n,
        voucherDiscount: 30_000n,
        voucherShopId: shopVoucherOrder.shopId,
        platformCommission: shopVoucherOrder.platformCommission,
        req: fakeReq,
      })

      // 3. Không có voucher (voucherDiscount = 0n) -> không query findOrderVoucherShopId
      vi.mocked(orderRepo.findOrderVoucherShopId).mockClear()
      const noVoucherOrder = makeOrder({
        id: 33,
        paymentStatus: PaymentStatus.PAID,
        status: OrderStatus.DELIVERED,
        deliveredAt: new Date(Date.now() - 11 * 86_400_000),
        voucherCode: null,
        voucherDiscount: 0n,
        platformCommission: 20_000n,
      })
      vi.mocked(orderRepo.findOrderById)
        .mockResolvedValueOnce(noVoucherOrder)
        .mockResolvedValueOnce({ ...noVoucherOrder, status: OrderStatus.COMPLETED })
      vi.mocked(orderRepo.claimOrderStatusTransition).mockResolvedValueOnce(1)

      await orderService.updateOrderStatus(33, { status: OrderStatus.COMPLETED })
      expect(orderRepo.findOrderVoucherShopId).not.toHaveBeenCalled()
      expect(creditOrderPartnerPayoutInTx).toHaveBeenLastCalledWith(fakeTx, {
        orderId: 33,
        orderCode: noVoucherOrder.orderCode,
        shopId: noVoucherOrder.shopId,
        partnerUserId: noVoucherOrder.shop.ownerId,
        itemsSubTotal: noVoucherOrder.itemsSubTotal,
        shippingFee: noVoucherOrder.shippingFee,
        voucherDiscount: 0n,
        voucherShopId: null,
        platformCommission: noVoucherOrder.platformCommission,
        req: undefined,
      })

      // 4. Xung đột đồng thời (claimOrderStatusTransition = 0) -> không cộng ví
      vi.mocked(creditOrderPartnerPayoutInTx).mockClear()
      vi.mocked(orderRepo.findOrderById).mockResolvedValueOnce(noVoucherOrder)
      vi.mocked(orderRepo.claimOrderStatusTransition).mockResolvedValueOnce(0)

      await expect(
        orderService.updateOrderStatus(33, { status: OrderStatus.COMPLETED }),
      ).rejects.toThrow(ConflictError)
      expect(creditOrderPartnerPayoutInTx).not.toHaveBeenCalled()
    })

    it('listOrders phân quyền scope my / shop / all và cho ADMIN lọc shopId khi scope=shop', async () => {
      vi.mocked(orderRepo.findOrders).mockResolvedValue({ totalItems: 1, items: [makeOrder()] })

      await expect(
        orderService.listOrders(
          { page: 1, limit: 10, scope: 'all' },
          { userId: 50, role: UserRole.USER },
        ),
      ).rejects.toThrow(ForbiddenError)

      await orderService.listOrders(
        { page: 1, limit: 10, scope: 'all', shopId: 12 },
        { userId: 1, role: UserRole.ADMIN },
      )
      expect(orderRepo.findOrders).toHaveBeenLastCalledWith(
        expect.objectContaining({ shopId: 12 }),
        0,
        10,
      )

      await orderService.listOrders(
        { page: 1, limit: 10, scope: 'shop', shopId: 9 },
        { userId: 1, role: UserRole.ADMIN },
      )
      expect(orderRepo.findOrders).toHaveBeenLastCalledWith(
        expect.objectContaining({ shopId: 9 }),
        0,
        10,
      )

      vi.mocked(orderRepo.findShopByOwnerId).mockResolvedValueOnce(null)
      const emptyPartner = await orderService.listOrders(
        { page: 1, limit: 10, scope: 'shop' },
        { userId: 20, role: UserRole.PARTNER },
      )
      expect(emptyPartner).toEqual({
        items: [],
        pagination: { page: 1, limit: 10, totalItems: 0 },
      })

      await orderService.listOrders(
        { page: 1, limit: 10, scope: 'my' },
        { userId: 50, role: UserRole.USER },
      )
      expect(orderRepo.findOrders).toHaveBeenLastCalledWith(
        expect.objectContaining({ userId: 50 }),
        0,
        10,
      )
    })

    it('createOrder ghi SecurityAuditLog ABAC_DENIED khi gắn bookingId của người khác và getOrderById ném NotFoundError khi thiếu', async () => {
      vi.mocked(orderRepo.findOrderById).mockResolvedValueOnce(null)
      await expect(
        orderService.getOrderById(404, { userId: 50, role: UserRole.USER }, fakeReq),
      ).rejects.toThrow(NotFoundError)

      vi.mocked(orderRepo.findShopById).mockResolvedValueOnce({
        id: 5,
        ownerId: 10,
        name: 'Shop Sân',
        commissionRate: new Prisma.Decimal('10.00'),
        allowDelivery: false,
        status: ShopStatus.ACTIVE,
      })
      vi.mocked(orderRepo.findVenueById).mockResolvedValueOnce({
        id: 20,
        ownerId: 10,
        name: 'Sân Phú Mỹ',
        status: VenueStatus.ACTIVE,
      })
      vi.mocked(orderRepo.findBookingForOrder).mockResolvedValueOnce({
        id: 77,
        userId: 999,
        paymentMode: PaymentMode.FULL_PAYMENT,
        status: BookingStatus.CONFIRMED,
        holdExpiresAt: null,
        startTime: new Date('1970-01-01T18:00:00.000Z'),
        endTime: new Date('1970-01-01T20:00:00.000Z'),
        court: { venueId: 20 },
      })

      await expect(
        orderService.createOrder(
          50,
          {
            shopId: 5,
            venueId: 20,
            bookingId: 77,
            channel: OrderChannel.VENUE_PAGE,
            fulfillmentType: FulfillmentType.PICKUP_AT_VENUE,
            items: [{ productId: 200, itemType: OrderItemType.RENTAL, quantity: 1, rentalSlots: 1 }],
            clearFromCart: false,
          },
          fakeReq,
        ),
      ).rejects.toThrow(ForbiddenError)

      expect(recordSecurityAuditLog).toHaveBeenCalledWith(
        expect.objectContaining({
          actionType: SecurityActionType.ABAC_DENIED,
          targetEntity: 'Booking',
          targetId: 77,
          userId: 50,
        }),
      )
    })

    it('ném ConflictError nếu mức giảm giá từ applyVoucherInTx bị thay đổi so với bước preview khi checkout', async () => {
      vi.mocked(orderRepo.findShopById).mockResolvedValueOnce({
        id: 5,
        ownerId: 10,
        name: 'Shop A',
        commissionRate: new Prisma.Decimal('10.00'),
        allowDelivery: true,
        status: ShopStatus.ACTIVE,
      })
      vi.mocked(orderRepo.findProductsByIds).mockResolvedValueOnce([
        {
          id: 100,
          shopId: 5,
          name: 'Giày Yonex',
          businessType: ProductBusinessType.SALE_ONLY,
          salePrice: 100_000n,
          onlineStockQty: 10,
          isSellOnline: true,
          status: ProductStatus.ACTIVE,
        },
      ])
      vi.mocked(evaluateVoucherForUser).mockResolvedValueOnce({
        voucherId: 3,
        code: 'SALE20K',
        discountType: DiscountType.FIXED_AMOUNT,
        discountValue: 20_000n,
        discountAmount: 20_000n,
        finalAmount: 80_000n,
        voucher: {} as never,
      })
      vi.mocked(orderRepo.createOrderWithItems).mockResolvedValueOnce(makeOrder())
      vi.mocked(applyVoucherInTx).mockResolvedValueOnce({
        voucherId: 3,
        code: 'SALE20K',
        discountAmount: 10_000n,
        finalAmount: 90_000n,
        redemption: {} as never,
      })

      await expect(
        orderService.createOrder(
          50,
          {
            shopId: 5,
            channel: OrderChannel.MARKETPLACE,
            fulfillmentType: FulfillmentType.DELIVERY,
            items: [{ productId: 100, itemType: OrderItemType.SALE, quantity: 1, rentalSlots: 1 }],
            voucherCode: 'SALE20K',
            deliveryInfo: {
              receiverName: 'Khách A',
              phoneNumber: '0909111222',
              province: 'TP. Hồ Chí Minh',
              district: 'Quận 7',
              fullAddress: '123 Nguyễn Thị Thập',
            },
            clearFromCart: false,
          },
          fakeReq,
        ),
      ).rejects.toThrow(ConflictError)
      expect(evaluateVoucherForUser).toHaveBeenCalledWith(
        expect.objectContaining({ code: 'SALE20K' }),
        fakeTx,
        fakeReq,
      )
    })

    it('getOrderInvoicePdf chặn đơn chưa PAID hoặc đã CANCELLED và tạo hóa đơn PDF cho đơn PICKUP_AT_VENUE đã PAID', async () => {
      vi.mocked(orderRepo.findOrderById).mockResolvedValueOnce(
        makeOrder({ paymentStatus: PaymentStatus.PENDING, status: OrderStatus.PENDING }),
      )
      await expect(
        orderService.getOrderInvoicePdf(1, { userId: 50, role: UserRole.USER }, fakeReq),
      ).rejects.toThrow(BadRequestError)

      vi.mocked(orderRepo.findOrderById).mockResolvedValueOnce(
        makeOrder({ paymentStatus: PaymentStatus.PAID, status: OrderStatus.CANCELLED }),
      )
      await expect(
        orderService.getOrderInvoicePdf(1, { userId: 50, role: UserRole.USER }, fakeReq),
      ).rejects.toThrow(BadRequestError)

      vi.mocked(orderRepo.findOrderById).mockResolvedValueOnce(
        makeOrder({
          paymentStatus: PaymentStatus.PAID,
          status: OrderStatus.CONFIRMED,
          fulfillmentType: FulfillmentType.PICKUP_AT_VENUE,
          venue: { id: 20, name: 'Sân Phú Mỹ', slug: 'san-phu-my', district: 'Quận 7' },
        }),
      )
      await orderService.getOrderInvoicePdf(1, { userId: 50, role: UserRole.USER }, fakeReq)
      expect(generateOrderInvoicePdf).toHaveBeenCalledWith(
        expect.objectContaining({
          orderCode: 'ORD-20261214-ABCD1234',
          deliveryAddress: 'Nhận tại sân: Sân Phú Mỹ (Quận 7)',
        }),
      )
    })
  })

  describe('DELIVERED window, confirmOrderReceivedByCustomer & autoCompleteDeliveredOrderInTx', () => {
    beforeEach(() => {
      vi.mocked(creditOrderPartnerPayoutInTx).mockClear()
      vi.mocked(incrementRentalStockInTx).mockClear()
      vi.mocked(processReferralRewardOnCompletion).mockClear()
      vi.mocked(orderRepo.updateOrderPlatformCommissionInTx).mockClear()
    })

    it('chặn đơn 100% RENTAL chuyển sang DELIVERED', async () => {
      vi.mocked(orderRepo.lockOrderForUpdateInTx).mockResolvedValue(true)
      const rentalOnlyOrder = makeOrder({
        venueId: 20,
        fulfillmentType: FulfillmentType.PICKUP_AT_VENUE,
        status: OrderStatus.CONFIRMED,
        paymentStatus: PaymentStatus.PAID,
        items: [
          {
            ...makeOrder().items[0],
            itemType: OrderItemType.RENTAL,
            productId: 200,
            quantity: 1,
            rentalSlots: 2,
          },
        ],
      })
      vi.mocked(orderRepo.findOrderById).mockResolvedValueOnce(rentalOnlyOrder)
      await expect(
        orderService.updateOrderStatus(1, { status: OrderStatus.DELIVERED }),
      ).rejects.toThrow(BadRequestError)
    })

    it('chặn đơn có sản phẩm SALE nhảy thẳng SHIPPING -> COMPLETED, cho phép SHIPPING -> DELIVERED mà chưa giải ngân', async () => {
      vi.mocked(orderRepo.lockOrderForUpdateInTx).mockResolvedValue(true)
      const shippingSaleOrder = makeOrder({
        status: OrderStatus.SHIPPING,
        paymentStatus: PaymentStatus.PAID,
      })

      vi.mocked(orderRepo.findOrderById).mockResolvedValueOnce(shippingSaleOrder)
      await expect(orderService.updateOrderStatus(1, { status: OrderStatus.COMPLETED })).rejects.toThrow(
        BadRequestError,
      )

      vi.mocked(orderRepo.findOrderById)
        .mockResolvedValueOnce(shippingSaleOrder)
        .mockResolvedValueOnce({ ...shippingSaleOrder, status: OrderStatus.DELIVERED, deliveredAt: new Date() })
      vi.mocked(orderRepo.claimOrderStatusTransition).mockResolvedValueOnce(1)

      const delivered = await orderService.updateOrderStatus(1, { status: OrderStatus.DELIVERED })
      expect(delivered.status).toBe(OrderStatus.DELIVERED)
      expect(creditOrderPartnerPayoutInTx).not.toHaveBeenCalled()
    })

    it('đơn 100% RENTAL tại sân vẫn đi thẳng CONFIRMED -> COMPLETED và hoàn kho thuê + giải ngân ngay', async () => {
      vi.mocked(orderRepo.lockOrderForUpdateInTx).mockResolvedValue(true)
      const rentalOnlyOrder = makeOrder({
        venueId: 20,
        fulfillmentType: FulfillmentType.PICKUP_AT_VENUE,
        status: OrderStatus.CONFIRMED,
        paymentStatus: PaymentStatus.PAID,
        shippingFee: 0n,
        voucherCode: null,
        voucherDiscount: 0n,
        items: [
          {
            ...makeOrder().items[0],
            itemType: OrderItemType.RENTAL,
            productId: 200,
            quantity: 2,
            rentalSlots: 2,
          },
        ],
      })
      vi.mocked(orderRepo.findOrderById)
        .mockResolvedValueOnce(rentalOnlyOrder)
        .mockResolvedValueOnce({ ...rentalOnlyOrder, status: OrderStatus.COMPLETED })
      vi.mocked(orderRepo.claimOrderStatusTransition).mockResolvedValueOnce(1)

      await orderService.updateOrderStatus(1, { status: OrderStatus.COMPLETED })
      expect(incrementRentalStockInTx).toHaveBeenCalledWith(fakeTx, 20, 200, 2)
      expect(creditOrderPartnerPayoutInTx).toHaveBeenCalledTimes(1)
    })

    it('confirmOrderReceivedByCustomer: chặn khi còn ReturnRequest PENDING, giải ngân phần còn lại khi có hoàn 1 phần', async () => {
      vi.mocked(orderRepo.lockOrderForUpdateInTx).mockResolvedValue(true)
      const deliveredOrder = makeOrder({
        id: 40,
        status: OrderStatus.DELIVERED,
        paymentStatus: PaymentStatus.PAID,
        deliveredAt: new Date('2026-12-15T00:00:00.000Z'),
        itemsSubTotal: 200_000n,
        shippingFee: 30_000n,
        voucherDiscount: 20_000n,
        finalTotal: 210_000n,
      })

      vi.mocked(orderRepo.findOrderById).mockResolvedValueOnce(deliveredOrder)
      vi.mocked(orderRepo.claimOrderStatusTransition).mockResolvedValueOnce(1)
      vi.mocked(countPendingReturnsByOrderId).mockResolvedValueOnce(1)
      await expect(
        orderService.confirmOrderReceivedByCustomer(40, { userId: 50, role: UserRole.USER }, fakeReq),
      ).rejects.toThrow(BadRequestError)

      vi.mocked(orderRepo.findOrderById)
        .mockResolvedValueOnce(deliveredOrder)
        .mockResolvedValueOnce({ ...deliveredOrder, status: OrderStatus.COMPLETED })
      vi.mocked(orderRepo.claimOrderStatusTransition).mockResolvedValueOnce(1)
      vi.mocked(countPendingReturnsByOrderId).mockResolvedValueOnce(0)
      vi.mocked(findRefundedReturnsByOrderId).mockResolvedValueOnce([
        { id: 90, quantity: 1, refundAmount: 90_000n, orderItem: { unitPrice: 100_000n } },
      ])
      vi.mocked(orderRepo.findOrderVoucherShopId).mockResolvedValueOnce(5)

      await orderService.confirmOrderReceivedByCustomer(40, { userId: 50, role: UserRole.USER }, fakeReq)
      expect(orderRepo.updateOrderPlatformCommissionInTx).toHaveBeenCalledWith(40, 9_000n, fakeTx)
      expect(creditOrderPartnerPayoutInTx).toHaveBeenCalledWith(
        fakeTx,
        expect.objectContaining({
          orderId: 40,
          itemsSubTotal: 100_000n,
          shippingFee: 30_000n,
          voucherDiscount: 10_000n,
          voucherShopId: 5,
          platformCommission: 9_000n,
        }),
      )
      expect(processReferralRewardOnCompletion).toHaveBeenCalledWith(50, 120_000n, fakeTx)
    })

    it('autoCompleteDeliveredOrderInTx bỏ qua đơn chưa qua 10 ngày hoặc còn return PENDING, và chốt khi đủ điều kiện', async () => {
      const cutoff = new Date('2026-12-15T00:00:00.000Z')
      const now = new Date('2026-12-25T00:00:00.000Z')
      vi.mocked(orderRepo.lockOrderForUpdateInTx).mockResolvedValue(true)

      vi.mocked(orderRepo.findOrderById).mockResolvedValueOnce(
        makeOrder({ status: OrderStatus.DELIVERED, paymentStatus: PaymentStatus.PAID, deliveredAt: new Date('2026-12-20T00:00:00.000Z') }),
      )
      expect((await orderService.autoCompleteDeliveredOrderInTx(fakeTx, 1, cutoff, now)).completed).toBe(false)

      vi.mocked(orderRepo.findOrderById).mockResolvedValueOnce(
        makeOrder({ status: OrderStatus.DELIVERED, paymentStatus: PaymentStatus.PAID, deliveredAt: new Date('2026-12-14T00:00:00.000Z') }),
      )
      vi.mocked(countPendingReturnsByOrderId).mockResolvedValueOnce(1)
      expect((await orderService.autoCompleteDeliveredOrderInTx(fakeTx, 1, cutoff, now)).completed).toBe(false)

      vi.mocked(orderRepo.findOrderById).mockResolvedValueOnce(
        makeOrder({ status: OrderStatus.DELIVERED, paymentStatus: PaymentStatus.PAID, deliveredAt: new Date('2026-12-14T00:00:00.000Z') }),
      )
      vi.mocked(countPendingReturnsByOrderId).mockResolvedValueOnce(0)
      vi.mocked(findRefundedReturnsByOrderId).mockResolvedValueOnce([])
      vi.mocked(orderRepo.claimOrderStatusTransition).mockResolvedValueOnce(1)
      vi.mocked(orderRepo.findOrderVoucherShopId).mockResolvedValueOnce(null)

      const res = await orderService.autoCompleteDeliveredOrderInTx(fakeTx, 1, cutoff, now)
      expect(res.completed).toBe(true)
      expect(creditOrderPartnerPayoutInTx).toHaveBeenCalledTimes(1)
    })
  })
})
