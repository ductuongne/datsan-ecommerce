import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Request } from 'express'
import {
  FulfillmentType,
  OrderItemType,
  OrderStatus,
  PaymentStatus,
  Prisma,
  ReturnMediaType,
  ReturnStatus,
  SecurityActionType,
  UserRole,
} from '@/generated/prisma/client'
import { BadRequestError, ConflictError, ForbiddenError, NotFoundError } from '@/common/errors'

vi.mock('@/database/prisma', () => ({ prisma: { $transaction: vi.fn() } }))
vi.mock('@/middlewares/interceptors/audit-log.interceptor', () => ({
  recordSecurityAuditLog: vi.fn().mockResolvedValue(undefined),
}))
vi.mock('@/modules/marketplace/product/product.service', () => ({
  incrementOnlineStockInTx: vi.fn().mockResolvedValue(undefined),
}))
vi.mock('@/modules/marketplace/venue-product/venue-product.service', () => ({
  incrementVenueSaleStockInTx: vi.fn().mockResolvedValue(undefined),
}))
vi.mock('@/modules/engage-promo/notification/notification.service', () => ({
  notifyShopOwner: vi.fn(),
  notifyUser: vi.fn(),
}))
vi.mock('./return.repo')

import { prisma } from '@/database/prisma'
import { recordSecurityAuditLog } from '@/middlewares/interceptors/audit-log.interceptor'
import { incrementOnlineStockInTx } from '@/modules/marketplace/product/product.service'
import { incrementVenueSaleStockInTx } from '@/modules/marketplace/venue-product/venue-product.service'
import { notifyShopOwner, notifyUser } from '@/modules/engage-promo/notification/notification.service'
import * as returnRepo from './return.repo'
import * as returnService from './return.service'

const fakeTx = {} as unknown as Prisma.TransactionClient
const fakeReq = { headers: { 'user-agent': 'vitest' }, ip: '127.0.0.1' } as unknown as Request
const now = new Date('2026-12-20T10:00:00.000Z')

const makeOrderItem = (overrides: Record<string, unknown> = {}) => ({
  id: 11,
  orderId: 1,
  productId: 100,
  itemType: OrderItemType.SALE,
  productName: 'Vợt Yonex',
  unitPrice: 100_000n,
  quantity: 3,
  rentalSlots: 1,
  order: {
    id: 1,
    orderCode: 'ORD-20261215-AAAA1111',
    userId: 50,
    shopId: 5,
    venueId: null,
    fulfillmentType: FulfillmentType.DELIVERY,
    itemsSubTotal: 300_000n,
    shippingFee: 30_000n,
    voucherDiscount: 50_000n,
    finalTotal: 280_000n,
    paymentStatus: PaymentStatus.PAID,
    status: OrderStatus.DELIVERED,
    deliveredAt: new Date('2026-12-15T10:00:00.000Z'),
    shop: {
      id: 5,
      ownerId: 10,
      name: 'Shop A',
      commissionRate: new Prisma.Decimal('10.00'),
    },
  },
  ...overrides,
})

const makeReturnDetail = (overrides: Record<string, unknown> = {}) => ({
  id: 90,
  orderItemId: 11,
  quantity: 1,
  reason: 'Lỗi rách lưới',
  description: 'Sản phẩm bị lỗi khi mở hộp',
  status: ReturnStatus.PENDING,
  refundAmount: 83_333n,
  rejectReason: null,
  restock: false,
  createdAt: now,
  updatedAt: now,
  resolvedAt: null,
  media: [{ id: 1, returnRequestId: 90, mediaUrl: 'https://cdn/a.jpg', mediaType: ReturnMediaType.IMAGE }],
  orderItem: makeOrderItem(),
  ...overrides,
})

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(prisma.$transaction).mockImplementation((async (cb: (tx: Prisma.TransactionClient) => Promise<unknown>) =>
    cb(fakeTx)) as unknown as typeof prisma.$transaction)
  vi.mocked(returnRepo.lockOrderForUpdateInTx).mockResolvedValue(true)
})

