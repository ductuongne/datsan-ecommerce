import type { Request } from 'express'
import {
  DiscountType,
  Prisma,
  SecurityActionType,
  SeverityLevel,
  ShopStatus,
  UserRole,
  VoucherAppliesTo,
  VoucherCategory,
} from '@/generated/prisma/client'
import { prisma } from '@/database/prisma'
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from '@/common/errors'
import { recordSecurityAuditLog } from '@/middlewares/interceptors/audit-log.interceptor'
import * as voucherRepo from './voucher.repo'
import type { VoucherRedemptionTarget } from './voucher.repo'
import type {
  CreateVoucherBodyInput,
  ListEligibleVouchersQueryInput,
  ListVouchersQueryInput,
  UpdateVoucherBodyInput,
  ValidateVoucherBodyInput,
} from './voucher.schema'

type DbClient = Prisma.TransactionClient | typeof prisma
type VoucherDetail = NonNullable<Awaited<ReturnType<typeof voucherRepo.findVoucherById>>>

export type VoucherTargetType = 'BOOKING' | 'ORDER' | 'SPLIT_SHARE'

export interface EvaluateVoucherParams {
  userId: number
  code: string
  targetType: VoucherTargetType
  orderAmount: bigint
  shopId?: number
  slotStartTime?: string | Date
  slotEndTime?: string | Date
  now?: Date
}

export interface ApplyVoucherInTxParams extends EvaluateVoucherParams {
  target: VoucherRedemptionTarget
}

export interface VoucherDiscountResult {
  voucherId: number
  code: string
  discountType: DiscountType
  discountValue: bigint
  discountAmount: bigint
  finalAmount: bigint
  voucher: VoucherDetail
}

export interface VoucherActor {
  userId: number
  role: UserRole
}

function parseTimeStringToUtcDate(timeStr: string): Date {
  const parts = timeStr.trim().split(':').map(Number)
  const hours = parts[0] ?? 0
  const minutes = parts[1] ?? 0
  const seconds = parts[2] ?? 0
  return new Date(Date.UTC(1970, 0, 1, hours, minutes, seconds))
}

function dateToUtcMinutes(date: Date): number {
  return date.getUTCHours() * 60 + date.getUTCMinutes()
}

function parseTimeInputToMinutes(value: string | Date): number {
  if (value instanceof Date) {
    return dateToUtcMinutes(value)
  }
  const [hoursStr, minutesStr] = value.trim().split(':')
  return Number(hoursStr) * 60 + Number(minutesStr)
}

function formatMinutesToHHmm(totalMinutes: number): string {
  const hours = String(Math.floor(totalMinutes / 60)).padStart(2, '0')
  const minutes = String(totalMinutes % 60).padStart(2, '0')
  return `${hours}:${minutes}`
}

/**
 * Tính số tiền giảm giá bằng BigInt (không sai số dấu phẩy động).
 */
export function calculateVoucherDiscount(params: {
  discountType: DiscountType
  discountValue: bigint
  maxDiscountAmt: bigint | null
  orderAmount: bigint
}): bigint {
  if (params.orderAmount <= 0n) {
    return 0n
  }

  let discount: bigint
  if (params.discountType === DiscountType.PERCENTAGE) {
    discount = (params.orderAmount * params.discountValue) / 100n
    if (params.maxDiscountAmt !== null && discount > params.maxDiscountAmt) {
      discount = params.maxDiscountAmt
    }
  } else {
    discount = params.discountValue
  }

  return discount > params.orderAmount ? params.orderAmount : discount
}

function assertAppliesToMatch(
  appliesTo: VoucherAppliesTo,
  targetType: VoucherTargetType,
): void {
  const isBookingTarget = targetType === 'BOOKING' || targetType === 'SPLIT_SHARE'
  if (isBookingTarget && appliesTo === VoucherAppliesTo.ORDER) {
    throw new BadRequestError('Voucher này chỉ áp dụng cho đơn hàng mua sắm/thuê dụng cụ')
  }
  if (!isBookingTarget && appliesTo === VoucherAppliesTo.BOOKING) {
    throw new BadRequestError('Voucher này chỉ áp dụng cho đặt sân hoặc chia tiền kèo')
  }
}

