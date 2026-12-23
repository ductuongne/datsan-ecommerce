import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Request } from 'express'
import {
  PaymentProvider,
  PaymentStatus,
  Prisma,
  SecurityActionType,
  SeverityLevel,
  TransactionType,
} from '@/generated/prisma/client'
import {
  calculateBookingPartnerPayout,
  calculateOrderPartnerPayout,
  creditBookingPartnerPayoutInTx,
  creditOrderPartnerPayoutInTx,
} from './partner-payout.service'

const mockUserUpdate = vi.fn().mockResolvedValue({})
const mockPaymentTxCreate = vi.fn().mockResolvedValue({})
const mockAuditLogCreate = vi.fn().mockResolvedValue({})

const fakeTx = {
  user: { update: mockUserUpdate },
  paymentTransaction: { create: mockPaymentTxCreate },
  securityAuditLog: { create: mockAuditLogCreate },
} as unknown as Prisma.TransactionClient

const fakeReq = {
  headers: { 'user-agent': 'vitest-agent' },
  ip: '10.0.0.5',
} as unknown as Request

beforeEach(() => {
  vi.clearAllMocks()
})

describe('partner-payout.service - calculation', () => {
  it('calculateBookingPartnerPayout tính đúng khi không có voucher', () => {
    const result = calculateBookingPartnerPayout({
      courtPrice: 200_000n,
      voucherDiscount: 0n,
      platformCommission: 20_000n,
    })
    expect(result).toEqual({
      payoutAmount: 180_000n,
      platformVoucherSubsidy: 0n,
      shopVoucherDiscount: 0n,
    })
  })

  it('calculateBookingPartnerPayout sàn bù voucher booking và chặn âm về 0n', () => {
    expect(
      calculateBookingPartnerPayout({
        courtPrice: 200_000n,
        voucherDiscount: 50_000n,
        platformCommission: 20_000n,
      }),
    ).toEqual({
      payoutAmount: 180_000n,
      platformVoucherSubsidy: 50_000n,
      shopVoucherDiscount: 0n,
    })

    expect(
      calculateBookingPartnerPayout({
        courtPrice: 100_000n,
        voucherDiscount: 0n,
        platformCommission: 120_000n,
      }),
    ).toEqual({
      payoutAmount: 0n,
      platformVoucherSubsidy: 0n,
      shopVoucherDiscount: 0n,
    })
  })

  it('calculateOrderPartnerPayout xử lý đúng voucher sàn, voucher shop, phí ship và chặn âm', () => {
    // Không voucher + phí ship
    expect(
      calculateOrderPartnerPayout({
        shopId: 5,
        itemsSubTotal: 200_000n,
        shippingFee: 30_000n,
        voucherDiscount: 0n,
        voucherShopId: null,
        platformCommission: 20_000n,
      }),
    ).toEqual({
      payoutAmount: 210_000n,
      platformVoucherSubsidy: 0n,
      shopVoucherDiscount: 0n,
    })

    // Voucher sàn (voucherShopId = null) => sàn bù, shop vẫn nhận đủ items + ship - commission
    expect(
      calculateOrderPartnerPayout({
        shopId: 5,
        itemsSubTotal: 200_000n,
        shippingFee: 30_000n,
        voucherDiscount: 40_000n,
        voucherShopId: null,
        platformCommission: 16_000n,
      }),
    ).toEqual({
      payoutAmount: 214_000n,
      platformVoucherSubsidy: 40_000n,
      shopVoucherDiscount: 0n,
    })

    // Voucher shop (voucherShopId === shopId) => trừ vào phần của shop, shop vẫn nhận shippingFee
    expect(
      calculateOrderPartnerPayout({
        shopId: 5,
        itemsSubTotal: 200_000n,
        shippingFee: 30_000n,
        voucherDiscount: 40_000n,
        voucherShopId: 5,
        platformCommission: 16_000n,
      }),
    ).toEqual({
      payoutAmount: 174_000n,
      platformVoucherSubsidy: 0n,
      shopVoucherDiscount: 40_000n,
    })

    // Đơn PICKUP_AT_VENUE (shippingFee = 0n) với voucher shop
    expect(
      calculateOrderPartnerPayout({
        shopId: 5,
        itemsSubTotal: 100_000n,
        shippingFee: 0n,
        voucherDiscount: 20_000n,
        voucherShopId: 5,
        platformCommission: 8_000n,
      }),
    ).toEqual({
      payoutAmount: 72_000n,
      platformVoucherSubsidy: 0n,
      shopVoucherDiscount: 20_000n,
    })

    // Chặn âm về 0n
    expect(
      calculateOrderPartnerPayout({
        shopId: 5,
        itemsSubTotal: 50_000n,
        shippingFee: 0n,
        voucherDiscount: 60_000n,
        voucherShopId: 5,
        platformCommission: 5_000n,
      }),
    ).toEqual({
      payoutAmount: 0n,
      platformVoucherSubsidy: 0n,
      shopVoucherDiscount: 60_000n,
    })
  })
})

