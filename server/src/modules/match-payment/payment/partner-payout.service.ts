import type { Request } from 'express'
import {
  PaymentProvider,
  PaymentStatus,
  Prisma,
  SecurityActionType,
  SeverityLevel,
  TransactionType,
} from '@/generated/prisma/client'
import { extractClientIp } from '@/common/helpers'

export interface PartnerPayoutCalculation {
  payoutAmount: bigint
  platformVoucherSubsidy: bigint
  shopVoucherDiscount: bigint
}

export interface PartnerPayoutResult extends PartnerPayoutCalculation {
  credited: boolean
  providerTransId: string
}

interface AuditMetadata {
  ipAddress: string
  userAgent: string
}

function serializeJson(value: unknown): string {
  return JSON.stringify(value, (_key, val) =>
    typeof val === 'bigint' ? val.toString() : val,
  )
}

function resolveAuditMetadata(req?: Request): AuditMetadata {
  if (!req) {
    return {
      ipAddress: '127.0.0.1',
      userAgent: 'system-partner-payout',
    }
  }
  return {
    ipAddress: extractClientIp(req.headers['x-forwarded-for'], req.ip).slice(0, 45),
    userAgent: String(req.headers['user-agent'] || 'system-partner-payout').slice(0, 500),
  }
}

export function calculateBookingPartnerPayout(params: {
  courtPrice: bigint
  voucherDiscount: bigint
  platformCommission: bigint
}): PartnerPayoutCalculation {
  const platformVoucherSubsidy = params.voucherDiscount > 0n ? params.voucherDiscount : 0n
  const rawPayout = params.courtPrice - params.platformCommission
  return {
    payoutAmount: rawPayout > 0n ? rawPayout : 0n,
    platformVoucherSubsidy,
    shopVoucherDiscount: 0n,
  }
}

export function calculateOrderPartnerPayout(params: {
  shopId: number
  itemsSubTotal: bigint
  shippingFee: bigint
  voucherDiscount: bigint
  voucherShopId: number | null
  platformCommission: bigint
}): PartnerPayoutCalculation {
  const discount = params.voucherDiscount > 0n ? params.voucherDiscount : 0n
  const isShopVoucher =
    discount > 0n &&
    params.voucherShopId !== null &&
    params.voucherShopId === params.shopId

  const shopVoucherDiscount = isShopVoucher ? discount : 0n
  const platformVoucherSubsidy = isShopVoucher ? 0n : discount
  const rawPayout =
    params.itemsSubTotal - shopVoucherDiscount + params.shippingFee - params.platformCommission

  return {
    payoutAmount: rawPayout > 0n ? rawPayout : 0n,
    platformVoucherSubsidy,
    shopVoucherDiscount,
  }
}

export async function creditBookingPartnerPayoutInTx(
  tx: Prisma.TransactionClient,
  params: {
    bookingId: number
    bookingCode: string
    partnerUserId: number
    courtPrice: bigint
    voucherDiscount: bigint
    platformCommission: bigint
    req?: Request
  },
): Promise<PartnerPayoutResult> {
  const providerTransId = `PAYOUT-BK-${params.bookingId}`
  const calc = calculateBookingPartnerPayout({
    courtPrice: params.courtPrice,
    voucherDiscount: params.voucherDiscount,
    platformCommission: params.platformCommission,
  })

  if (calc.payoutAmount <= 0n) {
    return {
      credited: false,
      providerTransId,
      ...calc,
    }
  }

  await tx.user.update({
    where: { id: params.partnerUserId },
    data: { walletBalance: { increment: calc.payoutAmount } },
  })

  await tx.paymentTransaction.create({
    data: {
      userId: params.partnerUserId,
      bookingId: params.bookingId,
      orderId: null,
      splitShareId: null,
      transactionType: TransactionType.WALLET_TOPUP,
      provider: PaymentProvider.INTERNAL_WALLET,
      providerTransId,
      amount: calc.payoutAmount,
      checksumSignature: 'system-partner-payout',
      rawWebhookPayload: serializeJson({
        event: 'PARTNER_PAYOUT',
        source: 'BOOKING',
        bookingId: params.bookingId,
        bookingCode: params.bookingCode,
        courtPrice: params.courtPrice,
        voucherDiscount: params.voucherDiscount,
        platformVoucherSubsidy: calc.platformVoucherSubsidy,
        shopVoucherDiscount: calc.shopVoucherDiscount,
        platformCommission: params.platformCommission,
        payoutAmount: calc.payoutAmount,
      }),
      status: PaymentStatus.PAID,
    },
  })

  const auditMeta = resolveAuditMetadata(params.req)
  await tx.securityAuditLog.create({
    data: {
      userId: params.partnerUserId,
      actionType: SecurityActionType.WALLET_TOPUP,
      ipAddress: auditMeta.ipAddress,
      userAgent: auditMeta.userAgent,
      targetEntity: 'Booking',
      targetId: params.bookingId,
      details: `[PARTNER_PAYOUT] Credited ${calc.payoutAmount.toString()}đ to Partner #${params.partnerUserId} for Booking ${params.bookingCode}`,
      severity: SeverityLevel.INFO,
    },
  })

  return {
    credited: true,
    providerTransId,
    ...calc,
  }
}