function assertTimeWindowValid(
  voucher: VoucherDetail,
  params: EvaluateVoucherParams,
  now: Date,
): void {
  if (!voucher.applicableStartTime || !voucher.applicableEndTime) {
    return
  }

  const windowStart = dateToUtcMinutes(voucher.applicableStartTime)
  const windowEnd = dateToUtcMinutes(voucher.applicableEndTime)
  const rangeLabel = `${formatMinutesToHHmm(windowStart)}–${formatMinutesToHHmm(windowEnd)}`

  if (params.slotStartTime !== undefined) {
    const slotStart = parseTimeInputToMinutes(params.slotStartTime)
    if (params.slotEndTime !== undefined) {
      const slotEnd = parseTimeInputToMinutes(params.slotEndTime)
      if (slotEnd <= slotStart) {
        throw new BadRequestError('Giờ kết thúc phải sau giờ bắt đầu')
      }
      if (slotStart < windowStart || slotEnd > windowEnd) {
        throw new BadRequestError(
          `Voucher chỉ áp dụng cho khung giờ trong khoảng ${rangeLabel}`,
        )
      }
      return
    }

    if (slotStart < windowStart || slotStart >= windowEnd) {
      throw new BadRequestError(
        `Voucher chỉ áp dụng cho khung giờ trong khoảng ${rangeLabel}`,
      )
    }
    return
  }

  if (params.targetType === 'BOOKING' || params.targetType === 'SPLIT_SHARE') {
    throw new BadRequestError(
      `Voucher yêu cầu chọn khung giờ đặt sân nằm trong khoảng ${rangeLabel}`,
    )
  }

  // Với Order không gắn khung giờ sân, đối chiếu theo giờ hiện tại Việt Nam (UTC+7)
  const vnNow = new Date(now.getTime() + 7 * 60 * 60 * 1000)
  const currentVnMinutes = dateToUtcMinutes(vnNow)
  if (currentVnMinutes < windowStart || currentVnMinutes >= windowEnd) {
    throw new BadRequestError(
      `Voucher chỉ áp dụng trong khung giờ ${rangeLabel}`,
    )
  }
}

/**
 * Kiểm tra toàn bộ điều kiện hợp lệ và tính số tiền giảm.
 * Dùng cho API xem trước (POST /validate) hoặc gọi trước khi tạo Booking/Order/SplitShare.
 */