describe('partner-payout.service - transactions', () => {
  it('creditBookingPartnerPayoutInTx cộng ví, ghi PaymentTransaction và SecurityAuditLog đúng chuẩn', async () => {
    const result = await creditBookingPartnerPayoutInTx(fakeTx, {
      bookingId: 42,
      bookingCode: 'BK-20261223-AABBCCDD',
      partnerUserId: 10,
      courtPrice: 200_000n,
      voucherDiscount: 30_000n,
      platformCommission: 20_000n,
      req: fakeReq,
    })

    expect(result).toEqual({
      credited: true,
      providerTransId: 'PAYOUT-BK-42',
      payoutAmount: 180_000n,
      platformVoucherSubsidy: 30_000n,
      shopVoucherDiscount: 0n,
    })
    expect(mockUserUpdate).toHaveBeenCalledWith({
      where: { id: 10 },
      data: { walletBalance: { increment: 180_000n } },
    })
    expect(mockPaymentTxCreate).toHaveBeenCalledWith({
      data: expect.objectContaining({
        userId: 10,
        bookingId: 42,
        orderId: null,
        splitShareId: null,
        transactionType: TransactionType.WALLET_TOPUP,
        provider: PaymentProvider.INTERNAL_WALLET,
        providerTransId: 'PAYOUT-BK-42',
        amount: 180_000n,
        checksumSignature: 'system-partner-payout',
        status: PaymentStatus.PAID,
      }),
    })
    const payload = JSON.parse(
      mockPaymentTxCreate.mock.calls[0][0].data.rawWebhookPayload,
    )
    expect(payload).toMatchObject({
      event: 'PARTNER_PAYOUT',
      source: 'BOOKING',
      bookingId: 42,
      bookingCode: 'BK-20261223-AABBCCDD',
      payoutAmount: '180000',
      platformVoucherSubsidy: '30000',
      shopVoucherDiscount: '0',
    })
    expect(mockAuditLogCreate).toHaveBeenCalledWith({
      data: expect.objectContaining({
        userId: 10,
        actionType: SecurityActionType.WALLET_TOPUP,
        ipAddress: '10.0.0.5',
        userAgent: 'vitest-agent',
        targetEntity: 'Booking',
        targetId: 42,
        severity: SeverityLevel.INFO,
      }),
    })
    expect(mockAuditLogCreate.mock.calls[0][0].data.details).toContain('[PARTNER_PAYOUT]')
  })

  it('creditOrderPartnerPayoutInTx cộng ví, ghi PaymentTransaction và SecurityAuditLog đúng chuẩn', async () => {
    const result = await creditOrderPartnerPayoutInTx(fakeTx, {
      orderId: 99,
      orderCode: 'ORD-20261223-11223344',
      shopId: 7,
      partnerUserId: 12,
      itemsSubTotal: 300_000n,
      shippingFee: 30_000n,
      voucherDiscount: 50_000n,
      voucherShopId: 7,
      platformCommission: 25_000n,
    })

    expect(result).toEqual({
      credited: true,
      providerTransId: 'PAYOUT-ORD-99',
      payoutAmount: 255_000n,
      platformVoucherSubsidy: 0n,
      shopVoucherDiscount: 50_000n,
    })
    expect(mockUserUpdate).toHaveBeenCalledWith({
      where: { id: 12 },
      data: { walletBalance: { increment: 255_000n } },
    })
    expect(mockPaymentTxCreate).toHaveBeenCalledWith({
      data: expect.objectContaining({
        userId: 12,
        bookingId: null,
        orderId: 99,
        splitShareId: null,
        transactionType: TransactionType.WALLET_TOPUP,
        provider: PaymentProvider.INTERNAL_WALLET,
        providerTransId: 'PAYOUT-ORD-99',
        amount: 255_000n,
        checksumSignature: 'system-partner-payout',
        status: PaymentStatus.PAID,
      }),
    })
    expect(mockAuditLogCreate).toHaveBeenCalledWith({
      data: expect.objectContaining({
        userId: 12,
        actionType: SecurityActionType.WALLET_TOPUP,
        ipAddress: '127.0.0.1',
        userAgent: 'system-partner-payout',
        targetEntity: 'Order',
        targetId: 99,
        severity: SeverityLevel.INFO,
      }),
    })
    expect(mockAuditLogCreate.mock.calls[0][0].data.details).toContain('[PARTNER_PAYOUT]')
  })

  it('không cộng ví và không tạo bản ghi khi payoutAmount bằng 0n', async () => {
    const bkRes = await creditBookingPartnerPayoutInTx(fakeTx, {
      bookingId: 1,
      bookingCode: 'BK-ZERO',
      partnerUserId: 10,
      courtPrice: 50_000n,
      voucherDiscount: 0n,
      platformCommission: 50_000n,
    })
    const ordRes = await creditOrderPartnerPayoutInTx(fakeTx, {
      orderId: 2,
      orderCode: 'ORD-ZERO',
      shopId: 5,
      partnerUserId: 10,
      itemsSubTotal: 50_000n,
      shippingFee: 0n,
      voucherDiscount: 50_000n,
      voucherShopId: 5,
      platformCommission: 0n,
    })

    expect(bkRes.credited).toBe(false)
    expect(bkRes.payoutAmount).toBe(0n)
    expect(ordRes.credited).toBe(false)
    expect(ordRes.payoutAmount).toBe(0n)
    expect(mockUserUpdate).not.toHaveBeenCalled()
    expect(mockPaymentTxCreate).not.toHaveBeenCalled()
    expect(mockAuditLogCreate).not.toHaveBeenCalled()
  })
})
