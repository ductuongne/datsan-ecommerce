import { describe, it, expect, vi, beforeEach } from 'vitest'
import {
  OrderItemType,
  Prisma,
  ProductBusinessType,
  ProductStatus,
  ShopStatus,
  VenueStatus,
} from '@/generated/prisma/client'
import { BadRequestError, NotFoundError } from '@/common/errors'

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

vi.mock('./cart.repo')

import { prisma } from '@/database/prisma'
import * as cartRepo from './cart.repo'
import * as cartService from './cart.service'

type ProductCartRow = NonNullable<Awaited<ReturnType<typeof cartRepo.findProductForCartById>>>
type VenueProductCartRow = NonNullable<
  Awaited<ReturnType<typeof cartRepo.findVenueProductForCart>>
>

const fakeTx = {} as unknown as Prisma.TransactionClient

function makeCartRow(overrides: {
  id?: number
  userId?: number | null
  sessionId?: string | null
  items?: Prisma.JsonValue
  abandonedReminderSentAt?: Date | null
  updatedAt?: Date
} = {}) {
  return {
    id: 1,
    userId: 10,
    sessionId: null,
    items: [] as Prisma.JsonValue,
    abandonedReminderSentAt: null,
    updatedAt: new Date('2026-12-14T10:00:00.000Z'),
    ...overrides,
  }
}

function makeProduct(overrides: Partial<ProductCartRow> = {}): ProductCartRow {
  return {
    id: 100,
    shopId: 5,
    name: 'Vợt Yonex Astrox 77',
    slug: 'vot-yonex-astrox-77',
    brandName: 'Yonex',
    specs: '4U/G5',
    businessType: ProductBusinessType.BOTH,
    salePrice: 3_000_000n,
    onlineStockQty: 10,
    isSellOnline: true,
    thumbnailUrl: 'https://cdn.example.com/vot.jpg',
    status: ProductStatus.ACTIVE,
    shop: {
      id: 5,
      name: 'Shop Cầu Lông Q7',
      slug: 'shop-cau-long-q7',
      allowDelivery: true,
      status: ShopStatus.ACTIVE,
    },
    ...overrides,
  }
}

function makeVenueProduct(
  overrides: Partial<VenueProductCartRow> = {},
): VenueProductCartRow {
  return {
    id: 1,
    venueId: 20,
    productId: 100,
    venueStockQty: 8,
    rentalStockQty: 4,
    venueSalePrice: 2_900_000n,
    rentalPricePerSlot: 50_000n,
    isAvailable: true,
    venue: {
      id: 20,
      name: 'Sân Phú Mỹ',
      slug: 'san-phu-my',
      district: 'Quận 7',
      status: VenueStatus.ACTIVE,
    },
    ...overrides,
  }
}