export async function evaluateVoucherForUser(
  params: EvaluateVoucherParams,
  db: DbClient = prisma,
  req?: Request,
): Promise<VoucherDiscountResult> {
  const now = params.now ?? new Date()
  const normalizedCode = params.code.trim().toUpperCase()
  const voucher = await voucherRepo.findVoucherByCode(normalizedCode, db)

  if (!voucher) {
    throw new NotFoundError(`Mã voucher "${normalizedCode}" không tồn tại`)
  }

  if (!voucher.isActive) {
    throw new BadRequestError('Mã voucher đã tạm ngưng hoạt động')
  }

  if (now < voucher.startDate) {
    throw new BadRequestError('Mã voucher chưa đến thời gian áp dụng')
  }

  if (now > voucher.endDate) {
    throw new BadRequestError('Mã voucher đã hết hạn sử dụng')
  }

  if (voucher.usedCount >= voucher.totalUsageLimit) {
    throw new BadRequestError('Mã voucher đã hết lượt sử dụng')
  }

  if (voucher.ownerUserId !== null && voucher.ownerUserId !== params.userId) {
    if (req) {
      await recordSecurityAuditLog({
        req,
        actionType: SecurityActionType.ABAC_DENIED,
        targetEntity: 'Voucher',
        targetId: voucher.id,
        details: `User #${params.userId} attempted to use personal Voucher #${voucher.id} owned by User #${voucher.ownerUserId}`,
        severity: SeverityLevel.WARNING,
        userId: params.userId,
      })
    }
    throw new ForbiddenError('Mã voucher này chỉ dành riêng cho tài khoản được cấp')
  }

  assertAppliesToMatch(voucher.appliesTo, params.targetType)

  if (
    voucher.voucherCategory === VoucherCategory.MATCH_INVITE &&
    params.targetType !== 'SPLIT_SHARE'
  ) {
    throw new BadRequestError(
      'Mã voucher này chỉ áp dụng cho phòng ghép đội chia tiền',
    )
  }

  if (voucher.shopId !== null) {
    if (params.targetType !== 'ORDER' || params.shopId !== voucher.shopId) {
      throw new BadRequestError('Mã voucher này chỉ áp dụng cho sản phẩm của cửa hàng phát hành')
    }
  }

  if (params.orderAmount < voucher.minOrderValue) {
    throw new BadRequestError(
      `Giá trị đơn tối thiểu để dùng mã này là ${voucher.minOrderValue.toString()}đ`,
    )
  }

  assertTimeWindowValid(voucher, params, now)

  const [hasPriorPaid, hasActiveNewUser, activeUserUsage] = await Promise.all([
    voucher.voucherCategory === VoucherCategory.NEW_USER
      ? voucherRepo.hasUserCompletedAnyPaidTransaction(params.userId, db)
      : Promise.resolve(false),
    voucher.voucherCategory === VoucherCategory.NEW_USER
      ? voucherRepo.hasUserActiveNewUserRedemption(params.userId, db)
      : Promise.resolve(false),
    voucherRepo.countActiveUserRedemptions(voucher.id, params.userId, db),
  ])

  if (
    voucher.voucherCategory === VoucherCategory.NEW_USER &&
    (hasPriorPaid || hasActiveNewUser)
  ) {
    throw new BadRequestError(
      'Mã voucher này chỉ dành cho giao dịch đầu tiên của thành viên mới',
    )
  }
  if (activeUserUsage >= voucher.userUsageLimit) {
    throw new BadRequestError('Bạn đã sử dụng hết lượt cho phép của mã voucher này')
  }

  const discountAmount = calculateVoucherDiscount({
    discountType: voucher.discountType,
    discountValue: voucher.discountValue,
    maxDiscountAmt: voucher.maxDiscountAmt,
    orderAmount: params.orderAmount,
  })

  return {
    voucherId: voucher.id,
    code: voucher.code,
    discountType: voucher.discountType,
    discountValue: voucher.discountValue,
    discountAmount,
    finalAmount: params.orderAmount - discountAmount,
    voucher,
  }
}

export const previewVoucherDiscount = evaluateVoucherForUser

/**
 * API công khai cho User đã đăng nhập xem trước số tiền giảm.
 */
export async function validateAndPreviewVoucher(
  userId: number,
  input: ValidateVoucherBodyInput,
  req?: Request,
) {
  const result = await evaluateVoucherForUser(
    {
      userId,
      code: input.code,
      targetType: input.targetType,
      orderAmount: input.orderAmount,
      shopId: input.shopId,
      slotStartTime: input.slotStartTime,
      slotEndTime: input.slotEndTime,
    },
    prisma,
    req,
  )

  return {
    voucherId: result.voucherId,
    code: result.code,
    discountType: result.discountType,
    discountValue: result.discountValue,
    discountAmount: result.discountAmount,
    finalAmount: result.finalAmount,
  }
}

/**
 * Cross-module hook (Booking / TeamMatch SplitShare / Order):
 * Validate, khóa lạc quan (optimistic lock theo `version`) để tăng `usedCount`
 * và ghi nhận `VoucherRedemption` trong cùng transaction `tx`.
 */