export async function creditOrderPartnerPayoutInTx(
  tx: Prisma.TransactionClient,
  params: {
    orderId: number
    orderCode: string
    shopId: number
    partnerUserId: number
    itemsSubTotal: bigint
    shippingFee: bigint
    voucherDiscount: bigint
    voucherShopId: number | null
    platformCommission: bigint
    req?: Request
  },
): Promise<PartnerPayoutResult> {
  const providerTransId = `PAYOUT-ORD-${params.orderId}`
  const calc = calculateOrderPartnerPayout({
    shopId: params.shopId,
    itemsSubTotal: params.itemsSubTotal,
    shippingFee: params.shippingFee,
    voucherDiscount: params.voucherDiscount,
    voucherShopId: params.voucherShopId,
    platformCommission: params.platformCommission,
  })

  if (calc.payoutAmount <= 0n) {
    return {
      credited: false,
      providerTransId,
      ...calc,
    }
  }

  await tx.user.update({
    where: { id: params.partnerUserId },
    data: { walletBalance: { increment: calc.payoutAmount } },
  })

  await tx.paymentTransaction.create({
    data: {
      userId: params.partnerUserId,
      bookingId: null,
      orderId: params.orderId,
      splitShareId: null,
      transactionType: TransactionType.WALLET_TOPUP,
      provider: PaymentProvider.INTERNAL_WALLET,
      providerTransId,
      amount: calc.payoutAmount,
      checksumSignature: 'system-partner-payout',
      rawWebhookPayload: serializeJson({
        event: 'PARTNER_PAYOUT',
        source: 'ORDER',
        orderId: params.orderId,
        orderCode: params.orderCode,
        shopId: params.shopId,
        itemsSubTotal: params.itemsSubTotal,
        shippingFee: params.shippingFee,
        voucherDiscount: params.voucherDiscount,
        voucherShopId: params.voucherShopId,
        platformVoucherSubsidy: calc.platformVoucherSubsidy,
        shopVoucherDiscount: calc.shopVoucherDiscount,
        platformCommission: params.platformCommission,
        payoutAmount: calc.payoutAmount,
      }),
      status: PaymentStatus.PAID,
    },
  })

  const auditMeta = resolveAuditMetadata(params.req)
  await tx.securityAuditLog.create({
    data: {
      userId: params.partnerUserId,
      actionType: SecurityActionType.WALLET_TOPUP,
      ipAddress: auditMeta.ipAddress,
      userAgent: auditMeta.userAgent,
      targetEntity: 'Order',
      targetId: params.orderId,
      details: `[PARTNER_PAYOUT] Credited ${calc.payoutAmount.toString()}đ to Partner #${params.partnerUserId} for Order ${params.orderCode}`,
      severity: SeverityLevel.INFO,
    },
  })

  return {
    credited: true,
    providerTransId,
    ...calc,
  }
}