describe('cart.service', () => {
  beforeEach(() => {
    vi.mocked(prisma.$transaction).mockImplementation((async (
      cb: (tx: Prisma.TransactionClient) => Promise<unknown>,
    ) => cb(fakeTx)) as unknown as typeof prisma.$transaction)
  })

  describe('getCart', () => {
    it('ném BadRequestError khi thiếu cả userId lẫn sessionId', async () => {
      await expect(cartService.getCart({})).rejects.toThrow(BadRequestError)
    })

    it('trả giỏ hàng rỗng mà không gọi createCart khi chưa có bản ghi', async () => {
      vi.mocked(cartRepo.findCartBySessionId).mockResolvedValueOnce(null)

      const result = await cartService.getCart({ sessionId: 'sess-empty-00000001' })

      expect(result.cartId).toBe(0)
      expect(result.items).toEqual([])
      expect(cartRepo.createCart).not.toHaveBeenCalled()
    })

    it('enrich đầy đủ thông tin, tính lineTotal BigInt cho cả SALE online và RENTAL tại sân, và gom nhóm theo Shop', async () => {
      const storedItems = [
        { productId: 100, type: OrderItemType.SALE, quantity: 2, rentalSlots: 1 },
        { productId: 100, venueId: 20, type: OrderItemType.RENTAL, quantity: 2, rentalSlots: 3 },
      ]
      vi.mocked(cartRepo.findCartByUserId).mockResolvedValue(
        makeCartRow({ id: 1, userId: 10, items: storedItems }),
      )
      vi.mocked(cartRepo.findProductsForCartByIds).mockResolvedValue([makeProduct()])
      vi.mocked(cartRepo.findVenueProductsForCartKeys).mockResolvedValue([makeVenueProduct()])

      const result = await cartService.getCart({ userId: 10 })

      expect(result.totalItems).toBe(2)
      expect(result.totalQuantity).toBe(4)
      // SALE: 3_000_000 * 2 * 1 = 6_000_000; RENTAL: 50_000 * 2 * 3 = 300_000
      expect(result.grandTotal).toBe(6_300_000n)
      expect(result.shopGroups).toHaveLength(1)
      expect(result.shopGroups[0]).toMatchObject({
        shopId: 5,
        subTotal: 6_300_000n,
        totalQuantity: 4,
      })
      expect(result.items[1]).toMatchObject({
        type: OrderItemType.RENTAL,
        venueName: 'Sân Phú Mỹ',
        unitPrice: 50_000n,
        lineTotal: 300_000n,
        isValid: true,
      })
    })
  })

  describe('addCartItem', () => {
    it('thêm sản phẩm bán online vào giỏ và cộng dồn số lượng khi cùng key', async () => {
      const existingCart = makeCartRow({
        id: 1,
        userId: 10,
        items: [{ productId: 100, type: OrderItemType.SALE, quantity: 2, rentalSlots: 1 }],
      })
      const updatedCart = makeCartRow({
        id: 1,
        userId: 10,
        items: [{ productId: 100, type: OrderItemType.SALE, quantity: 5, rentalSlots: 1 }],
      })

      vi.mocked(cartRepo.findCartByUserId).mockResolvedValue(existingCart)
      vi.mocked(cartRepo.findProductForCartById).mockResolvedValue(makeProduct({ onlineStockQty: 10 }))
      vi.mocked(cartRepo.updateCartItems).mockResolvedValue(updatedCart)
      vi.mocked(cartRepo.findProductsForCartByIds).mockResolvedValue([makeProduct({ onlineStockQty: 10 })])
      vi.mocked(cartRepo.findVenueProductsForCartKeys).mockResolvedValue([])

      const result = await cartService.addCartItem(
        { userId: 10 },
        { productId: 100, type: OrderItemType.SALE, quantity: 3 },
      )

      expect(cartRepo.updateCartItems).toHaveBeenCalledWith(
        1,
        [{ productId: 100, type: OrderItemType.SALE, quantity: 5, rentalSlots: 1 }],
        true,
        fakeTx,
      )
      expect(result.totalQuantity).toBe(5)
    })

    it('chặn thêm sản phẩm vượt tồn kho online', async () => {
      vi.mocked(cartRepo.findCartByUserId).mockResolvedValue(makeCartRow())
      vi.mocked(cartRepo.findProductForCartById).mockResolvedValue(makeProduct({ onlineStockQty: 2 }))

      await expect(
        cartService.addCartItem(
          { userId: 10 },
          { productId: 100, type: OrderItemType.SALE, quantity: 3 },
        ),
      ).rejects.toThrow(BadRequestError)
    })

    it('chặn thuê sản phẩm SALE_ONLY và chặn mua sản phẩm RENTAL_ONLY', async () => {
      vi.mocked(cartRepo.findCartByUserId).mockResolvedValue(makeCartRow())

      vi.mocked(cartRepo.findProductForCartById).mockResolvedValueOnce(
        makeProduct({ businessType: ProductBusinessType.SALE_ONLY }),
      )
      await expect(
        cartService.addCartItem(
          { userId: 10 },
          { productId: 100, venueId: 20, type: OrderItemType.RENTAL, quantity: 1, rentalSlots: 2 },
        ),
      ).rejects.toThrow(BadRequestError)

      vi.mocked(cartRepo.findProductForCartById).mockResolvedValueOnce(
        makeProduct({ businessType: ProductBusinessType.RENTAL_ONLY, isSellOnline: false }),
      )
      await expect(
        cartService.addCartItem(
          { userId: 10 },
          { productId: 100, venueId: 20, type: OrderItemType.SALE, quantity: 1 },
        ),
      ).rejects.toThrow(BadRequestError)
    })

    it('thêm đồ thuê tại sân thành công khi đủ rentalStockQty và có rentalPricePerSlot', async () => {
      const updatedCart = makeCartRow({
        items: [
          { productId: 100, venueId: 20, type: OrderItemType.RENTAL, quantity: 2, rentalSlots: 2 },
        ],
      })
      vi.mocked(cartRepo.findCartByUserId).mockResolvedValue(makeCartRow())
      vi.mocked(cartRepo.findProductForCartById).mockResolvedValue(makeProduct())
      vi.mocked(cartRepo.findVenueProductForCart).mockResolvedValue(makeVenueProduct())
      vi.mocked(cartRepo.updateCartItems).mockResolvedValue(updatedCart)
      vi.mocked(cartRepo.findProductsForCartByIds).mockResolvedValue([makeProduct()])
      vi.mocked(cartRepo.findVenueProductsForCartKeys).mockResolvedValue([makeVenueProduct()])

      const result = await cartService.addCartItem(
        { userId: 10 },
        { productId: 100, venueId: 20, type: OrderItemType.RENTAL, quantity: 2, rentalSlots: 2 },
      )

      expect(result.grandTotal).toBe(200_000n)
    })
  })

  describe('updateCartItem & removeCartItem', () => {
    it('xóa mục khỏi giỏ khi cập nhật quantity = 0', async () => {
      const existing = makeCartRow({
        items: [{ productId: 100, type: OrderItemType.SALE, quantity: 2, rentalSlots: 1 }],
      })
      vi.mocked(cartRepo.findCartByUserId).mockResolvedValue(existing)
      vi.mocked(cartRepo.updateCartItems).mockResolvedValue(makeCartRow({ items: [] }))

      const result = await cartService.updateCartItem(
        { userId: 10 },
        { productId: 100, type: OrderItemType.SALE, quantity: 0 },
      )

      expect(cartRepo.updateCartItems).toHaveBeenCalledWith(1, [], true, fakeTx)
      expect(result.items).toEqual([])
    })

    it('ném NotFoundError khi sửa hoặc xóa mục không tồn tại trong giỏ', async () => {
      vi.mocked(cartRepo.findCartByUserId).mockResolvedValue(makeCartRow({ items: [] }))

      await expect(
        cartService.removeCartItem(
          { userId: 10 },
          { productId: 999, type: OrderItemType.SALE },
        ),
      ).rejects.toThrow(NotFoundError)
    })
  })

  describe('mergeGuestCart', () => {
    it('ném BadRequestError nếu không có sessionId hoặc sessionId sai định dạng', async () => {
      await expect(cartService.mergeGuestCart(10, undefined)).rejects.toThrow(BadRequestError)
      await expect(cartService.mergeGuestCart(10, 'short')).rejects.toThrow(BadRequestError)
      await expect(cartService.mergeGuestCart(10, 'bad!session@id#12345')).rejects.toThrow(
        BadRequestError,
      )
    })

    it('gộp item từ giỏ Guest vào giỏ User, chặn trần MAX_ITEM_QUANTITY và xóa giỏ Guest', async () => {
      const guestCart = makeCartRow({
        id: 2,
        userId: null,
        sessionId: 'sess-guest-00000001',
        items: [
          { productId: 100, type: OrderItemType.SALE, quantity: 40, rentalSlots: 1 },
          { productId: 200, type: OrderItemType.SALE, quantity: 2, rentalSlots: 1 },
        ],
      })
      const userCart = makeCartRow({
        id: 1,
        userId: 10,
        items: [{ productId: 100, type: OrderItemType.SALE, quantity: 20, rentalSlots: 1 }],
      })
      const mergedCart = makeCartRow({
        id: 1,
        userId: 10,
        items: [
          { productId: 100, type: OrderItemType.SALE, quantity: 50, rentalSlots: 1 },
          { productId: 200, type: OrderItemType.SALE, quantity: 2, rentalSlots: 1 },
        ],
      })

      vi.mocked(cartRepo.findCartBySessionId).mockResolvedValue(guestCart)
      vi.mocked(cartRepo.findCartByUserId).mockResolvedValue(userCart)
      vi.mocked(cartRepo.updateCartItems).mockResolvedValue(mergedCart)
      vi.mocked(cartRepo.deleteCartById).mockResolvedValue({ count: 1 })
      vi.mocked(cartRepo.findProductsForCartByIds).mockResolvedValue([makeProduct()])
      vi.mocked(cartRepo.findVenueProductsForCartKeys).mockResolvedValue([])

      await cartService.mergeGuestCart(10, 'sess-guest-00000001')

      expect(cartRepo.updateCartItems).toHaveBeenCalledWith(
        1,
        [
          { productId: 100, type: OrderItemType.SALE, quantity: 50, rentalSlots: 1 },
          { productId: 200, type: OrderItemType.SALE, quantity: 2, rentalSlots: 1 },
        ],
        true,
        fakeTx,
      )
      expect(cartRepo.deleteCartById).toHaveBeenCalledWith(2, fakeTx)
    })
  })

  describe('cross-module hooks (order & abandoned cart queue)', () => {
    it('removeItemsFromUserCartInTx chỉ xóa đúng item đã mua và giữ lại các item khác', async () => {
      vi.mocked(cartRepo.findCartByUserId).mockResolvedValue(
        makeCartRow({
          id: 1,
          userId: 10,
          items: [
            { productId: 100, type: OrderItemType.SALE, quantity: 2, rentalSlots: 1 },
            { productId: 200, venueId: 20, type: OrderItemType.RENTAL, quantity: 1, rentalSlots: 2 },
          ],
        }),
      )
      vi.mocked(cartRepo.updateCartItems).mockResolvedValue(makeCartRow())

      await cartService.removeItemsFromUserCartInTx(fakeTx, 10, [
        { productId: 100, venueId: null, type: OrderItemType.SALE },
      ])

      expect(cartRepo.updateCartItems).toHaveBeenCalledWith(
        1,
        [{ productId: 200, venueId: 20, type: OrderItemType.RENTAL, quantity: 1, rentalSlots: 2 }],
        true,
        fakeTx,
      )
    })

    it('idempotent khi request đồng thời đã xóa giỏ Guest trước khi lấy row lock', async () => {
      const userCart = makeCartRow({
        id: 1,
        userId: 10,
        items: [{ productId: 100, type: OrderItemType.SALE, quantity: 1, rentalSlots: 1 }],
      })
      const guestCart = makeCartRow({
        id: 2,
        userId: null,
        sessionId: 'sess-guest-00000001',
        items: [{ productId: 100, type: OrderItemType.SALE, quantity: 3, rentalSlots: 1 }],
      })

      vi.mocked(cartRepo.findCartBySessionId).mockResolvedValue(guestCart)
      vi.mocked(cartRepo.findCartByUserId).mockResolvedValue(userCart)
      vi.mocked(cartRepo.lockAndRefreshCart)
        .mockResolvedValueOnce(userCart)
        .mockResolvedValueOnce(null)
      vi.mocked(cartRepo.findProductsForCartByIds).mockResolvedValue([makeProduct()])
      vi.mocked(cartRepo.findVenueProductsForCartKeys).mockResolvedValue([])

      const result = await cartService.mergeGuestCart(10, 'sess-guest-00000001')

      expect(cartRepo.lockAndRefreshCart).toHaveBeenNthCalledWith(1, 1, fakeTx)
      expect(cartRepo.lockAndRefreshCart).toHaveBeenNthCalledWith(2, 2, fakeTx)
      expect(cartRepo.updateCartItems).not.toHaveBeenCalled()
      expect(cartRepo.deleteCartById).not.toHaveBeenCalled()
      expect(result.items).toHaveLength(1)
      expect(result.items[0].quantity).toBe(1)
    })

    it('findAbandonedCartsForReminder lọc bỏ giỏ rỗng, bỏ qua user tắt abandonedCartEmail và cộng đúng tổng số lượng sản phẩm', async () => {
      vi.mocked(cartRepo.findAbandonedCartsBefore).mockResolvedValue([
        {
          id: 1,
          userId: 10,
          sessionId: null,
          items: [
            { productId: 100, type: OrderItemType.SALE, quantity: 2, rentalSlots: 1 },
            { productId: 101, type: OrderItemType.SALE, quantity: 3, rentalSlots: 1 },
          ],
          abandonedReminderSentAt: null,
          updatedAt: new Date('2026-12-14T08:00:00.000Z'),
          user: {
            id: 10,
            email: 'a@example.com',
            fullName: 'Nguyễn Văn A',
            privacyPreferences: {},
          },
        },
        {
          id: 2,
          userId: 11,
          sessionId: null,
          items: [],
          abandonedReminderSentAt: null,
          updatedAt: new Date('2026-12-14T08:00:00.000Z'),
          user: {
            id: 11,
            email: 'b@example.com',
            fullName: 'Trần Văn B',
            privacyPreferences: {},
          },
        },
        {
          id: 3,
          userId: 12,
          sessionId: null,
          items: [
            { productId: 100, type: OrderItemType.SALE, quantity: 1, rentalSlots: 1 },
          ],
          abandonedReminderSentAt: null,
          updatedAt: new Date('2026-12-14T08:00:00.000Z'),
          user: {
            id: 12,
            email: 'c@example.com',
            fullName: 'Lê Văn C',
            privacyPreferences: { abandonedCartEmail: false },
          },
        },
      ])

      const result = await cartService.findAbandonedCartsForReminder(60)

      expect(result).toEqual([
        {
          cartId: 1,
          userId: 10,
          email: 'a@example.com',
          fullName: 'Nguyễn Văn A',
          itemCount: 5,
        },
      ])
    })

    it('clearCart làm rỗng giỏ hàng và markAbandonedReminderSent cập nhật timestamp', async () => {
      const existing = makeCartRow({
        id: 1,
        userId: 10,
        items: [{ productId: 100, type: OrderItemType.SALE, quantity: 2, rentalSlots: 1 }],
      })
      vi.mocked(cartRepo.findCartByUserId).mockResolvedValueOnce(existing)
      vi.mocked(cartRepo.updateCartItems).mockResolvedValueOnce(makeCartRow({ id: 1, items: [] }))

      const cleared = await cartService.clearCart({ userId: 10 })
      expect(cartRepo.updateCartItems).toHaveBeenCalledWith(1, [], true, fakeTx)
      expect(cleared.items).toEqual([])

      const sentAt = new Date('2026-12-15T10:00:00.000Z')
      vi.mocked(cartRepo.markAbandonedReminderSent).mockResolvedValueOnce({
        id: 1,
        abandonedReminderSentAt: sentAt,
      })
      const marked = await cartService.markAbandonedReminderSent(1)
      expect(cartRepo.markAbandonedReminderSent).toHaveBeenCalledWith(1, expect.any(Date))
      expect(marked).toEqual({ id: 1, abandonedReminderSentAt: sentAt })
    })

    it('cleanupStaleGuestCarts gọi deleteStaleGuestCartsBefore với mốc thời gian đúng retentionDays', async () => {
      const now = new Date('2026-12-28T10:00:00.000Z')
      vi.mocked(cartRepo.deleteStaleGuestCartsBefore).mockResolvedValueOnce(7)

      const deleted = await cartService.cleanupStaleGuestCarts(14, now)

      expect(cartRepo.deleteStaleGuestCartsBefore).toHaveBeenCalledWith(
        new Date('2026-12-14T10:00:00.000Z'),
      )
      expect(deleted).toBe(7)
    })
  })
})