export async function applyVoucherInTx(
  tx: Prisma.TransactionClient,
  params: ApplyVoucherInTxParams,
  req?: Request,
) {
  const evaluation = await evaluateVoucherForUser(params, tx, req)

  if (evaluation.voucher.voucherCategory === VoucherCategory.NEW_USER) {
    await voucherRepo.lockUserForVoucherClaimInTx(params.userId, tx)
    const alreadyClaimed = await voucherRepo.hasUserActiveNewUserRedemption(
      params.userId,
      tx,
    )
    if (alreadyClaimed) {
      throw new BadRequestError(
        'Bạn đã có giao dịch đang sử dụng mã ưu đãi thành viên mới',
      )
    }
  }

  const updatedCount = await voucherRepo.incrementVoucherUsageOptimistic(
    evaluation.voucher.id,
    evaluation.voucher.version,
    evaluation.voucher.totalUsageLimit,
    tx,
  )

  if (updatedCount !== 1) {
    throw new ConflictError(
      'Mã voucher vừa hết lượt hoặc có giao dịch đồng thời, vui lòng thử lại',
    )
  }

  const redemption = await voucherRepo.createVoucherRedemption(
    {
      voucherId: evaluation.voucher.id,
      userId: params.userId,
      target: params.target,
    },
    tx,
  )

  return {
    voucherId: evaluation.voucherId,
    code: evaluation.code,
    discountAmount: evaluation.discountAmount,
    finalAmount: evaluation.finalAmount,
    redemption,
  }
}

/**
 * Cross-module hook (Hủy Booking/Order, Cron hết hạn giữ chỗ / chia tiền kèo):
 * Nhả lượt sử dụng voucher một cách idempotent trong cùng transaction `tx`.
 */
export async function releaseVoucherInTx(
  tx: Prisma.TransactionClient,
  target: VoucherRedemptionTarget,
) {
  const redemption = await voucherRepo.findActiveRedemptionByTarget(target, tx)
  if (!redemption) {
    return null
  }

  const claimed = await voucherRepo.markRedemptionReleased(redemption.id, tx)
  if (claimed !== 1) {
    return null
  }

  await voucherRepo.decrementVoucherUsage(redemption.voucherId, tx)

  return {
    redemptionId: redemption.id,
    voucherId: redemption.voucherId,
    released: true,
  }
}

export async function listVouchers(
  query: ListVouchersQueryInput,
  actor?: VoucherActor,
) {
  const skip = (query.page - 1) * query.limit
  const now = new Date()

  if (query.includeAll && actor?.role === UserRole.ADMIN) {
    const { totalItems, items } = await voucherRepo.findVouchers(
      {
        shopId: query.shopId,
        appliesTo: query.appliesTo,
        voucherCategory: query.voucherCategory,
        isActive: query.isActive,
        search: query.search,
      },
      skip,
      query.limit,
    )
    return { items, pagination: { page: query.page, limit: query.limit, totalItems } }
  }

  if (query.includeAll && actor?.role === UserRole.PARTNER) {
    const partnerShop = await voucherRepo.findShopByOwnerId(actor.userId)
    if (!partnerShop) {
      return { items: [], pagination: { page: query.page, limit: query.limit, totalItems: 0 } }
    }
    const { totalItems, items } = await voucherRepo.findVouchers(
      {
        shopId: partnerShop.id,
        appliesTo: query.appliesTo,
        voucherCategory: query.voucherCategory,
        isActive: query.isActive,
        search: query.search,
      },
      skip,
      query.limit,
    )
    return { items, pagination: { page: query.page, limit: query.limit, totalItems } }
  }

  // Public view: chỉ lấy voucher công khai đang hoạt động và trong hạn sử dụng
  const { totalItems, items } = await voucherRepo.findVouchers(
    {
      shopId: query.shopId,
      appliesTo: query.appliesTo,
      voucherCategory: query.voucherCategory,
      isActive: true,
      onlyPublic: true,
      activeAt: now,
      search: query.search,
    },
    skip,
    query.limit,
  )

  return { items, pagination: { page: query.page, limit: query.limit, totalItems } }
}