describe('calculateReturnRefundAmount (BigInt & làm tròn voucher)', () => {
  it('chia đều voucher làm tròn lên ở các lần lẻ và hoàn đủ phần dư ở lần trả cuối (tránh vượt tổng)', () => {
    const r1 = returnService.calculateReturnRefundAmount({
      itemsSubTotal: 300_000n,
      voucherDiscount: 50_000n,
      grossReturn: 100_000n,
      alreadyReturnedGross: 0n,
      alreadyRefunded: 0n,
    })
    const r2 = returnService.calculateReturnRefundAmount({
      itemsSubTotal: 300_000n,
      voucherDiscount: 50_000n,
      grossReturn: 100_000n,
      alreadyReturnedGross: 100_000n,
      alreadyRefunded: r1,
    })
    const r3 = returnService.calculateReturnRefundAmount({
      itemsSubTotal: 300_000n,
      voucherDiscount: 50_000n,
      grossReturn: 100_000n,
      alreadyReturnedGross: 200_000n,
      alreadyRefunded: r1 + r2,
    })
    expect(r1).toBe(83_333n)
    expect(r2).toBe(83_333n)
    expect(r3).toBe(83_334n)
    expect(r1 + r2 + r3).toBe(250_000n)
  })

  it('trả về 0n khi đã chạm trần hoặc đơn giảm 100%', () => {
    expect(
      returnService.calculateReturnRefundAmount({
        itemsSubTotal: 200_000n,
        voucherDiscount: 200_000n,
        grossReturn: 100_000n,
        alreadyReturnedGross: 0n,
        alreadyRefunded: 0n,
      }),
    ).toBe(0n)
  })
})

describe('createReturnRequest', () => {
  const validInput = {
    orderItemId: 11,
    quantity: 1,
    reason: 'Lỗi sản xuất',
    description: 'Bị móp khung vợt ngay khi nhận hàng',
    media: [{ mediaUrl: 'https://cdn/proof.jpg', mediaType: ReturnMediaType.IMAGE }],
  }

  it('tạo yêu cầu hợp lệ trong hạn 10 ngày, tính refundAmount và báo chủ shop', async () => {
    vi.mocked(returnRepo.findOrderItemWithOrder)
      .mockResolvedValueOnce(makeOrderItem() as never)
      .mockResolvedValueOnce(makeOrderItem() as never)
    vi.mocked(returnRepo.findActiveReturnsByOrderId).mockResolvedValueOnce([])
    vi.mocked(returnRepo.createReturnRequest).mockResolvedValueOnce(makeReturnDetail() as never)

    const res = await returnService.createReturnRequest(50, validInput, fakeReq, now)
    expect(returnRepo.createReturnRequest).toHaveBeenCalledWith(
      expect.objectContaining({ orderItemId: 11, quantity: 1, refundAmount: 83_333n }),
      fakeTx,
    )
    expect(notifyShopOwner).toHaveBeenCalledWith(5, expect.objectContaining({ type: 'RETURN_REQUEST_UPDATED' }))
    expect(res.id).toBe(90)
  })

  it('chặn người lạ (ABAC + audit), đồ RENTAL, đơn chưa DELIVERED, quá 10 ngày và vượt số lượng còn lại', async () => {
    vi.mocked(returnRepo.findOrderItemWithOrder).mockResolvedValueOnce(makeOrderItem() as never)
    await expect(returnService.createReturnRequest(999, validInput, fakeReq, now)).rejects.toThrow(ForbiddenError)
    expect(recordSecurityAuditLog).toHaveBeenCalledWith(
      expect.objectContaining({ actionType: SecurityActionType.ABAC_DENIED, targetEntity: 'OrderItem', targetId: 11 }),
    )

    const rentalItem = makeOrderItem({ itemType: OrderItemType.RENTAL })
    vi.mocked(returnRepo.findOrderItemWithOrder)
      .mockResolvedValueOnce(rentalItem as never)
      .mockResolvedValueOnce(rentalItem as never)
    await expect(returnService.createReturnRequest(50, validInput, fakeReq, now)).rejects.toThrow(BadRequestError)

    const completedItem = makeOrderItem({ order: { ...makeOrderItem().order, status: OrderStatus.COMPLETED } })
    vi.mocked(returnRepo.findOrderItemWithOrder)
      .mockResolvedValueOnce(completedItem as never)
      .mockResolvedValueOnce(completedItem as never)
    await expect(returnService.createReturnRequest(50, validInput, fakeReq, now)).rejects.toThrow(BadRequestError)

    const after10Days = new Date('2026-12-25T10:00:00.001Z')
    vi.mocked(returnRepo.findOrderItemWithOrder)
      .mockResolvedValueOnce(makeOrderItem() as never)
      .mockResolvedValueOnce(makeOrderItem() as never)
    await expect(returnService.createReturnRequest(50, validInput, fakeReq, after10Days)).rejects.toThrow(
      BadRequestError,
    )

    vi.mocked(returnRepo.findOrderItemWithOrder)
      .mockResolvedValueOnce(makeOrderItem() as never)
      .mockResolvedValueOnce(makeOrderItem() as never)
    vi.mocked(returnRepo.findActiveReturnsByOrderId).mockResolvedValueOnce([
      { id: 88, orderItemId: 11, quantity: 2, status: ReturnStatus.PENDING, refundAmount: 166_666n, orderItem: { unitPrice: 100_000n } },
    ])
    await expect(
      returnService.createReturnRequest(50, { ...validInput, quantity: 2 }, fakeReq, now),
    ).rejects.toThrow(BadRequestError)
  })
})

