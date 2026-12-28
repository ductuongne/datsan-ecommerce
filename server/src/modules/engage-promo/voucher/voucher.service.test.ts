import { describe, it, expect, vi } from 'vitest'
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
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from '@/common/errors'

vi.mock('@/config/env.config', () => ({
  envConfig: {
    NODE_ENV: 'test',
  },
}))

vi.mock('@/database/prisma', () => ({
  prisma: {},
}))

vi.mock('@/middlewares/interceptors/audit-log.interceptor', () => ({
  recordSecurityAuditLog: vi.fn().mockResolvedValue(undefined),
}))

vi.mock('./voucher.repo')

import { recordSecurityAuditLog } from '@/middlewares/interceptors/audit-log.interceptor'
import * as voucherRepo from './voucher.repo'
import * as voucherService from './voucher.service'

type VoucherDetail = NonNullable<Awaited<ReturnType<typeof voucherRepo.findVoucherById>>>

const fakeTx = {} as unknown as Prisma.TransactionClient
const fakeReq = {
  method: 'PUT',
  originalUrl: '/api/v1/engage-promo/vouchers/1',
  headers: {},
  ip: '127.0.0.1',
} as unknown as Request

function makeVoucher(overrides: Partial<VoucherDetail> = {}): VoucherDetail {
  return {
    id: 1,
    shopId: null,
    ownerUserId: null,
    code: 'OFFPEAK20',
    voucherCategory: VoucherCategory.GENERAL,
    appliesTo: VoucherAppliesTo.BOTH,
    discountType: DiscountType.PERCENTAGE,
    discountValue: 20n,
    minOrderValue: 100_000n,
    maxDiscountAmt: 50_000n,
    applicableStartTime: null,
    applicableEndTime: null,
    totalUsageLimit: 100,
    usedCount: 10,
    userUsageLimit: 2,
    startDate: new Date('2026-12-01T00:00:00.000Z'),
    endDate: new Date('2026-12-31T23:59:59.000Z'),
    version: 3,
    isActive: true,
    shop: null,
    _count: { redemptions: 0 },
    ...overrides,
  }
}

