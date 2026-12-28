import { describe, it, expect, vi } from 'vitest'
import {
  Prisma,
  ProductBusinessType,
  ProductStatus,
  ShopStatus,
  SportType,
  UserRole,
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

vi.mock('./product.repo')

import * as productRepo from './product.repo'
import * as productService from './product.service'

type ProductDetail = NonNullable<Awaited<ReturnType<typeof productRepo.findProductById>>>

const fakeTx = {} as unknown as Prisma.TransactionClient

function makeProduct(overrides: Partial<ProductDetail> = {}): ProductDetail {
  return {
    id: 1,
    shopId: 5,
    categoryId: 2,
    brandName: 'Yonex',
    sportType: SportType.BADMINTON,
    name: 'Vợt Yonex Astrox 77 Pro',
    slug: 'vot-yonex-astrox-77-pro',
    specs: '4U/G5',
    businessType: ProductBusinessType.BOTH,
    salePrice: 3_200_000n,
    onlineStockQty: 15,
    isSellOnline: true,
    description: 'Vợt cầu lông chuyên công chính hãng',
    thumbnailUrl: 'https://cdn.example.com/astrox77.jpg',
    imageUrls: [],
    averageRating: new Prisma.Decimal('4.90'),
    reviewCount: 12,
    seoMetadata: {},
    status: ProductStatus.ACTIVE,
    createdAt: new Date('2026-12-01T00:00:00.000Z'),
    shop: {
      id: 5,
      ownerId: 20,
      name: 'Shop Cầu Lông Q7',
      slug: 'shop-cau-long-q7',
      district: 'Quận 7',
      province: 'TP. Hồ Chí Minh',
      allowDelivery: true,
      status: ShopStatus.ACTIVE,
    },
    category: { id: 2, name: 'Vợt cầu lông', slug: 'vot-cau-long' },
    _count: { orderItems: 0, venueProducts: 1 },
    ...overrides,
  }
}

describe('product.service', () => {
  describe('listProducts', () => {
    it('ném BadRequestError khi maxPrice < minPrice', async () => {
      await expect(
        productService.listProducts({
          page: 1,
          limit: 12,
          minPrice: 500_000n,
          maxPrice: 100_000n,
          sortBy: 'newest',
        }),
      ).rejects.toThrow(BadRequestError)
    })

    it('chỉ lấy sản phẩm đủ điều kiện lên sàn cho khách/USER dù truyền includeAll=true', async () => {
      vi.mocked(productRepo.findProducts).mockResolvedValue({ totalItems: 1, items: [makeProduct()] })

      const result = await productService.listProducts(
        {
          page: 1,
          limit: 12,
          includeAll: true,
          sortBy: 'price_asc',
        },
        { userId: 99, role: UserRole.USER },
      )

      expect(productRepo.findProducts).toHaveBeenCalledWith(
        expect.objectContaining({
          onlyMarketplaceEligible: true,
          sortBy: 'price_asc',
        }),
        0,
        12,
      )
      expect(result.pagination.totalItems).toBe(1)
    })

    it('cho phép PARTNER xem toàn bộ sản phẩm (kể cả RENTAL_ONLY/HIDDEN) của chính shop mình khi includeAll=true', async () => {
      vi.mocked(productRepo.findShopByOwnerId).mockResolvedValue({
        id: 5,
        ownerId: 20,
        status: ShopStatus.ACTIVE,
      })
      vi.mocked(productRepo.findProducts).mockResolvedValue({ totalItems: 0, items: [] })

      await productService.listProducts(
        { page: 1, limit: 10, includeAll: true, sortBy: 'newest' },
        { userId: 20, role: UserRole.PARTNER },
      )

      expect(productRepo.findProducts).toHaveBeenCalledWith(
        expect.objectContaining({
          shopId: 5,
          onlyMarketplaceEligible: false,
        }),
        0,
        10,
      )
    })
  })

  describe('getProductById', () => {
    it('ẩn sản phẩm HIDDEN hoặc thuộc shop SUSPENDED với khách, nhưng cho chủ shop và ADMIN xem', async () => {
      const hidden = makeProduct({ id: 3, status: ProductStatus.HIDDEN })
      vi.mocked(productRepo.findProductById).mockResolvedValue(hidden)

      await expect(
        productService.getProductById(3, { userId: 99, role: UserRole.USER }),
      ).rejects.toThrow(NotFoundError)

      const asOwner = await productService.getProductById(3, {
        userId: 20,
        role: UserRole.PARTNER,
      })
      expect(asOwner.id).toBe(3)

      const asAdmin = await productService.getProductById(3, {
        userId: 1,
        role: UserRole.ADMIN,
      })
      expect(asAdmin.id).toBe(3)
    })
  })

  describe('createProduct', () => {
    const baseInput = {
      categoryId: 2,
      brandName: 'Yonex',
      sportType: SportType.BADMINTON,
      name: 'Vợt Yonex Nanoflare 700',
      specs: '4U/G5',
      businessType: ProductBusinessType.SALE_ONLY,
      salePrice: 2_800_000n,
      onlineStockQty: 10,
      isSellOnline: true,
      description: 'Vợt nhẹ tốc độ cao',
      thumbnailUrl: 'https://cdn.example.com/nf700.jpg',
      imageUrls: [],
      status: ProductStatus.ACTIVE,
    }

    it('chặn PARTNER tạo sản phẩm khi chưa có shop hoặc gán shopId của người khác', async () => {
      vi.mocked(productRepo.findShopByOwnerId).mockResolvedValueOnce(null)
      await expect(
        productService.createProduct(baseInput, { userId: 20, role: UserRole.PARTNER }),
      ).rejects.toThrow(ForbiddenError)

      vi.mocked(productRepo.findShopByOwnerId).mockResolvedValueOnce({
        id: 5,
        ownerId: 20,
        status: ShopStatus.ACTIVE,
      })
      await expect(
        productService.createProduct(
          { ...baseInput, shopId: 99 },
          { userId: 20, role: UserRole.PARTNER },
        ),
      ).rejects.toThrow(ForbiddenError)
    })

    it('chặn tạo sản phẩm RENTAL_ONLY nếu onlineStockQty > 0', async () => {
      vi.mocked(productRepo.findShopByOwnerId).mockResolvedValue({
        id: 5,
        ownerId: 20,
        status: ShopStatus.ACTIVE,
      })
      vi.mocked(productRepo.findCategoryById).mockResolvedValue({ id: 2, isVisible: true })
      vi.mocked(productRepo.findProductSlugOwner).mockResolvedValue(null)

      await expect(
        productService.createProduct(
          {
            ...baseInput,
            businessType: ProductBusinessType.RENTAL_ONLY,
            isSellOnline: false,
            onlineStockQty: 5,
            salePrice: 0n,
          },
          { userId: 20, role: UserRole.PARTNER },
        ),
      ).rejects.toThrow(BadRequestError)
    })

    it('tự động ép isSellOnline=false cho sản phẩm RENTAL_ONLY hợp lệ và tạo thành công', async () => {
      const created = makeProduct({
        businessType: ProductBusinessType.RENTAL_ONLY,
        isSellOnline: false,
        onlineStockQty: 0,
      })
      vi.mocked(productRepo.findShopByOwnerId).mockResolvedValue({
        id: 5,
        ownerId: 20,
        status: ShopStatus.ACTIVE,
      })
      vi.mocked(productRepo.findCategoryById).mockResolvedValue({ id: 2, isVisible: true })
      vi.mocked(productRepo.findProductSlugOwner).mockResolvedValue(null)
      vi.mocked(productRepo.createProduct).mockResolvedValue(created)

      const result = await productService.createProduct(
        {
          ...baseInput,
          businessType: ProductBusinessType.RENTAL_ONLY,
          isSellOnline: true,
          onlineStockQty: 0,
          salePrice: 0n,
        },
        { userId: 20, role: UserRole.PARTNER },
      )

      expect(productRepo.createProduct).toHaveBeenCalledWith(
        expect.objectContaining({
          shopId: 5,
          isSellOnline: false,
          onlineStockQty: 0,
          slug: 'vot-yonex-nanoflare-700',
        }),
      )
      expect(result).toEqual(created)
    })

    it('tự nối suffix hex khi auto-slug trùng và ném ConflictError khi slug truyền tay bị trùng', async () => {
      vi.mocked(productRepo.findShopByOwnerId).mockResolvedValue({
        id: 5,
        ownerId: 20,
        status: ShopStatus.ACTIVE,
      })
      vi.mocked(productRepo.findCategoryById).mockResolvedValue({ id: 2, isVisible: true })
      vi.mocked(productRepo.findProductSlugOwner).mockResolvedValueOnce({
        id: 99,
        slug: 'vot-yonex-nanoflare-700',
      })
      vi.mocked(productRepo.createProduct).mockResolvedValueOnce(makeProduct())

      await productService.createProduct(baseInput, {
        userId: 20,
        role: UserRole.PARTNER,
      })

      expect(productRepo.createProduct).toHaveBeenLastCalledWith(
        expect.objectContaining({
          slug: expect.stringMatching(/^vot-yonex-nanoflare-700-[a-f0-9]{4}$/),
        }),
      )

      vi.mocked(productRepo.findProductSlugOwner).mockResolvedValueOnce({
        id: 99,
        slug: 'custom-dup-slug',
      })
      await expect(
        productService.createProduct(
          { ...baseInput, slug: 'custom-dup-slug' },
          { userId: 20, role: UserRole.PARTNER },
        ),
      ).rejects.toThrow(ConflictError)
    })

    it('chặn tạo sản phẩm bán online nếu salePrice = 0n', async () => {
      vi.mocked(productRepo.findShopByOwnerId).mockResolvedValue({
        id: 5,
        ownerId: 20,
        status: ShopStatus.ACTIVE,
      })
      vi.mocked(productRepo.findCategoryById).mockResolvedValue({ id: 2, isVisible: true })
      vi.mocked(productRepo.findProductSlugOwner).mockResolvedValue(null)

      await expect(
        productService.createProduct(
          { ...baseInput, salePrice: 0n },
          { userId: 20, role: UserRole.PARTNER },
        ),
      ).rejects.toThrow(BadRequestError)
    })
  })

  describe('updateProduct & deleteProduct', () => {
    it('chặn đổi businessType sang RENTAL_ONLY nếu sản phẩm vẫn đang bật isSellOnline hoặc còn onlineStockQty > 0', async () => {
      vi.mocked(productRepo.findProductById).mockResolvedValue(
        makeProduct({ isSellOnline: true, onlineStockQty: 5 }),
      )

      await expect(
        productService.updateProduct(1, {
          businessType: ProductBusinessType.RENTAL_ONLY,
        }),
      ).rejects.toThrow(BadRequestError)
    })

    it('getProductBySlug kiểm tra tồn tại và ẩn sản phẩm/shop không ACTIVE với khách thường', async () => {
      vi.mocked(productRepo.findProductBySlug).mockResolvedValueOnce(null)
      await expect(productService.getProductBySlug('missing')).rejects.toThrow(NotFoundError)

      const inactiveShopProd = makeProduct({
        status: ProductStatus.ACTIVE,
        shop: {
          id: 5,
          ownerId: 20,
          name: 'Shop A',
          slug: 'shop-a',
          district: 'Quận 7',
          province: 'TP. Hồ Chí Minh',
          allowDelivery: true,
          status: ShopStatus.SUSPENDED,
        },
      })
      vi.mocked(productRepo.findProductBySlug).mockResolvedValueOnce(inactiveShopProd)
      await expect(productService.getProductBySlug('vot')).rejects.toThrow(NotFoundError)

      const activeProd = makeProduct({ status: ProductStatus.ACTIVE })
      vi.mocked(productRepo.findProductBySlug).mockResolvedValueOnce(activeProd)
      await expect(productService.getProductBySlug('vot')).resolves.toEqual(activeProd)
    })

    it('chặn updateProduct đổi businessType nếu VenueProduct còn tồn kho xung đột và chặn slug rỗng', async () => {
      vi.mocked(productRepo.findProductById).mockResolvedValueOnce(
        makeProduct({
          businessType: ProductBusinessType.BOTH,
          isSellOnline: false,
          onlineStockQty: 0,
        }),
      )
      vi.mocked(productRepo.findVenueProductStockSummary).mockResolvedValueOnce({
        _sum: { venueStockQty: 4, rentalStockQty: 0 },
      } as never)

      await expect(
        productService.updateProduct(1, { businessType: ProductBusinessType.RENTAL_ONLY }),
      ).rejects.toThrow(BadRequestError)

      vi.mocked(productRepo.findProductById).mockResolvedValueOnce(
        makeProduct({
          businessType: ProductBusinessType.BOTH,
          isSellOnline: true,
          onlineStockQty: 5,
        }),
      )
      vi.mocked(productRepo.findVenueProductStockSummary).mockResolvedValueOnce({
        _sum: { venueStockQty: 0, rentalStockQty: 3 },
      } as never)

      await expect(
        productService.updateProduct(1, { businessType: ProductBusinessType.SALE_ONLY }),
      ).rejects.toThrow(BadRequestError)

      vi.mocked(productRepo.findProductById).mockResolvedValueOnce(makeProduct())
      await expect(productService.updateProduct(1, { slug: '   ' })).rejects.toThrow(
        BadRequestError,
      )

      const existingProd = makeProduct({ id: 1, name: 'Vợt cũ', slug: 'vot-cu' })
      vi.mocked(productRepo.findProductById).mockResolvedValueOnce(existingProd)
      vi.mocked(productRepo.updateProduct).mockResolvedValueOnce({
        ...existingProd,
        name: 'Vợt mới',
      })
      await productService.updateProduct(1, { name: 'Vợt mới' })
      expect(productRepo.updateProduct).toHaveBeenLastCalledWith(
        1,
        expect.not.objectContaining({ slug: expect.anything() }),
      )
    })

    it('chặn PARTNER sửa hoặc xóa sản phẩm khi shop đang bị SUSPENDED', async () => {
      vi.mocked(productRepo.findProductById).mockResolvedValueOnce(
        makeProduct({ shop: { ...makeProduct().shop, status: ShopStatus.SUSPENDED } }),
      )
      await expect(
        productService.updateProduct(
          1,
          { name: 'New Name' },
          { userId: 20, role: UserRole.PARTNER },
        ),
      ).rejects.toThrow(ForbiddenError)

      vi.mocked(productRepo.findProductById).mockResolvedValueOnce(
        makeProduct({ shop: { ...makeProduct().shop, status: ShopStatus.SUSPENDED } }),
      )
      await expect(
        productService.deleteProduct(1, { userId: 20, role: UserRole.PARTNER }),
      ).rejects.toThrow(ForbiddenError)
    })

    it('chặn xóa sản phẩm đã phát sinh đơn hàng', async () => {
      vi.mocked(productRepo.findProductById).mockResolvedValue(
        makeProduct({ _count: { orderItems: 2, venueProducts: 0 } }),
      )

      await expect(productService.deleteProduct(1)).rejects.toThrow(BadRequestError)
      expect(productRepo.deleteProduct).not.toHaveBeenCalled()
    })

    it('xóa thành công sản phẩm chưa có đơn hàng', async () => {
      const prod = makeProduct({ _count: { orderItems: 0, venueProducts: 0 } })
      vi.mocked(productRepo.findProductById).mockResolvedValue(prod)
      vi.mocked(productRepo.deleteProduct).mockResolvedValue(prod)

      const result = await productService.deleteProduct(1)
      expect(result).toEqual({ message: 'Xóa sản phẩm thành công' })
    })
  })

  describe('decrementOnlineStockInTx & incrementOnlineStockInTx', () => {
    it('trừ kho online atomic thành công khi count === 1', async () => {
      vi.mocked(productRepo.decrementOnlineStockAtomic).mockResolvedValue(1)

      await expect(productService.decrementOnlineStockInTx(fakeTx, 1, 0)).rejects.toThrow(
        BadRequestError,
      )
      await expect(
        productService.decrementOnlineStockInTx(fakeTx, 1, 3),
      ).resolves.toBeUndefined()
      expect(productRepo.decrementOnlineStockAtomic).toHaveBeenCalledWith(1, 3, fakeTx)
    })

    it('ném ConflictError khi tồn kho không đủ (count === 0)', async () => {
      vi.mocked(productRepo.decrementOnlineStockAtomic).mockResolvedValue(0)

      await expect(
        productService.decrementOnlineStockInTx(fakeTx, 1, 99),
      ).rejects.toThrow(ConflictError)
    })

    it('hoàn kho online thành công và chặn số lượng <= 0', async () => {
      vi.mocked(productRepo.incrementOnlineStock).mockResolvedValue({
        id: 1,
        onlineStockQty: 18,
      })

      await expect(productService.incrementOnlineStockInTx(fakeTx, 1, 0)).rejects.toThrow(
        BadRequestError,
      )
      await expect(
        productService.incrementOnlineStockInTx(fakeTx, 1, 3),
      ).resolves.toBeUndefined()
      expect(productRepo.incrementOnlineStock).toHaveBeenCalledWith(1, 3, fakeTx)
    })
  })
})