describe('approveReturnRequest & rejectReturnRequest & cancelReturnRequestByCustomer', () => {
  it('Partner duyệt 1 bước: hoàn ví ngay, không hoàn voucher, restock theo kênh DELIVERY / PICKUP_AT_VENUE', async () => {
    const pending = makeReturnDetail({ quantity: 2 })
    const refunded = makeReturnDetail({ status: ReturnStatus.REFUNDED, refundAmount: 166_666n, restock: true })
    vi.mocked(returnRepo.findReturnRequestById)
      .mockResolvedValueOnce(pending as never)
      .mockResolvedValueOnce(pending as never)
      .mockResolvedValueOnce(refunded as never)
    vi.mocked(returnRepo.findRefundedReturnsByOrderId).mockResolvedValueOnce([])
    vi.mocked(returnRepo.claimReturnStatusTransitionInTx).mockResolvedValueOnce(1)

    const res = await returnService.approveReturnRequest(
      90,
      { userId: 10, role: UserRole.PARTNER },
      { restock: true },
      fakeReq,
    )
    expect(returnRepo.creditReturnRefundToWalletInTx).toHaveBeenCalledWith(
      expect.objectContaining({ returnRequestId: 90, userId: 50, refundAmount: 166_666n }),
      fakeTx,
    )
    // netOriginal = 300k - 50k = 250k; remainingNet = 250k - 166_666 = 83_334; 10% rounded = 8_333
    expect(returnRepo.updateOrderPlatformCommissionInTx).toHaveBeenCalledWith(1, 8_333n, fakeTx)
    expect(incrementOnlineStockInTx).toHaveBeenCalledWith(fakeTx, 100, 2)
    expect(incrementVenueSaleStockInTx).not.toHaveBeenCalled()
    expect(notifyUser).toHaveBeenCalledWith(50, expect.objectContaining({ type: 'RETURN_REQUEST_UPDATED' }))
    expect(res.status).toBe(ReturnStatus.REFUNDED)
  })

  it('restock=false không cộng lại tồn kho; PICKUP_AT_VENUE restock=true cộng vào VenueProduct', async () => {
    const pickupReturn = makeReturnDetail({
      orderItem: makeOrderItem({
        order: { ...makeOrderItem().order, fulfillmentType: FulfillmentType.PICKUP_AT_VENUE, venueId: 20 },
      }),
    })
    vi.mocked(returnRepo.findReturnRequestById)
      .mockResolvedValueOnce(pickupReturn as never)
      .mockResolvedValueOnce(pickupReturn as never)
      .mockResolvedValueOnce({ ...pickupReturn, status: ReturnStatus.REFUNDED } as never)
    vi.mocked(returnRepo.findRefundedReturnsByOrderId).mockResolvedValueOnce([])
    vi.mocked(returnRepo.claimReturnStatusTransitionInTx).mockResolvedValueOnce(1)

    await returnService.approveReturnRequest(90, { userId: 10, role: UserRole.PARTNER }, { restock: true }, fakeReq)
    expect(incrementVenueSaleStockInTx).toHaveBeenCalledWith(fakeTx, 20, 100, 1)
    expect(incrementOnlineStockInTx).not.toHaveBeenCalled()
  })

  it('chặn Partner không sở hữu shop (ABAC + audit) và ném ConflictError khi duyệt đồng thời', async () => {
    vi.mocked(returnRepo.findReturnRequestById).mockResolvedValueOnce(makeReturnDetail() as never)
    await expect(
      returnService.approveReturnRequest(90, { userId: 99, role: UserRole.PARTNER }, { restock: false }, fakeReq),
    ).rejects.toThrow(ForbiddenError)
    expect(recordSecurityAuditLog).toHaveBeenCalledWith(
      expect.objectContaining({ actionType: SecurityActionType.ABAC_DENIED, targetEntity: 'ReturnRequest', targetId: 90 }),
    )

    vi.mocked(returnRepo.findReturnRequestById)
      .mockResolvedValueOnce(makeReturnDetail() as never)
      .mockResolvedValueOnce(makeReturnDetail() as never)
    vi.mocked(returnRepo.findRefundedReturnsByOrderId).mockResolvedValueOnce([])
    vi.mocked(returnRepo.claimReturnStatusTransitionInTx).mockResolvedValueOnce(0)
    await expect(
      returnService.approveReturnRequest(90, { userId: 10, role: UserRole.PARTNER }, { restock: false }, fakeReq),
    ).rejects.toThrow(ConflictError)
    expect(returnRepo.creditReturnRefundToWalletInTx).not.toHaveBeenCalled()
  })

  it('rejectReturnRequest cập nhật REJECTED + lý do và báo khách; cancelReturnRequestByCustomer chặn khi đã xử lý', async () => {
    vi.mocked(returnRepo.findReturnRequestById)
      .mockResolvedValueOnce(makeReturnDetail() as never)
      .mockResolvedValueOnce(makeReturnDetail() as never)
      .mockResolvedValueOnce(makeReturnDetail({ status: ReturnStatus.REJECTED, rejectReason: 'Quá bẩn đã qua sử dụng' }) as never)
    vi.mocked(returnRepo.claimReturnStatusTransitionInTx).mockResolvedValueOnce(1)

    const rej = await returnService.rejectReturnRequest(
      90,
      { userId: 10, role: UserRole.PARTNER },
      { rejectReason: 'Quá bẩn đã qua sử dụng' },
      fakeReq,
    )
    expect(rej.status).toBe(ReturnStatus.REJECTED)
    expect(notifyUser).toHaveBeenCalledWith(50, expect.objectContaining({ type: 'RETURN_REQUEST_UPDATED' }))

    vi.mocked(returnRepo.findReturnRequestById)
      .mockResolvedValueOnce(makeReturnDetail({ status: ReturnStatus.REFUNDED }) as never)
      .mockResolvedValueOnce(makeReturnDetail({ status: ReturnStatus.REFUNDED }) as never)
    await expect(
      returnService.cancelReturnRequestByCustomer(90, { userId: 50, role: UserRole.USER }, fakeReq),
    ).rejects.toThrow(BadRequestError)
  })

  it('listReturnRequests phân quyền scope all/shop/my và getReturnRequestById ném NotFoundError khi thiếu', async () => {
    await expect(
      returnService.listReturnRequests({ page: 1, limit: 10, scope: 'all' }, { userId: 50, role: UserRole.USER }),
    ).rejects.toThrow(ForbiddenError)
    vi.mocked(returnRepo.findReturnRequestById).mockResolvedValueOnce(null)
    await expect(
      returnService.getReturnRequestById(404, { userId: 50, role: UserRole.USER }, fakeReq),
    ).rejects.toThrow(NotFoundError)
  })
})