describe('voucher.service', () => {
  describe('calculateVoucherDiscount', () => {
    it('tính giảm theo phần trăm có áp trần maxDiscountAmt', () => {
      const discount = voucherService.calculateVoucherDiscount({
        discountType: DiscountType.PERCENTAGE,
        discountValue: 20n,
        maxDiscountAmt: 50_000n,
        orderAmount: 400_000n,
      })
      expect(discount).toBe(50_000n)
    })

    it('tính giảm theo phần trăm không áp trần khi maxDiscountAmt = null', () => {
      const discount = voucherService.calculateVoucherDiscount({
        discountType: DiscountType.PERCENTAGE,
        discountValue: 15n,
        maxDiscountAmt: null,
        orderAmount: 200_000n,
      })
      expect(discount).toBe(30_000n)
    })

    it('chặn tiền giảm FIXED_AMOUNT không vượt quá giá trị đơn hàng', () => {
      const discount = voucherService.calculateVoucherDiscount({
        discountType: DiscountType.FIXED_AMOUNT,
        discountValue: 100_000n,
        maxDiscountAmt: null,
        orderAmount: 65_000n,
      })
      expect(discount).toBe(65_000n)
    })

    it('trả về 0n nếu orderAmount <= 0n', () => {
      expect(
        voucherService.calculateVoucherDiscount({
          discountType: DiscountType.FIXED_AMOUNT,
          discountValue: 20_000n,
          maxDiscountAmt: null,
          orderAmount: 0n,
        }),
      ).toBe(0n)
    })
  })

  describe('evaluateVoucherForUser', () => {
    const fixedNow = new Date('2026-12-15T10:00:00.000Z')

    it('export previewVoucherDiscount trỏ đúng tới evaluateVoucherForUser cho cross-module', async () => {
      expect(voucherService.previewVoucherDiscount).toBe(voucherService.evaluateVoucherForUser)

      vi.mocked(voucherRepo.findVoucherByCode).mockResolvedValueOnce(makeVoucher())
      vi.mocked(voucherRepo.countActiveUserRedemptions).mockResolvedValueOnce(0)

      const preview = await voucherService.previewVoucherDiscount({
        userId: 5,
        code: 'OFFPEAK20',
        targetType: 'BOOKING',
        orderAmount: 200_000n,
        now: fixedNow,
      })

      expect(preview.discountAmount).toBe(40_000n)
      expect(preview.finalAmount).toBe(160_000n)
    })

    it('ném NotFoundError nếu mã voucher không tồn tại', async () => {
      vi.mocked(voucherRepo.findVoucherByCode).mockResolvedValue(null)

      await expect(
        voucherService.evaluateVoucherForUser({
          userId: 5,
          code: 'missing',
          targetType: 'BOOKING',
          orderAmount: 200_000n,
          now: fixedNow,
        }),
      ).rejects.toThrow(NotFoundError)
    })

    it('ném BadRequestError khi voucher bị tắt, chưa bắt đầu, hết hạn hoặc hết lượt', async () => {
      vi.mocked(voucherRepo.findVoucherByCode).mockResolvedValueOnce(
        makeVoucher({ isActive: false }),
      )
      await expect(
        voucherService.evaluateVoucherForUser({
          userId: 5,
          code: 'OFFPEAK20',
          targetType: 'BOOKING',
          orderAmount: 200_000n,
          now: fixedNow,
        }),
      ).rejects.toThrow(BadRequestError)

      vi.mocked(voucherRepo.findVoucherByCode).mockResolvedValueOnce(
        makeVoucher({ startDate: new Date('2026-12-20T00:00:00.000Z') }),
      )
      await expect(
        voucherService.evaluateVoucherForUser({
          userId: 5,
          code: 'OFFPEAK20',
          targetType: 'BOOKING',
          orderAmount: 200_000n,
          now: fixedNow,
        }),
      ).rejects.toThrow(BadRequestError)

      vi.mocked(voucherRepo.findVoucherByCode).mockResolvedValueOnce(
        makeVoucher({ endDate: new Date('2026-12-10T00:00:00.000Z') }),
      )
      await expect(
        voucherService.evaluateVoucherForUser({
          userId: 5,
          code: 'OFFPEAK20',
          targetType: 'BOOKING',
          orderAmount: 200_000n,
          now: fixedNow,
        }),
      ).rejects.toThrow(BadRequestError)

      vi.mocked(voucherRepo.findVoucherByCode).mockResolvedValueOnce(
        makeVoucher({ usedCount: 100, totalUsageLimit: 100 }),
      )
      await expect(
        voucherService.evaluateVoucherForUser({
          userId: 5,
          code: 'OFFPEAK20',
          targetType: 'BOOKING',
          orderAmount: 200_000n,
          now: fixedNow,
        }),
      ).rejects.toThrow(BadRequestError)
    })

    it('ném ForbiddenError nếu voucher cá nhân (ownerUserId) không thuộc về user hiện tại', async () => {
      vi.mocked(voucherRepo.findVoucherByCode).mockResolvedValue(
        makeVoucher({ ownerUserId: 99 }),
      )

      await expect(
        voucherService.evaluateVoucherForUser({
          userId: 5,
          code: 'OFFPEAK20',
          targetType: 'ORDER',
          orderAmount: 200_000n,
          now: fixedNow,
        }),
      ).rejects.toThrow(ForbiddenError)
    })

    it('kiểm tra appliesTo và shopId nghiêm ngặt', async () => {
      vi.mocked(voucherRepo.findVoucherByCode).mockResolvedValueOnce(
        makeVoucher({ appliesTo: VoucherAppliesTo.BOOKING }),
      )
      await expect(
        voucherService.evaluateVoucherForUser({
          userId: 5,
          code: 'OFFPEAK20',
          targetType: 'ORDER',
          orderAmount: 200_000n,
          now: fixedNow,
        }),
      ).rejects.toThrow(BadRequestError)

      vi.mocked(voucherRepo.findVoucherByCode).mockResolvedValueOnce(
        makeVoucher({ appliesTo: VoucherAppliesTo.ORDER }),
      )
      await expect(
        voucherService.evaluateVoucherForUser({
          userId: 5,
          code: 'OFFPEAK20',
          targetType: 'SPLIT_SHARE',
          orderAmount: 200_000n,
          now: fixedNow,
        }),
      ).rejects.toThrow(BadRequestError)

      vi.mocked(voucherRepo.findVoucherByCode).mockResolvedValueOnce(
        makeVoucher({ shopId: 7, appliesTo: VoucherAppliesTo.ORDER }),
      )
      await expect(
        voucherService.evaluateVoucherForUser({
          userId: 5,
          code: 'OFFPEAK20',
          targetType: 'ORDER',
          shopId: 8,
          orderAmount: 200_000n,
          now: fixedNow,
        }),
      ).rejects.toThrow(BadRequestError)
    })

    it('kiểm tra giá trị đơn tối thiểu và giới hạn lượt dùng của từng user', async () => {
      vi.mocked(voucherRepo.findVoucherByCode).mockResolvedValueOnce(
        makeVoucher({ minOrderValue: 300_000n }),
      )
      await expect(
        voucherService.evaluateVoucherForUser({
          userId: 5,
          code: 'OFFPEAK20',
          targetType: 'BOOKING',
          orderAmount: 250_000n,
          now: fixedNow,
        }),
      ).rejects.toThrow(BadRequestError)

      vi.mocked(voucherRepo.findVoucherByCode).mockResolvedValueOnce(
        makeVoucher({ userUsageLimit: 1 }),
      )
      vi.mocked(voucherRepo.countActiveUserRedemptions).mockResolvedValueOnce(1)

      await expect(
        voucherService.evaluateVoucherForUser({
          userId: 5,
          code: 'OFFPEAK20',
          targetType: 'BOOKING',
          orderAmount: 200_000n,
          now: fixedNow,
        }),
      ).rejects.toThrow(BadRequestError)
    })

    it('kiểm tra khung giờ thấp điểm (applicableStartTime..applicableEndTime) cho Booking', async () => {
      const offPeakVoucher = makeVoucher({
        voucherCategory: VoucherCategory.OFF_PEAK,
        applicableStartTime: new Date('1970-01-01T08:00:00.000Z'),
        applicableEndTime: new Date('1970-01-01T16:00:00.000Z'),
      })

      vi.mocked(voucherRepo.findVoucherByCode).mockResolvedValue(offPeakVoucher)
      vi.mocked(voucherRepo.countActiveUserRedemptions).mockResolvedValue(0)

      // Thiếu slotStartTime cho Booking -> lỗi
      await expect(
        voucherService.evaluateVoucherForUser({
          userId: 5,
          code: 'OFFPEAK20',
          targetType: 'BOOKING',
          orderAmount: 200_000n,
          now: fixedNow,
        }),
      ).rejects.toThrow(BadRequestError)

      // Giờ kết thúc <= giờ bắt đầu -> lỗi
      await expect(
        voucherService.evaluateVoucherForUser({
          userId: 5,
          code: 'OFFPEAK20',
          targetType: 'BOOKING',
          orderAmount: 200_000n,
          slotStartTime: '11:00',
          slotEndTime: '10:00',
          now: fixedNow,
        }),
      ).rejects.toThrow(BadRequestError)

      // Đặt giờ vàng 18:00 - 19:30 -> ngoài khung thấp điểm
      await expect(
        voucherService.evaluateVoucherForUser({
          userId: 5,
          code: 'OFFPEAK20',
          targetType: 'BOOKING',
          orderAmount: 200_000n,
          slotStartTime: '18:00',
          slotEndTime: '19:30',
          now: fixedNow,
        }),
      ).rejects.toThrow(BadRequestError)

      // Đặt trong khung 09:00 - 11:00 -> hợp lệ
      const valid = await voucherService.evaluateVoucherForUser({
        userId: 5,
        code: 'offpeak20',
        targetType: 'BOOKING',
        orderAmount: 200_000n,
        slotStartTime: '09:00',
        slotEndTime: '11:00',
        now: fixedNow,
      })

      expect(valid.discountAmount).toBe(40_000n)
      expect(valid.finalAmount).toBe(160_000n)

      // Kiểm tra khung giờ ORDER theo giờ Việt Nam (UTC+7): 02:00 UTC = 09:00 VN -> hợp lệ
      const orderValid = await voucherService.evaluateVoucherForUser({
        userId: 5,
        code: 'OFFPEAK20',
        targetType: 'ORDER',
        orderAmount: 200_000n,
        now: new Date('2026-12-15T02:00:00.000Z'),
      })
      expect(orderValid.discountAmount).toBe(40_000n)

      // 11:00 UTC = 18:00 VN -> ngoài khung 08:00 - 16:00
      await expect(
        voucherService.evaluateVoucherForUser({
          userId: 5,
          code: 'OFFPEAK20',
          targetType: 'ORDER',
          orderAmount: 200_000n,
          now: new Date('2026-12-15T11:00:00.000Z'),
        }),
      ).rejects.toThrow(BadRequestError)
    })

    it('ghi SecurityAuditLog ABAC_DENIED khi truyền req và dùng voucher cá nhân của người khác', async () => {
      vi.mocked(voucherRepo.findVoucherByCode).mockResolvedValue(
        makeVoucher({ id: 77, ownerUserId: 999 }),
      )

      await expect(
        voucherService.evaluateVoucherForUser(
          {
            userId: 5,
            code: 'PERSONAL',
            targetType: 'ORDER',
            orderAmount: 200_000n,
            now: fixedNow,
          },
          undefined,
          fakeReq,
        ),
      ).rejects.toThrow(ForbiddenError)

      expect(recordSecurityAuditLog).toHaveBeenCalledWith(
        expect.objectContaining({
          actionType: SecurityActionType.ABAC_DENIED,
          targetEntity: 'Voucher',
          targetId: 77,
          userId: 5,
        }),
      )
    })
  })

  describe('validateAndPreviewVoucher, listVouchers, listMyPersonalVouchers & getVoucherById', () => {
    it('validateAndPreviewVoucher trả về bản tóm tắt mức giảm không lộ entity nội bộ', async () => {
      vi.mocked(voucherRepo.findVoucherByCode).mockResolvedValue(makeVoucher({ id: 9, code: 'SALE20' }))
      vi.mocked(voucherRepo.countActiveUserRedemptions).mockResolvedValue(0)

      const result = await voucherService.validateAndPreviewVoucher(
        5,
        {
          code: 'SALE20',
          targetType: 'ORDER',
          orderAmount: 200_000n,
        },
        fakeReq,
      )

      expect(result).toEqual({
        voucherId: 9,
        code: 'SALE20',
        discountType: DiscountType.PERCENTAGE,
        discountValue: 20n,
        discountAmount: 40_000n,
        finalAmount: 160_000n,
      })
    })

    it('listVouchers phân tách phạm vi ADMIN, PARTNER và người dùng công khai', async () => {
      vi.mocked(voucherRepo.findVouchers).mockResolvedValue({ totalItems: 0, items: [] })
      vi.mocked(voucherRepo.findShopByOwnerId).mockResolvedValueOnce(null)

      const noShopPartner = await voucherService.listVouchers(
        { page: 1, limit: 10, includeAll: true },
        { userId: 20, role: UserRole.PARTNER },
      )
      expect(noShopPartner).toEqual({
        items: [],
        pagination: { page: 1, limit: 10, totalItems: 0 },
      })

      await voucherService.listVouchers(
        { page: 1, limit: 10, includeAll: true, isActive: false },
        { userId: 1, role: UserRole.ADMIN },
      )
      expect(voucherRepo.findVouchers).toHaveBeenLastCalledWith(
        expect.objectContaining({ isActive: false }),
        0,
        10,
      )

      await voucherService.listVouchers({ page: 1, limit: 10 })
      expect(voucherRepo.findVouchers).toHaveBeenLastCalledWith(
        expect.objectContaining({ isActive: true, onlyPublic: true }),
        0,
        10,
      )
    })

    it('listMyPersonalVouchers trả về danh sách voucher cá nhân còn hiệu lực', async () => {
      const personal = [makeVoucher({ id: 12, ownerUserId: 5 })]
      vi.mocked(voucherRepo.findPersonalVouchers).mockResolvedValue(personal)

      const result = await voucherService.listMyPersonalVouchers(5)

      expect(voucherRepo.findPersonalVouchers).toHaveBeenCalledWith(5, expect.any(Date))
      expect(result).toEqual(personal)
    })

    it('getVoucherById kiểm tra quyền xem theo ADMIN, chủ shop, ownerUserId và isActive', async () => {
      vi.mocked(voucherRepo.findVoucherById).mockResolvedValueOnce(null)
      await expect(voucherService.getVoucherById(404)).rejects.toThrow(NotFoundError)

      const inactive = makeVoucher({ id: 3, isActive: false })
      vi.mocked(voucherRepo.findVoucherById).mockResolvedValueOnce(inactive)
      await expect(voucherService.getVoucherById(3)).rejects.toThrow(NotFoundError)

      vi.mocked(voucherRepo.findVoucherById).mockResolvedValueOnce(inactive)
      await expect(
        voucherService.getVoucherById(3, { userId: 1, role: UserRole.ADMIN }),
      ).resolves.toEqual(inactive)

      const personal = makeVoucher({ id: 4, ownerUserId: 5 })
      vi.mocked(voucherRepo.findVoucherById).mockResolvedValueOnce(personal)
      await expect(
        voucherService.getVoucherById(4, { userId: 9, role: UserRole.USER }),
      ).rejects.toThrow(NotFoundError)
      vi.mocked(voucherRepo.findVoucherById).mockResolvedValueOnce(personal)
      await expect(
        voucherService.getVoucherById(4, { userId: 5, role: UserRole.USER }),
      ).resolves.toEqual(personal)
    })
  })

  describe('applyVoucherInTx', () => {
    const fixedNow = new Date('2026-12-15T10:00:00.000Z')

    it('tăng usedCount bằng optimistic lock và tạo VoucherRedemption cho bookingId', async () => {
      const voucher = makeVoucher({ id: 7, version: 4, totalUsageLimit: 50, usedCount: 5 })
      vi.mocked(voucherRepo.findVoucherByCode).mockResolvedValue(voucher)
      vi.mocked(voucherRepo.countActiveUserRedemptions).mockResolvedValue(0)
      vi.mocked(voucherRepo.incrementVoucherUsageOptimistic).mockResolvedValue(1)
      vi.mocked(voucherRepo.createVoucherRedemption).mockResolvedValue({
        id: 88,
        voucherId: 7,
        userId: 12,
        bookingId: 300,
        orderId: null,
        splitShareId: null,
        createdAt: fixedNow,
        releasedAt: null,
      })

      const result = await voucherService.applyVoucherInTx(fakeTx, {
        userId: 12,
        code: 'OFFPEAK20',
        targetType: 'BOOKING',
        target: { bookingId: 300 },
        orderAmount: 300_000n,
        now: fixedNow,
      })

      expect(voucherRepo.incrementVoucherUsageOptimistic).toHaveBeenCalledWith(7, 4, 50, fakeTx)
      expect(voucherRepo.createVoucherRedemption).toHaveBeenCalledWith(
        { voucherId: 7, userId: 12, target: { bookingId: 300 } },
        fakeTx,
      )
      expect(result.discountAmount).toBe(50_000n)
      expect(result.finalAmount).toBe(250_000n)
    })

    it('ném ConflictError và không tạo VoucherRedemption khi optimistic lock xung đột', async () => {
      vi.mocked(voucherRepo.findVoucherByCode).mockResolvedValue(makeVoucher())
      vi.mocked(voucherRepo.countActiveUserRedemptions).mockResolvedValue(0)
      vi.mocked(voucherRepo.incrementVoucherUsageOptimistic).mockResolvedValue(0)

      await expect(
        voucherService.applyVoucherInTx(fakeTx, {
          userId: 12,
          code: 'OFFPEAK20',
          targetType: 'ORDER',
          target: { orderId: 400 },
          orderAmount: 200_000n,
          now: fixedNow,
        }),
      ).rejects.toThrow(ConflictError)

      expect(voucherRepo.createVoucherRedemption).not.toHaveBeenCalled()
    })
  })

  describe('releaseVoucherInTx', () => {
    it('trả về null nếu không có redemption nào đang hoạt động cho target', async () => {
      vi.mocked(voucherRepo.findActiveRedemptionByTarget).mockResolvedValue(null)

      const result = await voucherService.releaseVoucherInTx(fakeTx, { bookingId: 10 })

      expect(result).toBeNull()
      expect(voucherRepo.decrementVoucherUsage).not.toHaveBeenCalled()
    })

    it('đảm bảo idempotent khi tiến trình khác đã nhả trước (markRedemptionReleased = 0)', async () => {
      vi.mocked(voucherRepo.findActiveRedemptionByTarget).mockResolvedValue({
        id: 50,
        voucherId: 7,
        userId: 12,
      })
      vi.mocked(voucherRepo.markRedemptionReleased).mockResolvedValue(0)

      const result = await voucherService.releaseVoucherInTx(fakeTx, { splitShareId: 99 })

      expect(result).toBeNull()
      expect(voucherRepo.decrementVoucherUsage).not.toHaveBeenCalled()
    })

    it('đánh dấu releasedAt và giảm usedCount khi nhả thành công', async () => {
      vi.mocked(voucherRepo.findActiveRedemptionByTarget).mockResolvedValue({
        id: 50,
        voucherId: 7,
        userId: 12,
      })
      vi.mocked(voucherRepo.markRedemptionReleased).mockResolvedValue(1)
      vi.mocked(voucherRepo.decrementVoucherUsage).mockResolvedValue({ count: 1 })

      const result = await voucherService.releaseVoucherInTx(fakeTx, { orderId: 200 })

      expect(voucherRepo.markRedemptionReleased).toHaveBeenCalledWith(50, fakeTx)
      expect(voucherRepo.decrementVoucherUsage).toHaveBeenCalledWith(7, fakeTx)
      expect(result).toEqual({ redemptionId: 50, voucherId: 7, released: true })
    })
  })

  describe('createVoucher', () => {
    const baseInput = {
      code: 'SHOP10',
      voucherCategory: VoucherCategory.GENERAL,
      appliesTo: VoucherAppliesTo.BOTH,
      discountType: DiscountType.FIXED_AMOUNT,
      discountValue: 20_000n,
      minOrderValue: 100_000n,
      totalUsageLimit: 50,
      userUsageLimit: 1,
      startDate: new Date('2026-12-01T00:00:00.000Z'),
      endDate: new Date('2026-12-31T00:00:00.000Z'),
      isActive: true,
    }

    it('ném ConflictError nếu mã voucher bị trùng', async () => {
      vi.mocked(voucherRepo.findVoucherByCode).mockResolvedValue(makeVoucher({ code: 'SHOP10' }))

      await expect(
        voucherService.createVoucher(baseInput, { userId: 1, role: UserRole.ADMIN }),
      ).rejects.toThrow(ConflictError)
    })

    it('tự động ép shopId, SHOP_ONLY và ORDER khi PARTNER tạo voucher cho shop mình', async () => {
      const created = makeVoucher({ id: 2, shopId: 15, code: 'SHOP10' })
      vi.mocked(voucherRepo.findVoucherByCode).mockResolvedValue(null)
      vi.mocked(voucherRepo.findShopByOwnerId).mockResolvedValue({
        id: 15,
        ownerId: 20,
        status: ShopStatus.ACTIVE,
      })
      vi.mocked(voucherRepo.createVoucher).mockResolvedValue(created)

      const result = await voucherService.createVoucher(
        { ...baseInput, ownerUserId: 99 },
        { userId: 20, role: UserRole.PARTNER },
      )

      expect(voucherRepo.createVoucher).toHaveBeenCalledWith(
        expect.objectContaining({
          shopId: 15,
          ownerUserId: null,
          voucherCategory: VoucherCategory.SHOP_ONLY,
          appliesTo: VoucherAppliesTo.ORDER,
        }),
      )
      expect(result).toEqual(created)
    })

    it('ném ForbiddenError nếu PARTNER chưa có shop hoặc cố gán shopId của người khác', async () => {
      vi.mocked(voucherRepo.findVoucherByCode).mockResolvedValue(null)
      vi.mocked(voucherRepo.findShopByOwnerId).mockResolvedValueOnce(null)

      await expect(
        voucherService.createVoucher(baseInput, { userId: 20, role: UserRole.PARTNER }),
      ).rejects.toThrow(ForbiddenError)

      vi.mocked(voucherRepo.findShopByOwnerId).mockResolvedValueOnce({
        id: 15,
        ownerId: 20,
        status: ShopStatus.ACTIVE,
      })

      await expect(
        voucherService.createVoucher(
          { ...baseInput, shopId: 99 },
          { userId: 20, role: UserRole.PARTNER },
        ),
      ).rejects.toThrow(ForbiddenError)
    })

    it('ném BadRequestError nếu applicableEndTime <= applicableStartTime', async () => {
      vi.mocked(voucherRepo.findVoucherByCode).mockResolvedValue(null)

      await expect(
        voucherService.createVoucher(
          { ...baseInput, applicableStartTime: '16:00', applicableEndTime: '08:00' },
          { userId: 1, role: UserRole.ADMIN },
        ),
      ).rejects.toThrow(BadRequestError)
    })

    it('chặn tạo hoặc cập nhật voucher SHOP_ONLY khi không gắn shopId', async () => {
      vi.mocked(voucherRepo.findVoucherByCode).mockResolvedValue(null)

      await expect(
        voucherService.createVoucher(
          {
            ...baseInput,
            voucherCategory: VoucherCategory.SHOP_ONLY,
            appliesTo: VoucherAppliesTo.ORDER,
            shopId: null,
          },
          { userId: 1, role: UserRole.ADMIN },
        ),
      ).rejects.toThrow(BadRequestError)

      vi.mocked(voucherRepo.findVoucherById).mockResolvedValueOnce(
        makeVoucher({
          id: 12,
          shopId: null,
          shop: null,
          voucherCategory: VoucherCategory.GENERAL,
          appliesTo: VoucherAppliesTo.ORDER,
        }),
      )

      await expect(
        voucherService.updateVoucher(
          12,
          { voucherCategory: VoucherCategory.SHOP_ONLY },
          { userId: 1, role: UserRole.ADMIN },
          fakeReq,
        ),
      ).rejects.toThrow(BadRequestError)
    })
  })

  describe('updateVoucher & deleteVoucher (ABAC & toàn vẹn)', () => {
    it('chặn PARTNER sửa voucher không thuộc shop mình và ghi SecurityAuditLog ABAC_DENIED', async () => {
      vi.mocked(voucherRepo.findVoucherById).mockResolvedValue(
        makeVoucher({
          id: 10,
          shopId: 99,
          shop: {
            id: 99,
            ownerId: 500,
            name: 'Other Shop',
            slug: 'other-shop',
            status: ShopStatus.ACTIVE,
          },
        }),
      )

      await expect(
        voucherService.updateVoucher(
          10,
          { isActive: false },
          { userId: 20, role: UserRole.PARTNER },
          fakeReq,
        ),
      ).rejects.toThrow(ForbiddenError)

      expect(recordSecurityAuditLog).toHaveBeenCalledWith(
        expect.objectContaining({
          actionType: SecurityActionType.ABAC_DENIED,
          targetEntity: 'Voucher',
          targetId: 10,
          severity: SeverityLevel.WARNING,
          userId: 20,
        }),
      )
    })

    it('chặn cập nhật totalUsageLimit nhỏ hơn usedCount hiện tại', async () => {
      vi.mocked(voucherRepo.findVoucherById).mockResolvedValue(
        makeVoucher({ id: 10, usedCount: 25, totalUsageLimit: 50 }),
      )

      await expect(
        voucherService.updateVoucher(
          10,
          { totalUsageLimit: 20 },
          { userId: 1, role: UserRole.ADMIN },
          fakeReq,
        ),
      ).rejects.toThrow(BadRequestError)
    })

    it('chặn đổi discountType sang PERCENTAGE nếu discountValue hiện tại > 100', async () => {
      vi.mocked(voucherRepo.findVoucherById).mockResolvedValue(
        makeVoucher({
          id: 10,
          discountType: DiscountType.FIXED_AMOUNT,
          discountValue: 50_000n,
        }),
      )

      await expect(
        voucherService.updateVoucher(
          10,
          { discountType: DiscountType.PERCENTAGE },
          { userId: 1, role: UserRole.ADMIN },
          fakeReq,
        ),
      ).rejects.toThrow(BadRequestError)
    })

    it('chặn xóa voucher đã có lịch sử sử dụng', async () => {
      vi.mocked(voucherRepo.findVoucherById).mockResolvedValue(
        makeVoucher({ id: 10, usedCount: 1, _count: { redemptions: 1 } }),
      )

      await expect(
        voucherService.deleteVoucher(10, { userId: 1, role: UserRole.ADMIN }, fakeReq),
      ).rejects.toThrow(BadRequestError)
      expect(voucherRepo.deleteVoucher).not.toHaveBeenCalled()
    })

    it('xóa thành công voucher chưa có lượt dùng', async () => {
      vi.mocked(voucherRepo.findVoucherById).mockResolvedValue(
        makeVoucher({ id: 10, usedCount: 0, _count: { redemptions: 0 } }),
      )
      vi.mocked(voucherRepo.deleteVoucher).mockResolvedValue(
        makeVoucher({ id: 10, usedCount: 0 }),
      )

      const result = await voucherService.deleteVoucher(
        10,
        { userId: 1, role: UserRole.ADMIN },
        fakeReq,
      )

      expect(voucherRepo.deleteVoucher).toHaveBeenCalledWith(10)
      expect(result).toEqual({ message: 'Xóa voucher thành công' })
    })

    it('cập nhật voucher thành công cho PARTNER (tăng version và bỏ qua đổi shop/owner) và xử lý NotFoundError', async () => {
      vi.mocked(voucherRepo.findVoucherById).mockResolvedValueOnce(null)
      await expect(
        voucherService.updateVoucher(
          404,
          { isActive: false },
          { userId: 1, role: UserRole.ADMIN },
          fakeReq,
        ),
      ).rejects.toThrow(NotFoundError)

      const existing = makeVoucher({
        id: 11,
        shopId: 15,
        appliesTo: VoucherAppliesTo.ORDER,
        shop: {
          id: 15,
          ownerId: 20,
          name: 'My Shop',
          slug: 'my-shop',
          status: ShopStatus.ACTIVE,
        },
      })
      const updated = makeVoucher({ id: 11, isActive: false, version: 2 })
      vi.mocked(voucherRepo.findVoucherById).mockResolvedValueOnce(existing)
      vi.mocked(voucherRepo.updateVoucher).mockResolvedValueOnce(updated)

      const result = await voucherService.updateVoucher(
        11,
        { isActive: false, totalUsageLimit: 100 },
        { userId: 20, role: UserRole.PARTNER },
        fakeReq,
      )

      expect(voucherRepo.updateVoucher).toHaveBeenCalledWith(
        11,
        expect.objectContaining({
          isActive: false,
          totalUsageLimit: 100,
          version: { increment: 1 },
        }),
      )
      expect(result).toEqual(updated)
    })

    it('chặn PARTNER xóa voucher không thuộc shop mình và ghi ABAC_DENIED', async () => {
      vi.mocked(voucherRepo.findVoucherById).mockResolvedValueOnce(null)
      await expect(
        voucherService.deleteVoucher(404, { userId: 1, role: UserRole.ADMIN }, fakeReq),
      ).rejects.toThrow(NotFoundError)

      vi.mocked(voucherRepo.findVoucherById).mockResolvedValueOnce(
        makeVoucher({
          id: 12,
          shopId: 99,
          shop: {
            id: 99,
            ownerId: 500,
            name: 'Other Shop',
            slug: 'other-shop',
            status: ShopStatus.ACTIVE,
          },
        }),
      )
      await expect(
        voucherService.deleteVoucher(12, { userId: 20, role: UserRole.PARTNER }, fakeReq),
      ).rejects.toThrow(ForbiddenError)

      expect(recordSecurityAuditLog).toHaveBeenCalledWith(
        expect.objectContaining({
          actionType: SecurityActionType.ABAC_DENIED,
          targetEntity: 'Voucher',
          targetId: 12,
          userId: 20,
        }),
      )
    })

    it('chặn createVoucher vi phạm ràng buộc shopId/MATCH_INVITE/OFF_PEAK và chặn PARTNER sửa/xóa khi shop SUSPENDED', async () => {
      vi.mocked(voucherRepo.findVoucherByCode).mockResolvedValue(null)
      vi.mocked(voucherRepo.findShopById).mockResolvedValue({
        id: 15,
        ownerId: 20,
        status: ShopStatus.ACTIVE,
      })

      const baseBody = {
        code: 'ADMINRULE1',
        voucherCategory: VoucherCategory.GENERAL,
        appliesTo: VoucherAppliesTo.BOOKING,
        discountType: DiscountType.FIXED_AMOUNT,
        discountValue: 20_000n,
        minOrderValue: 100_000n,
        totalUsageLimit: 50,
        userUsageLimit: 1,
        startDate: new Date('2026-12-01T00:00:00.000Z'),
        endDate: new Date('2026-12-31T00:00:00.000Z'),
        isActive: true,
      }

      await expect(
        voucherService.createVoucher(
          { ...baseBody, shopId: 15, appliesTo: VoucherAppliesTo.BOOKING },
          { userId: 1, role: UserRole.ADMIN },
        ),
      ).rejects.toThrow(BadRequestError)

      await expect(
        voucherService.createVoucher(
          {
            ...baseBody,
            voucherCategory: VoucherCategory.MATCH_INVITE,
            appliesTo: VoucherAppliesTo.ORDER,
          },
          { userId: 1, role: UserRole.ADMIN },
        ),
      ).rejects.toThrow(BadRequestError)

      await expect(
        voucherService.createVoucher(
          {
            ...baseBody,
            voucherCategory: VoucherCategory.OFF_PEAK,
            appliesTo: VoucherAppliesTo.BOOKING,
          },
          { userId: 1, role: UserRole.ADMIN },
        ),
      ).rejects.toThrow(BadRequestError)

      vi.mocked(voucherRepo.findVoucherById).mockResolvedValueOnce(
        makeVoucher({
          id: 13,
          shopId: 15,
          appliesTo: VoucherAppliesTo.ORDER,
          shop: {
            id: 15,
            ownerId: 20,
            name: 'My Shop',
            slug: 'my-shop',
            status: ShopStatus.SUSPENDED,
          },
        }),
      )
      await expect(
        voucherService.updateVoucher(
          13,
          { isActive: false },
          { userId: 20, role: UserRole.PARTNER },
          fakeReq,
        ),
      ).rejects.toThrow(ForbiddenError)

      vi.mocked(voucherRepo.findVoucherById).mockResolvedValueOnce(
        makeVoucher({
          id: 13,
          shopId: 15,
          appliesTo: VoucherAppliesTo.ORDER,
          usedCount: 0,
          _count: { redemptions: 0 },
          shop: {
            id: 15,
            ownerId: 20,
            name: 'My Shop',
            slug: 'my-shop',
            status: ShopStatus.SUSPENDED,
          },
        }),
      )
      await expect(
        voucherService.deleteVoucher(13, { userId: 20, role: UserRole.PARTNER }, fakeReq),
      ).rejects.toThrow(ForbiddenError)

      vi.mocked(voucherRepo.findVoucherById).mockResolvedValueOnce(
        makeVoucher({
          id: 14,
          voucherCategory: VoucherCategory.OFF_PEAK,
          appliesTo: VoucherAppliesTo.BOOKING,
          applicableStartTime: new Date('1970-01-01T06:00:00.000Z'),
          applicableEndTime: new Date('1970-01-01T11:00:00.000Z'),
        }),
      )
      await expect(
        voucherService.updateVoucher(
          14,
          { applicableStartTime: null, applicableEndTime: null },
          { userId: 1, role: UserRole.ADMIN },
          fakeReq,
        ),
      ).rejects.toThrow(BadRequestError)
    })

    it('chặn voucher NEW_USER khi user đã giữ 1 mã NEW_USER khác ở đơn PENDING và khóa User trong applyVoucherInTx', async () => {
      vi.mocked(voucherRepo.findVoucherByCode).mockResolvedValueOnce(
        makeVoucher({
          id: 50,
          code: 'NEWBIE50',
          voucherCategory: VoucherCategory.NEW_USER,
          appliesTo: VoucherAppliesTo.BOTH,
          discountType: DiscountType.FIXED_AMOUNT,
          discountValue: 50_000n,
          minOrderValue: 100_000n,
        }),
      )
      vi.mocked(voucherRepo.hasUserCompletedAnyPaidTransaction).mockResolvedValueOnce(false)
      vi.mocked(voucherRepo.hasUserActiveNewUserRedemption).mockResolvedValueOnce(true)
      vi.mocked(voucherRepo.countActiveUserRedemptions).mockResolvedValueOnce(0)

      await expect(
        voucherService.evaluateVoucherForUser({
          userId: 99,
          code: 'NEWBIE50',
          targetType: 'BOOKING',
          orderAmount: 200_000n,
        }),
      ).rejects.toThrow(BadRequestError)

      vi.mocked(voucherRepo.findVoucherByCode).mockResolvedValueOnce(
        makeVoucher({
          id: 51,
          code: 'NEWBIE2',
          voucherCategory: VoucherCategory.NEW_USER,
          appliesTo: VoucherAppliesTo.BOTH,
          discountType: DiscountType.FIXED_AMOUNT,
          discountValue: 30_000n,
          minOrderValue: 100_000n,
        }),
      )
      vi.mocked(voucherRepo.hasUserCompletedAnyPaidTransaction).mockResolvedValueOnce(false)
      vi.mocked(voucherRepo.hasUserActiveNewUserRedemption)
        .mockResolvedValueOnce(false)
        .mockResolvedValueOnce(true)
      vi.mocked(voucherRepo.countActiveUserRedemptions).mockResolvedValueOnce(0)
      vi.mocked(voucherRepo.lockUserForVoucherClaimInTx).mockResolvedValueOnce(undefined)

      await expect(
        voucherService.applyVoucherInTx(fakeTx, {
          userId: 99,
          code: 'NEWBIE2',
          targetType: 'BOOKING',
          orderAmount: 200_000n,
          target: { bookingId: 123 },
        }),
      ).rejects.toThrow(BadRequestError)
      expect(voucherRepo.lockUserForVoucherClaimInTx).toHaveBeenCalledWith(99, fakeTx)
    })
  })

  describe('listEligibleVouchers', () => {
    const fixedNow = new Date('2026-12-15T10:00:00.000Z')

    it('trả về mảng rỗng khi không có ứng viên voucher nào', async () => {
      vi.mocked(voucherRepo.findEligibleVoucherCandidates).mockResolvedValueOnce([])

      const result = await voucherService.listEligibleVouchers(
        { targetType: 'BOOKING', orderAmount: 200_000n },
        5,
        fixedNow,
      )

      expect(result).toEqual([])
      expect(voucherRepo.countActiveUserRedemptionsByVoucherIds).not.toHaveBeenCalled()
    })

    it('đánh dấu lý do chưa đủ điều kiện, tính estimatedDiscount và sắp xếp đúng thứ tự', async () => {
      const highDiscount = makeVoucher({
        id: 1,
        code: 'BIG50',
        discountType: DiscountType.FIXED_AMOUNT,
        discountValue: 50_000n,
        minOrderValue: 100_000n,
        endDate: new Date('2026-12-30T00:00:00.000Z'),
      })
      const personalSmall = makeVoucher({
        id: 2,
        code: 'MY20',
        ownerUserId: 5,
        discountType: DiscountType.FIXED_AMOUNT,
        discountValue: 20_000n,
        minOrderValue: 0n,
        endDate: new Date('2026-12-20T00:00:00.000Z'),
      })
      const minOrderFail = makeVoucher({
        id: 3,
        code: 'MIN500',
        minOrderValue: 500_000n,
        discountType: DiscountType.FIXED_AMOUNT,
        discountValue: 100_000n,
      })
      const exhaustedUserLimit = makeVoucher({
        id: 4,
        code: 'USEDUP',
        userUsageLimit: 1,
        minOrderValue: 0n,
      })
      const newUserBlocked = makeVoucher({
        id: 5,
        code: 'NEWUSER',
        voucherCategory: VoucherCategory.NEW_USER,
        minOrderValue: 0n,
      })
      const offPeakFail = makeVoucher({
        id: 6,
        code: 'MORNING',
        voucherCategory: VoucherCategory.OFF_PEAK,
        applicableStartTime: new Date('1970-01-01T06:00:00.000Z'),
        applicableEndTime: new Date('1970-01-01T11:00:00.000Z'),
        minOrderValue: 0n,
      })

      vi.mocked(voucherRepo.findEligibleVoucherCandidates).mockResolvedValueOnce([
        personalSmall,
        minOrderFail,
        exhaustedUserLimit,
        newUserBlocked,
        offPeakFail,
        highDiscount,
      ])
      vi.mocked(voucherRepo.countActiveUserRedemptionsByVoucherIds).mockResolvedValueOnce(
        new Map([[4, 1]]),
      )
      vi.mocked(voucherRepo.hasUserCompletedAnyPaidTransaction).mockResolvedValueOnce(true)
      vi.mocked(voucherRepo.hasUserActiveNewUserRedemption).mockResolvedValueOnce(false)

      const result = await voucherService.listEligibleVouchers(
        {
          targetType: 'BOOKING',
          orderAmount: 200_000n,
          slotStartTime: '18:00',
          slotEndTime: '19:00',
        },
        5,
        fixedNow,
      )

      expect(result.map((item) => item.voucher.code).slice(0, 2)).toEqual([
        'BIG50',
        'MY20',
      ])
      expect(result[0]).toMatchObject({
        eligible: true,
        ineligibleReason: null,
        estimatedDiscount: '50000',
        isPersonal: false,
      })
      expect(result[1]).toMatchObject({
        eligible: true,
        ineligibleReason: null,
        estimatedDiscount: '20000',
        isPersonal: true,
      })

      const byCode = new Map(result.map((item) => [item.voucher.code, item]))
      expect(byCode.get('MIN500')?.eligible).toBe(false)
      expect(byCode.get('MIN500')?.ineligibleReason).toBe('Đơn tối thiểu 500.000 đ')
      expect(byCode.get('USEDUP')?.ineligibleReason).toBe('Bạn đã dùng hết lượt của mã này')
      expect(byCode.get('NEWUSER')?.ineligibleReason).toBe(
        'Chỉ dành cho giao dịch đầu tiên của thành viên mới',
      )
      expect(byCode.get('MORNING')?.eligible).toBe(false)
      expect(byCode.get('MORNING')?.estimatedDiscount).toBe('0')
    })

    it('không truy vấn lịch sử user khi khách chưa đăng nhập (userId = undefined)', async () => {
      const publicVoucher = makeVoucher({
        id: 10,
        code: 'GUEST10',
        discountType: DiscountType.FIXED_AMOUNT,
        discountValue: 10_000n,
        minOrderValue: 100_000n,
      })
      vi.mocked(voucherRepo.findEligibleVoucherCandidates).mockResolvedValueOnce([
        publicVoucher,
      ])

      const result = await voucherService.listEligibleVouchers(
        { targetType: 'BOOKING', orderAmount: 0n },
        undefined,
        fixedNow,
      )

      expect(voucherRepo.countActiveUserRedemptionsByVoucherIds).not.toHaveBeenCalled()
      expect(voucherRepo.hasUserCompletedAnyPaidTransaction).not.toHaveBeenCalled()
      expect(result).toHaveLength(1)
      expect(result[0]).toMatchObject({
        eligible: true,
        ineligibleReason: null,
        estimatedDiscount: '0',
        isPersonal: false,
      })
    })
  })
})
