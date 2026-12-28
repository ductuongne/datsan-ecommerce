import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { Request } from 'express'
import {
  Prisma,
  ProductBusinessType,
  ProductStatus,
  SecurityActionType,
  SeverityLevel,
  ShopStatus,
  UserRole,
  VenueStatus,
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

vi.mock('@/middlewares/interceptors/audit-log.interceptor', () => ({
  recordSecurityAuditLog: vi.fn().mockResolvedValue(undefined),
}))

vi.mock('@/database/prisma', () => ({
  prisma: {
    $transaction: vi.fn(),
  },
}))

vi.mock('./venue-product.repo')

import { prisma } from '@/database/prisma'
import { recordSecurityAuditLog } from '@/middlewares/interceptors/audit-log.interceptor'
import * as venueProductRepo from './venue-product.repo'
import * as venueProductService from './venue-product.service'

type VenueProductDetail = NonNullable<
  Awaited<ReturnType<typeof venueProductRepo.findVenueProductById>>
>

const fakeTx = {} as unknown as Prisma.TransactionClient
const fakeReq = {
  method: 'POST',
  originalUrl: '/api/v1/marketplace/venue-products',
  headers: {},
  ip: '127.0.0.1',
} as unknown as Request

function makeVenueProduct(
  overrides: Partial<VenueProductDetail> = {},
): VenueProductDetail {
  return {
    id: 1,
    venueId: 10,
    productId: 20,
    venueStockQty: 15,
    rentalStockQty: 5,
    venueSalePrice: 30_000n,
    rentalPricePerSlot: 50_000n,
    isAvailable: true,
    venue: {
      id: 10,
      ownerId: 100,
      name: 'Sân Cầu Lông Q7',
      slug: 'san-cau-long-q7',
      district: 'Quận 7',
      status: VenueStatus.ACTIVE,
    },
    product: {
      id: 20,
      shopId: 5,
      name: 'Vợt Yonex Astrox',
      slug: 'vot-yonex-astrox',
      brandName: 'Yonex',
      specs: '4U/G5',
      businessType: ProductBusinessType.BOTH,
      salePrice: 25_000n,
      thumbnailUrl: 'https://cdn.example.com/vot.jpg',
      status: ProductStatus.ACTIVE,
      shop: { id: 5, ownerId: 100, name: 'Shop Q7', status: ShopStatus.ACTIVE },
      category: { id: 2, name: 'Vợt', slug: 'vot' },
    },
    ...overrides,
  }
}

describe('venue-product.service', () => {
  beforeEach(() => {
    vi.mocked(prisma.$transaction).mockImplementation((async (
      cb: (tx: Prisma.TransactionClient) => Promise<unknown>,
    ) => cb(fakeTx)) as unknown as typeof prisma.$transaction)
    vi.mocked(venueProductRepo.lockVenueProductForUpdate).mockResolvedValue(true)
  })

  describe('listVenueProducts', () => {
    it('ném NotFoundError nếu cụm sân không tồn tại', async () => {
      vi.mocked(venueProductRepo.findVenueById).mockResolvedValue(null)

      await expect(
        venueProductService.listVenueProducts(999, { page: 1, limit: 12 }),
      ).rejects.toThrow(NotFoundError)
    })

    it('chỉ trả về mục available & product ACTIVE cho khách/USER dù truyền includeUnavailable=true và tính effectiveSalePrice', async () => {
      vi.mocked(venueProductRepo.findVenueById).mockResolvedValue({
        id: 10,
        ownerId: 100,
        name: 'Sân Q7',
        status: VenueStatus.ACTIVE,
      })

      const withCustomPrice = makeVenueProduct({ id: 1, venueSalePrice: 30_000n })
      const withBasePrice = makeVenueProduct({ id: 2, venueSalePrice: null })
      vi.mocked(venueProductRepo.findVenueProducts).mockResolvedValue({
        totalItems: 2,
        items: [withCustomPrice, withBasePrice],
      })

      const result = await venueProductService.listVenueProducts(
        10,
        { page: 1, limit: 12, includeUnavailable: true },
        { userId: 999, role: UserRole.USER },
      )

      expect(venueProductRepo.findVenueProducts).toHaveBeenCalledWith(
        {
          venueId: 10,
          businessType: undefined,
          onlyAvailablePublic: true,
          search: undefined,
        },
        0,
        12,
      )
      expect(result.items[0].effectiveSalePrice).toBe(30_000n)
      expect(result.items[1].effectiveSalePrice).toBe(25_000n)
    })

    it('cho phép chủ sân hoặc ADMIN xem cả mục tạm ẩn khi includeUnavailable=true', async () => {
      vi.mocked(venueProductRepo.findVenueById).mockResolvedValue({
        id: 10,
        ownerId: 100,
        name: 'Sân Q7',
        status: VenueStatus.ACTIVE,
      })
      vi.mocked(venueProductRepo.findVenueProducts).mockResolvedValue({
        totalItems: 0,
        items: [],
      })

      await venueProductService.listVenueProducts(
        10,
        { page: 1, limit: 10, includeUnavailable: true },
        { userId: 100, role: UserRole.PARTNER },
      )

      expect(venueProductRepo.findVenueProducts).toHaveBeenCalledWith(
        expect.objectContaining({ onlyAvailablePublic: false }),
        0,
        10,
      )
    })
  })

  describe('assignProductToVenue', () => {
    const baseInput = {
      venueId: 10,
      productId: 20,
      venueStockQty: 10,
      rentalStockQty: 0,
      isAvailable: true,
    }

    it('chặn và ghi SecurityAuditLog ABAC_DENIED nếu venue.ownerId !== product.shop.ownerId', async () => {
      vi.mocked(venueProductRepo.findVenueById).mockResolvedValue({
        id: 10,
        ownerId: 100,
        name: 'Sân Q7',
        status: VenueStatus.ACTIVE,
      })
      vi.mocked(venueProductRepo.findProductWithShopById).mockResolvedValue({
        id: 20,
        shopId: 5,
        name: 'Nước suối',
        businessType: ProductBusinessType.SALE_ONLY,
        salePrice: 10_000n,
        status: ProductStatus.ACTIVE,
        shop: { id: 5, ownerId: 200, status: ShopStatus.ACTIVE },
      })

      await expect(
        venueProductService.assignProductToVenue(
          baseInput,
          { userId: 100, role: UserRole.PARTNER },
          fakeReq,
        ),
      ).rejects.toThrow(ForbiddenError)

      expect(recordSecurityAuditLog).toHaveBeenCalledWith(
        expect.objectContaining({
          actionType: SecurityActionType.ABAC_DENIED,
          targetEntity: 'VenueProduct',
          targetId: 10,
          severity: SeverityLevel.WARNING,
          userId: 100,
        }),
      )
    })

    it('chặn PARTNER không sở hữu cụm sân phân bổ sản phẩm và ghi SecurityAuditLog', async () => {
      vi.mocked(venueProductRepo.findVenueById).mockResolvedValue({
        id: 10,
        ownerId: 100,
        name: 'Sân Q7',
        status: VenueStatus.ACTIVE,
      })
      vi.mocked(venueProductRepo.findProductWithShopById).mockResolvedValue({
        id: 20,
        shopId: 5,
        name: 'Nước suối',
        businessType: ProductBusinessType.SALE_ONLY,
        salePrice: 10_000n,
        status: ProductStatus.ACTIVE,
        shop: { id: 5, ownerId: 100, status: ShopStatus.ACTIVE },
      })

      await expect(
        venueProductService.assignProductToVenue(
          baseInput,
          { userId: 999, role: UserRole.PARTNER },
          fakeReq,
        ),
      ).rejects.toThrow(ForbiddenError)

      expect(recordSecurityAuditLog).toHaveBeenCalledWith(
        expect.objectContaining({
          actionType: SecurityActionType.ABAC_DENIED,
          targetEntity: 'Venue',
          targetId: 10,
        }),
      )
    })

    it('ném BadRequestError nếu sản phẩm đang ở trạng thái HIDDEN', async () => {
      vi.mocked(venueProductRepo.findVenueById).mockResolvedValue({
        id: 10,
        ownerId: 100,
        name: 'Sân Q7',
        status: VenueStatus.ACTIVE,
      })
      vi.mocked(venueProductRepo.findProductWithShopById).mockResolvedValue({
        id: 20,
        shopId: 5,
        name: 'Sản phẩm ẩn',
        businessType: ProductBusinessType.SALE_ONLY,
        salePrice: 10_000n,
        status: ProductStatus.HIDDEN,
        shop: { id: 5, ownerId: 100, status: ShopStatus.ACTIVE },
      })

      await expect(
        venueProductService.assignProductToVenue(
          baseInput,
          { userId: 100, role: UserRole.PARTNER },
          fakeReq,
        ),
      ).rejects.toThrow(BadRequestError)
    })

    it('ném ConflictError nếu sản phẩm đã được phân bổ vào sân trước đó', async () => {
      vi.mocked(venueProductRepo.findVenueById).mockResolvedValue({
        id: 10,
        ownerId: 100,
        name: 'Sân Q7',
        status: VenueStatus.ACTIVE,
      })
      vi.mocked(venueProductRepo.findProductWithShopById).mockResolvedValue({
        id: 20,
        shopId: 5,
        name: 'Nước suối',
        businessType: ProductBusinessType.SALE_ONLY,
        salePrice: 10_000n,
        status: ProductStatus.ACTIVE,
        shop: { id: 5, ownerId: 100, status: ShopStatus.ACTIVE },
      })
      vi.mocked(venueProductRepo.findVenueProductByKey).mockResolvedValue(
        makeVenueProduct(),
      )

      await expect(
        venueProductService.assignProductToVenue(
          baseInput,
          { userId: 100, role: UserRole.PARTNER },
          fakeReq,
        ),
      ).rejects.toThrow(ConflictError)
    })

    it('ép chặt ràng buộc SALE_ONLY, RENTAL_ONLY và yêu cầu rentalPricePerSlot khi rentalStockQty > 0', async () => {
      vi.mocked(venueProductRepo.findVenueById).mockResolvedValue({
        id: 10,
        ownerId: 100,
        name: 'Sân Q7',
        status: VenueStatus.ACTIVE,
      })
      vi.mocked(venueProductRepo.findVenueProductByKey).mockResolvedValue(null)

      // SALE_ONLY nhưng có rentalStockQty > 0
      vi.mocked(venueProductRepo.findProductWithShopById).mockResolvedValueOnce({
        id: 20,
        shopId: 5,
        name: 'Nước suối',
        businessType: ProductBusinessType.SALE_ONLY,
        salePrice: 10_000n,
        status: ProductStatus.ACTIVE,
        shop: { id: 5, ownerId: 100, status: ShopStatus.ACTIVE },
      })
      await expect(
        venueProductService.assignProductToVenue(
          { ...baseInput, rentalStockQty: 2, rentalPricePerSlot: 20_000n },
          { userId: 100, role: UserRole.PARTNER },
          fakeReq,
        ),
      ).rejects.toThrow(BadRequestError)

      // RENTAL_ONLY nhưng có venueStockQty > 0
      vi.mocked(venueProductRepo.findProductWithShopById).mockResolvedValueOnce({
        id: 20,
        shopId: 5,
        name: 'Vợt thuê',
        businessType: ProductBusinessType.RENTAL_ONLY,
        salePrice: 0n,
        status: ProductStatus.ACTIVE,
        shop: { id: 5, ownerId: 100, status: ShopStatus.ACTIVE },
      })
      await expect(
        venueProductService.assignProductToVenue(
          { ...baseInput, venueStockQty: 3, rentalStockQty: 5, rentalPricePerSlot: 30_000n },
          { userId: 100, role: UserRole.PARTNER },
          fakeReq,
        ),
      ).rejects.toThrow(BadRequestError)

      // rentalStockQty > 0 nhưng thiếu rentalPricePerSlot
      vi.mocked(venueProductRepo.findProductWithShopById).mockResolvedValueOnce({
        id: 20,
        shopId: 5,
        name: 'Vợt thuê',
        businessType: ProductBusinessType.RENTAL_ONLY,
        salePrice: 0n,
        status: ProductStatus.ACTIVE,
        shop: { id: 5, ownerId: 100, status: ShopStatus.ACTIVE },
      })
      await expect(
        venueProductService.assignProductToVenue(
          { ...baseInput, venueStockQty: 0, rentalStockQty: 5 },
          { userId: 100, role: UserRole.PARTNER },
          fakeReq,
        ),
      ).rejects.toThrow(BadRequestError)
    })

    it('phân bổ sản phẩm hợp lệ thành công', async () => {
      const created = makeVenueProduct()
      vi.mocked(venueProductRepo.findVenueById).mockResolvedValue({
        id: 10,
        ownerId: 100,
        name: 'Sân Q7',
        status: VenueStatus.ACTIVE,
      })
      vi.mocked(venueProductRepo.findProductWithShopById).mockResolvedValue({
        id: 20,
        shopId: 5,
        name: 'Vợt Yonex',
        businessType: ProductBusinessType.BOTH,
        salePrice: 25_000n,
        status: ProductStatus.ACTIVE,
        shop: { id: 5, ownerId: 100, status: ShopStatus.ACTIVE },
      })
      vi.mocked(venueProductRepo.findVenueProductByKey).mockResolvedValue(null)
      vi.mocked(venueProductRepo.createVenueProduct).mockResolvedValue(created)

      const result = await venueProductService.assignProductToVenue(
        {
          venueId: 10,
          productId: 20,
          venueStockQty: 15,
          rentalStockQty: 5,
          venueSalePrice: 30_000n,
          rentalPricePerSlot: 50_000n,
          isAvailable: true,
        },
        { userId: 100, role: UserRole.PARTNER },
        fakeReq,
      )

      expect(venueProductRepo.createVenueProduct).toHaveBeenCalledWith({
        venueId: 10,
        productId: 20,
        venueStockQty: 15,
        rentalStockQty: 5,
        venueSalePrice: 30_000n,
        rentalPricePerSlot: 50_000n,
        isAvailable: true,
      })
      expect(result).toEqual(created)
    })

    it('chặn PARTNER phân bổ sản phẩm khi venue hoặc shop đang bị SUSPENDED', async () => {
      vi.mocked(venueProductRepo.findVenueById).mockResolvedValueOnce({
        id: 10,
        ownerId: 100,
        name: 'Sân Q7',
        status: VenueStatus.SUSPENDED,
      })
      vi.mocked(venueProductRepo.findProductWithShopById).mockResolvedValueOnce({
        id: 20,
        shopId: 5,
        name: 'Vợt Yonex',
        businessType: ProductBusinessType.BOTH,
        salePrice: 25_000n,
        status: ProductStatus.ACTIVE,
        shop: { id: 5, ownerId: 100, status: ShopStatus.ACTIVE },
      })
      await expect(
        venueProductService.assignProductToVenue(
          baseInput,
          { userId: 100, role: UserRole.PARTNER },
          fakeReq,
        ),
      ).rejects.toThrow(ForbiddenError)

      vi.mocked(venueProductRepo.findVenueById).mockResolvedValueOnce({
        id: 10,
        ownerId: 100,
        name: 'Sân Q7',
        status: VenueStatus.ACTIVE,
      })
      vi.mocked(venueProductRepo.findProductWithShopById).mockResolvedValueOnce({
        id: 20,
        shopId: 5,
        name: 'Vợt Yonex',
        businessType: ProductBusinessType.BOTH,
        salePrice: 25_000n,
        status: ProductStatus.ACTIVE,
        shop: { id: 5, ownerId: 100, status: ShopStatus.SUSPENDED },
      })
      await expect(
        venueProductService.assignProductToVenue(
          baseInput,
          { userId: 100, role: UserRole.PARTNER },
          fakeReq,
        ),
      ).rejects.toThrow(ForbiddenError)
    })
  })

  describe('updateVenueProduct & removeVenueProduct', () => {
    it('chặn PARTNER sửa/xóa VenueProduct của sân khác và ghi SecurityAuditLog', async () => {
      vi.mocked(venueProductRepo.findVenueProductById).mockResolvedValue(
        makeVenueProduct(),
      )

      await expect(
        venueProductService.updateVenueProduct(
          1,
          { venueStockQty: 20 },
          { userId: 999, role: UserRole.PARTNER },
          fakeReq,
        ),
      ).rejects.toThrow(ForbiddenError)

      await expect(
        venueProductService.removeVenueProduct(
          1,
          { userId: 999, role: UserRole.PARTNER },
          fakeReq,
        ),
      ).rejects.toThrow(ForbiddenError)

      expect(recordSecurityAuditLog).toHaveBeenCalledTimes(2)
    })

    it('xóa thành công khi là chủ sở hữu hoặc ADMIN và chặn xóa khi còn đơn tại sân đang xử lý', async () => {
      const vp = makeVenueProduct()
      vi.mocked(venueProductRepo.findVenueProductById).mockResolvedValueOnce(vp)
      vi.mocked(venueProductRepo.countActiveVenueOrdersForProduct).mockResolvedValueOnce(1)

      await expect(
        venueProductService.removeVenueProduct(
          1,
          { userId: 100, role: UserRole.PARTNER },
          fakeReq,
        ),
      ).rejects.toThrow(BadRequestError)
      expect(venueProductRepo.deleteVenueProduct).not.toHaveBeenCalled()

      vi.mocked(venueProductRepo.findVenueProductById).mockResolvedValueOnce(vp)
      vi.mocked(venueProductRepo.countActiveVenueOrdersForProduct).mockResolvedValueOnce(0)
      vi.mocked(venueProductRepo.deleteVenueProduct).mockResolvedValueOnce(vp as never)

      const result = await venueProductService.removeVenueProduct(
        1,
        { userId: 100, role: UserRole.PARTNER },
        fakeReq,
      )

      expect(venueProductRepo.deleteVenueProduct).toHaveBeenCalledWith(1, fakeTx)
      expect(result).toEqual({ message: 'Gỡ sản phẩm khỏi cụm sân thành công' })
    })

    it('updateVenueProduct cập nhật thành công và kiểm tra ràng buộc loại sản phẩm', async () => {
      const existing = makeVenueProduct({
        venueStockQty: 10,
        rentalStockQty: 2,
        rentalPricePerSlot: 50_000n,
      })
      const updated = makeVenueProduct({ venueStockQty: 25 })

      vi.mocked(venueProductRepo.findVenueProductById).mockResolvedValueOnce(null)
      await expect(
        venueProductService.updateVenueProduct(
          404,
          { venueStockQty: 25 },
          { userId: 100, role: UserRole.PARTNER },
          fakeReq,
        ),
      ).rejects.toThrow(NotFoundError)

      vi.mocked(venueProductRepo.findVenueProductById).mockResolvedValueOnce(existing)
      vi.mocked(venueProductRepo.updateVenueProduct).mockResolvedValueOnce(updated)

      const res = await venueProductService.updateVenueProduct(
        1,
        { venueStockQty: 25 },
        { userId: 100, role: UserRole.PARTNER },
        fakeReq,
      )
      expect(venueProductRepo.updateVenueProduct).toHaveBeenCalledWith(1, { venueStockQty: 25 })
      expect(res).toEqual(updated)
    })
  })

  describe('atomic stock hooks (venueSale & rental)', () => {
    it('decrementVenueSaleStockInTx trừ kho thành công khi count === 1 và ném ConflictError khi count === 0', async () => {
      vi.mocked(venueProductRepo.decrementVenueSaleStockAtomic).mockResolvedValueOnce(1)
      await expect(
        venueProductService.decrementVenueSaleStockInTx(fakeTx, 10, 20, 2),
      ).resolves.toBeUndefined()

      vi.mocked(venueProductRepo.decrementVenueSaleStockAtomic).mockResolvedValueOnce(0)
      await expect(
        venueProductService.decrementVenueSaleStockInTx(fakeTx, 10, 20, 99),
      ).rejects.toThrow(ConflictError)
    })

    it('decrementRentalStockInTx trừ kho thuê thành công khi count === 1 và ném ConflictError khi count === 0', async () => {
      vi.mocked(venueProductRepo.decrementRentalStockAtomic).mockResolvedValueOnce(1)
      await expect(
        venueProductService.decrementRentalStockInTx(fakeTx, 10, 20, 2),
      ).resolves.toBeUndefined()

      vi.mocked(venueProductRepo.decrementRentalStockAtomic).mockResolvedValueOnce(0)
      await expect(
        venueProductService.decrementRentalStockInTx(fakeTx, 10, 20, 99),
      ).rejects.toThrow(ConflictError)
    })

    it('incrementVenueSaleStockInTx & incrementRentalStockInTx hoàn kho hợp lệ và chặn số lượng <= 0', async () => {
      await expect(
        venueProductService.incrementVenueSaleStockInTx(fakeTx, 10, 20, 0),
      ).rejects.toThrow(BadRequestError)
      await expect(
        venueProductService.incrementRentalStockInTx(fakeTx, 10, 20, -1),
      ).rejects.toThrow(BadRequestError)

      vi.mocked(venueProductRepo.incrementVenueSaleStock).mockResolvedValue({ count: 1 })
      vi.mocked(venueProductRepo.incrementRentalStock).mockResolvedValue({ count: 1 })

      await venueProductService.incrementVenueSaleStockInTx(fakeTx, 10, 20, 2)
      await venueProductService.incrementRentalStockInTx(fakeTx, 10, 20, 2)

      expect(venueProductRepo.incrementVenueSaleStock).toHaveBeenCalledWith(10, 20, 2, fakeTx)
      expect(venueProductRepo.incrementRentalStock).toHaveBeenCalledWith(10, 20, 2, fakeTx)
    })
  })
})