export async function listMyPersonalVouchers(userId: number) {
  return voucherRepo.findPersonalVouchers(userId, new Date())
}

export async function listEligibleVouchers(
  query: ListEligibleVouchersQueryInput,
  userId?: number,
  now: Date = new Date(),
) {
  const candidates = await voucherRepo.findEligibleVoucherCandidates({
    userId,
    targetType: query.targetType,
    shopId: query.shopId,
    now,
  })

  if (candidates.length === 0) return []

  const hasNewUserVoucher = candidates.some(
    (v) => v.voucherCategory === VoucherCategory.NEW_USER,
  )

  const [usageMap, hasPriorPaid, hasActiveNewUser] = await Promise.all([
    userId !== undefined
      ? voucherRepo.countActiveUserRedemptionsByVoucherIds(
          candidates.map((v) => v.id),
          userId,
        )
      : Promise.resolve(new Map<number, number>()),
    userId !== undefined && hasNewUserVoucher
      ? voucherRepo.hasUserCompletedAnyPaidTransaction(userId)
      : Promise.resolve(false),
    userId !== undefined && hasNewUserVoucher
      ? voucherRepo.hasUserActiveNewUserRedemption(userId)
      : Promise.resolve(false),
  ])

  const items = candidates.map((voucher) => {
    let ineligibleReason: string | null = null

    const usedByUser = usageMap.get(voucher.id) ?? 0
    if (userId !== undefined && usedByUser >= voucher.userUsageLimit) {
      ineligibleReason = 'Bạn đã dùng hết lượt của mã này'
    } else if (
      voucher.voucherCategory === VoucherCategory.NEW_USER &&
      (hasPriorPaid || hasActiveNewUser)
    ) {
      ineligibleReason = 'Chỉ dành cho giao dịch đầu tiên của thành viên mới'
    } else if (query.orderAmount > 0n && query.orderAmount < voucher.minOrderValue) {
      ineligibleReason = `Đơn tối thiểu ${voucher.minOrderValue.toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.')} đ`
    } else if (voucher.applicableStartTime && voucher.applicableEndTime) {
      try {
        assertTimeWindowValid(
          voucher,
          {
            userId: userId ?? 0,
            code: voucher.code,
            targetType: query.targetType,
            orderAmount: query.orderAmount,
            shopId: query.shopId,
            slotStartTime: query.slotStartTime,
            slotEndTime: query.slotEndTime,
            now,
          },
          now,
        )
      } catch (err) {
        ineligibleReason =
          err instanceof Error ? err.message : 'Không đúng khung giờ áp dụng'
      }
    }

    const eligible = ineligibleReason === null
    const estimatedDiscount =
      eligible && query.orderAmount > 0n
        ? calculateVoucherDiscount({
            discountType: voucher.discountType,
            discountValue: voucher.discountValue,
            maxDiscountAmt: voucher.maxDiscountAmt,
            orderAmount: query.orderAmount,
          })
        : 0n

    return {
      voucher,
      eligible,
      ineligibleReason,
      estimatedDiscount,
      isPersonal: voucher.ownerUserId !== null,
    }
  })

  items.sort((a, b) => {
    if (a.eligible !== b.eligible) return a.eligible ? -1 : 1
    if (b.estimatedDiscount !== a.estimatedDiscount) {
      return b.estimatedDiscount > a.estimatedDiscount ? 1 : -1
    }
    return a.voucher.endDate.getTime() - b.voucher.endDate.getTime()
  })

  return items.map((item) => ({
    voucher: item.voucher,
    eligible: item.eligible,
    ineligibleReason: item.ineligibleReason,
    estimatedDiscount: item.estimatedDiscount.toString(),
    isPersonal: item.isPersonal,
  }))
}

export async function getVoucherById(id: number, actor?: VoucherActor) {
  const voucher = await voucherRepo.findVoucherById(id)
  if (!voucher) {
    throw new NotFoundError('Voucher không tồn tại')
  }

  if (actor?.role === UserRole.ADMIN) {
    return voucher
  }

  if (actor?.role === UserRole.PARTNER && voucher.shop?.ownerId === actor.userId) {
    return voucher
  }

  if (voucher.ownerUserId !== null) {
    if (!actor || voucher.ownerUserId !== actor.userId) {
      throw new NotFoundError('Voucher không tồn tại')
    }
    return voucher
  }

  if (!voucher.isActive) {
    throw new NotFoundError('Voucher không tồn tại')
  }

  return voucher
}

export async function createVoucher(
  input: CreateVoucherBodyInput,
  actor: VoucherActor,
) {
  const [existingCode, partnerShop, targetShop] = await Promise.all([
    voucherRepo.findVoucherByCode(input.code),
    actor.role === UserRole.PARTNER
      ? voucherRepo.findShopByOwnerId(actor.userId)
      : Promise.resolve(null),
    actor.role !== UserRole.PARTNER && input.shopId != null
      ? voucherRepo.findShopById(input.shopId)
      : Promise.resolve(null),
  ])
  if (existingCode) {
    throw new ConflictError(`Mã voucher "${input.code}" đã tồn tại`)
  }

  let resolvedShopId: number | null = input.shopId ?? null
  let resolvedOwnerUserId: number | null = input.ownerUserId ?? null
  let resolvedCategory: VoucherCategory = input.voucherCategory
  let resolvedAppliesTo: VoucherAppliesTo = input.appliesTo

  if (actor.role === UserRole.PARTNER) {
    if (!partnerShop) {
      throw new ForbiddenError('Bạn chưa có cửa hàng để tạo voucher')
    }
    if (partnerShop.status === ShopStatus.SUSPENDED) {
      throw new ForbiddenError(
        'Cửa hàng của bạn đang bị tạm ngưng nên không thể tạo voucher',
      )
    }
    if (input.shopId !== undefined && input.shopId !== null && input.shopId !== partnerShop.id) {
      throw new ForbiddenError('Bạn chỉ được tạo voucher cho cửa hàng của chính mình')
    }
    resolvedShopId = partnerShop.id
    resolvedOwnerUserId = null
    resolvedCategory = VoucherCategory.SHOP_ONLY
    resolvedAppliesTo = VoucherAppliesTo.ORDER
  } else if (resolvedShopId !== null) {
    if (!targetShop) {
      throw new NotFoundError(`Cửa hàng #${resolvedShopId} không tồn tại`)
    }
  }

  const startTimeDate = input.applicableStartTime
    ? parseTimeStringToUtcDate(input.applicableStartTime)
    : null
  const endTimeDate = input.applicableEndTime
    ? parseTimeStringToUtcDate(input.applicableEndTime)
    : null

  if (startTimeDate && endTimeDate && endTimeDate <= startTimeDate) {
    throw new BadRequestError('Giờ kết thúc áp dụng phải sau giờ bắt đầu áp dụng')
  }

  if (
    resolvedCategory === VoucherCategory.SHOP_ONLY &&
    resolvedShopId === null
  ) {
    throw new BadRequestError(
      'Voucher riêng cửa hàng (SHOP_ONLY) bắt buộc phải gắn với một cửa hàng (shopId)',
    )
  }
  if (resolvedShopId !== null && resolvedAppliesTo !== VoucherAppliesTo.ORDER) {
    throw new BadRequestError(
      'Voucher gắn với cửa hàng chỉ được áp dụng cho đơn hàng (ORDER)',
    )
  }
  if (
    resolvedCategory === VoucherCategory.MATCH_INVITE &&
    resolvedAppliesTo === VoucherAppliesTo.ORDER
  ) {
    throw new BadRequestError(
      'Voucher MATCH_INVITE chỉ áp dụng cho đặt sân hoặc chia tiền kèo',
    )
  }
  if (
    resolvedCategory === VoucherCategory.OFF_PEAK &&
    (!startTimeDate || !endTimeDate)
  ) {
    throw new BadRequestError(
      'Voucher giờ thấp điểm (OFF_PEAK) bắt buộc nhập khung giờ bắt đầu và kết thúc',
    )
  }

  return voucherRepo.createVoucher({
    shopId: resolvedShopId,
    ownerUserId: resolvedOwnerUserId,
    code: input.code,
    voucherCategory: resolvedCategory,
    appliesTo: resolvedAppliesTo,
    discountType: input.discountType,
    discountValue: input.discountValue,
    minOrderValue: input.minOrderValue,
    maxDiscountAmt: input.maxDiscountAmt ?? null,
    applicableStartTime: startTimeDate,
    applicableEndTime: endTimeDate,
    totalUsageLimit: input.totalUsageLimit,
    userUsageLimit: input.userUsageLimit,
    startDate: input.startDate,
    endDate: input.endDate,
    isActive: input.isActive ?? true,
  })
}

async function assertCanManageVoucher(
  voucher: VoucherDetail,
  actor: VoucherActor,
  req: Request,
): Promise<void> {
  if (actor.role === UserRole.ADMIN) {
    return
  }

  if (actor.role === UserRole.PARTNER && voucher.shop?.ownerId === actor.userId) {
    if (voucher.shop.status === ShopStatus.SUSPENDED) {
      throw new ForbiddenError(
        'Cửa hàng của bạn đang bị tạm ngưng nên không thể chỉnh sửa hoặc xóa voucher',
      )
    }
    return
  }

  await recordSecurityAuditLog({
    req,
    actionType: SecurityActionType.ABAC_DENIED,
    targetEntity: 'Voucher',
    targetId: voucher.id,
    details: `User #${actor.userId} (${actor.role}) attempted unauthorized ${req.method} on Voucher #${voucher.id}`,
    severity: SeverityLevel.WARNING,
    userId: actor.userId,
  })

  throw new ForbiddenError('Bạn không có quyền quản lý voucher này')
}

export async function updateVoucher(
  id: number,
  input: UpdateVoucherBodyInput,
  actor: VoucherActor,
  req: Request,
) {
  const existing = await voucherRepo.findVoucherById(id)
  if (!existing) {
    throw new NotFoundError('Voucher không tồn tại')
  }

  await assertCanManageVoucher(existing, actor, req)

  const effectiveDiscountType = input.discountType ?? existing.discountType
  const effectiveDiscountValue = input.discountValue ?? existing.discountValue
  if (effectiveDiscountType === DiscountType.PERCENTAGE && effectiveDiscountValue > 100n) {
    throw new BadRequestError('Giảm giá theo phần trăm phải nằm trong khoảng 1–100')
  }

  const effectiveStartDate = input.startDate ?? existing.startDate
  const effectiveEndDate = input.endDate ?? existing.endDate
  if (effectiveEndDate <= effectiveStartDate) {
    throw new BadRequestError('Ngày kết thúc phải sau ngày bắt đầu')
  }

  if (input.totalUsageLimit !== undefined && input.totalUsageLimit < existing.usedCount) {
    throw new BadRequestError(
      `Tổng lượt dùng (${input.totalUsageLimit}) không thể nhỏ hơn số lượt đã sử dụng (${existing.usedCount})`,
    )
  }

  const effectiveStartTime =
    input.applicableStartTime !== undefined
      ? input.applicableStartTime
        ? parseTimeStringToUtcDate(input.applicableStartTime)
        : null
      : existing.applicableStartTime

  const effectiveEndTime =
    input.applicableEndTime !== undefined
      ? input.applicableEndTime
        ? parseTimeStringToUtcDate(input.applicableEndTime)
        : null
      : existing.applicableEndTime

  if ((effectiveStartTime === null) !== (effectiveEndTime === null)) {
    throw new BadRequestError('Phải cung cấp đồng thời cả giờ bắt đầu và giờ kết thúc áp dụng')
  }
  if (effectiveStartTime && effectiveEndTime && effectiveEndTime <= effectiveStartTime) {
    throw new BadRequestError('Giờ kết thúc áp dụng phải sau giờ bắt đầu áp dụng')
  }

  const isPartner = actor.role === UserRole.PARTNER
  const effectiveAppliesTo =
    !isPartner && input.appliesTo !== undefined ? input.appliesTo : existing.appliesTo
  if (existing.shopId !== null && effectiveAppliesTo !== VoucherAppliesTo.ORDER) {
    throw new BadRequestError(
      'Voucher gắn với cửa hàng chỉ được áp dụng cho đơn hàng (ORDER)',
    )
  }
  const effectiveCategory =
    !isPartner && input.voucherCategory !== undefined
      ? input.voucherCategory
      : existing.voucherCategory
  if (
    effectiveCategory === VoucherCategory.SHOP_ONLY &&
    existing.shopId === null
  ) {
    throw new BadRequestError(
      'Voucher riêng cửa hàng (SHOP_ONLY) bắt buộc phải gắn với một cửa hàng (shopId)',
    )
  }
  if (
    effectiveCategory === VoucherCategory.MATCH_INVITE &&
    effectiveAppliesTo === VoucherAppliesTo.ORDER
  ) {
    throw new BadRequestError(
      'Voucher MATCH_INVITE chỉ áp dụng cho đặt sân hoặc chia tiền kèo',
    )
  }
  if (
    effectiveCategory === VoucherCategory.OFF_PEAK &&
    (!effectiveStartTime || !effectiveEndTime)
  ) {
    throw new BadRequestError(
      'Voucher giờ thấp điểm (OFF_PEAK) bắt buộc nhập khung giờ bắt đầu và kết thúc',
    )
  }

  return voucherRepo.updateVoucher(id, {
    ...(!isPartner && input.voucherCategory !== undefined
      ? { voucherCategory: input.voucherCategory }
      : {}),
    ...(!isPartner && input.appliesTo !== undefined ? { appliesTo: input.appliesTo } : {}),
    ...(input.discountType !== undefined ? { discountType: input.discountType } : {}),
    ...(input.discountValue !== undefined ? { discountValue: input.discountValue } : {}),
    ...(input.minOrderValue !== undefined ? { minOrderValue: input.minOrderValue } : {}),
    ...(input.maxDiscountAmt !== undefined ? { maxDiscountAmt: input.maxDiscountAmt } : {}),
    ...(input.applicableStartTime !== undefined
      ? { applicableStartTime: effectiveStartTime }
      : {}),
    ...(input.applicableEndTime !== undefined ? { applicableEndTime: effectiveEndTime } : {}),
    ...(input.totalUsageLimit !== undefined ? { totalUsageLimit: input.totalUsageLimit } : {}),
    ...(input.userUsageLimit !== undefined ? { userUsageLimit: input.userUsageLimit } : {}),
    ...(input.startDate !== undefined ? { startDate: input.startDate } : {}),
    ...(input.endDate !== undefined ? { endDate: input.endDate } : {}),
    ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
    version: { increment: 1 },
  })
}

export async function deleteVoucher(id: number, actor: VoucherActor, req: Request) {
  const existing = await voucherRepo.findVoucherById(id)
  if (!existing) {
    throw new NotFoundError('Voucher không tồn tại')
  }

  await assertCanManageVoucher(existing, actor, req)

  if (existing.usedCount > 0 || existing._count.redemptions > 0) {
    throw new BadRequestError(
      'Voucher đã có lịch sử sử dụng nên không thể xóa. Hãy cập nhật isActive = false để ngưng áp dụng',
    )
  }

  await voucherRepo.deleteVoucher(id)
  return { message: 'Xóa voucher thành công' }
}
