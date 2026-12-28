import {
  OrderItemType,
  Prisma,
  ProductBusinessType,
  ProductStatus,
  ShopStatus,
  VenueStatus,
} from '@/generated/prisma/client'
import { prisma } from '@/database/prisma'
import { CART_CONSTANTS } from '@/common/constants'
import { BadRequestError, NotFoundError } from '@/common/errors'
import { normalizePrivacyPreferences } from '@/modules/identity/user/user.schema'
import * as cartRepo from './cart.repo'
import type {
  AddCartItemBodyInput,
  CartItemKeyInput,
  UpdateCartItemBodyInput,
} from './cart.schema'

type DbClient = Prisma.TransactionClient | typeof prisma

export interface CartOwnerContext {
  userId?: number
  sessionId?: string
}

export interface StoredCartItem {
  productId: number
  venueId?: number
  type: OrderItemType
  quantity: number
  rentalSlots: number
}

export interface EnrichedCartItem extends StoredCartItem {
  shopId: number
  shopName: string
  shopSlug: string
  productName: string
  productSlug: string
  thumbnailUrl: string
  specs: string | null
  venueName: string | null
  unitPrice: bigint
  lineTotal: bigint
  availableStock: number
  isValid: boolean
  invalidReason: string | null
}

export interface CartShopGroup {
  shopId: number
  shopName: string
  shopSlug: string
  allowDelivery: boolean
  items: EnrichedCartItem[]
  subTotal: bigint
  totalQuantity: number
}

export interface CartViewResponse {
  cartId: number
  items: EnrichedCartItem[]
  shopGroups: CartShopGroup[]
  totalItems: number
  totalQuantity: number
  grandTotal: bigint
  updatedAt: Date
}

function buildItemKey(item: {
  productId: number
  venueId?: number | null
  type: OrderItemType
}): string {
  return `${item.productId}:${item.venueId ?? 'ONLINE'}:${item.type}`
}

export function parseStoredCartItems(raw: Prisma.JsonValue): StoredCartItem[] {
  if (!Array.isArray(raw)) {
    return []
  }

  const parsed: StoredCartItem[] = []
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
      continue
    }
    const obj = entry as Record<string, unknown>
    const productId = Number(obj.productId)
    const quantity = Number(obj.quantity)
    const type = obj.type === OrderItemType.RENTAL ? OrderItemType.RENTAL : OrderItemType.SALE
    const venueId =
      obj.venueId !== undefined && obj.venueId !== null ? Number(obj.venueId) : undefined
    const rentalSlots =
      type === OrderItemType.RENTAL
        ? Math.max(1, Number.isInteger(Number(obj.rentalSlots)) ? Number(obj.rentalSlots) : 1)
        : 1

    if (!Number.isInteger(productId) || productId <= 0) continue
    if (!Number.isInteger(quantity) || quantity <= 0) continue
    if (venueId !== undefined && (!Number.isInteger(venueId) || venueId <= 0)) continue
    if (type === OrderItemType.RENTAL && venueId === undefined) continue

    parsed.push({
      productId,
      ...(venueId !== undefined ? { venueId } : {}),
      type,
      quantity,
      rentalSlots,
    })
  }

  return parsed
}

function serializeCartItems(items: StoredCartItem[]): Prisma.InputJsonArray {
  return items.map((item) => ({
    productId: item.productId,
    ...(item.venueId !== undefined ? { venueId: item.venueId } : {}),
    type: item.type,
    quantity: item.quantity,
    rentalSlots: item.type === OrderItemType.RENTAL ? item.rentalSlots : 1,
  }))
}

const GUEST_SESSION_ID_REGEX = /^[A-Za-z0-9_-]{16,120}$/
export const GUEST_CART_RETENTION_DAYS = 14

function assertValidSessionId(sessionId: string): void {
  if (!GUEST_SESSION_ID_REGEX.test(sessionId)) {
    throw new BadRequestError(
      'Header x-session-id không hợp lệ (cần 16-120 ký tự chữ, số, - hoặc _)',
    )
  }
}

function assertCartOwner(owner: CartOwnerContext): void {
  if (!owner.userId && !owner.sessionId) {
    throw new BadRequestError('Cần đăng nhập hoặc cung cấp header x-session-id để sử dụng giỏ hàng')
  }
  if (!owner.userId && owner.sessionId) {
    assertValidSessionId(owner.sessionId)
  }
}

async function resolveOrCreateCart(owner: CartOwnerContext, db: DbClient) {
  assertCartOwner(owner)

  if (owner.userId && owner.sessionId && GUEST_SESSION_ID_REGEX.test(owner.sessionId)) {
    return mergeGuestCartRecords(owner.userId, owner.sessionId, db)
  }

  if (owner.userId) {
    const existing = await cartRepo.findCartByUserId(owner.userId, db)
    return existing ?? cartRepo.createCart({ userId: owner.userId }, db)
  }

  const existing = await cartRepo.findCartBySessionId(owner.sessionId!, db)
  return existing ?? cartRepo.createCart({ sessionId: owner.sessionId! }, db)
}

async function mergeGuestCartRecords(
  userId: number,
  sessionId: string,
  db: DbClient,
) {
  const [guestCart, existingUserCart] = await Promise.all([
    cartRepo.findCartBySessionId(sessionId, db),
    cartRepo.findCartByUserId(userId, db),
  ])

  const initialUserCart = existingUserCart ?? (await cartRepo.createCart({ userId }, db))

  if (!guestCart || guestCart.id === initialUserCart.id) {
    return initialUserCart
  }

  // Khóa hàng tuần tự để tránh Lost Update / Race Condition khi gộp giỏ đồng thời
  const userCart =
    (await cartRepo.lockAndRefreshCart(initialUserCart.id, db as Prisma.TransactionClient)) ??
    initialUserCart
  const lockedGuestCart = await cartRepo.lockAndRefreshCart(
    guestCart.id,
    db as Prisma.TransactionClient,
  )
  const effectiveGuestCart = lockedGuestCart === undefined ? guestCart : lockedGuestCart
  if (!effectiveGuestCart) {
    return userCart
  }

  const guestItems = parseStoredCartItems(effectiveGuestCart.items)
  if (guestItems.length === 0) {
    await cartRepo.deleteCartById(effectiveGuestCart.id, db)
    return userCart
  }

  const userItems = parseStoredCartItems(userCart.items)
  const mergedMap = new Map<string, StoredCartItem>()

  for (const item of userItems) {
    mergedMap.set(buildItemKey(item), { ...item })
  }

  for (const guestItem of guestItems) {
    const key = buildItemKey(guestItem)
    const existing = mergedMap.get(key)
    if (existing) {
      existing.quantity = Math.min(
        CART_CONSTANTS.MAX_ITEM_QUANTITY,
        existing.quantity + guestItem.quantity,
      )
      if (guestItem.type === OrderItemType.RENTAL) {
        existing.rentalSlots = Math.max(existing.rentalSlots, guestItem.rentalSlots)
      }
    } else {
      mergedMap.set(key, { ...guestItem })
    }
  }

  const updated = await cartRepo.updateCartItems(
    userCart.id,
    serializeCartItems(Array.from(mergedMap.values())),
    true,
    db,
  )
  await cartRepo.deleteCartById(effectiveGuestCart.id, db)

  return updated
}

async function assertItemStockAndEligibility(
  params: {
    productId: number
    venueId?: number
    type: OrderItemType
    quantity: number
  },
  db: DbClient,
): Promise<void> {
  const product = await cartRepo.findProductForCartById(params.productId, db)
  if (!product || product.status !== ProductStatus.ACTIVE || product.shop.status !== ShopStatus.ACTIVE) {
    throw new NotFoundError('Sản phẩm không tồn tại hoặc hiện không còn mở bán')
  }

  if (params.type === OrderItemType.RENTAL) {
    if (!params.venueId) {
      throw new BadRequestError('Thuê dụng cụ bắt buộc phải chỉ định cụm sân (venueId)')
    }
    if (product.businessType === ProductBusinessType.SALE_ONLY) {
      throw new BadRequestError('Sản phẩm này chỉ bán, không hỗ trợ cho thuê')
    }

    const venueProduct = await cartRepo.findVenueProductForCart(
      params.venueId,
      params.productId,
      db,
    )
    if (!venueProduct || !venueProduct.isAvailable || venueProduct.venue.status !== VenueStatus.ACTIVE) {
      throw new NotFoundError('Dụng cụ này hiện không có sẵn để cho thuê tại sân đã chọn')
    }
    if (venueProduct.rentalPricePerSlot === null || venueProduct.rentalPricePerSlot <= 0n) {
      throw new BadRequestError('Dụng cụ này chưa được cấu hình giá thuê tại sân')
    }
    if (params.quantity > venueProduct.rentalStockQty) {
      throw new BadRequestError(
        `Số lượng thuê vượt quá tồn kho hiện có tại sân (${venueProduct.rentalStockQty})`,
      )
    }
    return
  }

  // type === SALE
  if (product.businessType === ProductBusinessType.RENTAL_ONLY) {
    throw new BadRequestError('Sản phẩm này chỉ cho thuê, không hỗ trợ bán lẻ')
  }

  if (params.venueId !== undefined) {
    const venueProduct = await cartRepo.findVenueProductForCart(
      params.venueId,
      params.productId,
      db,
    )
    if (!venueProduct || !venueProduct.isAvailable || venueProduct.venue.status !== VenueStatus.ACTIVE) {
      throw new NotFoundError('Sản phẩm này hiện không bán tại cụm sân đã chọn')
    }
    const effectivePrice = venueProduct.venueSalePrice ?? product.salePrice
    if (effectivePrice <= 0n) {
      throw new BadRequestError('Sản phẩm chưa có giá bán hợp lệ tại sân')
    }
    if (params.quantity > venueProduct.venueStockQty) {
      throw new BadRequestError(
        `Số lượng yêu cầu vượt quá tồn kho tại sân (${venueProduct.venueStockQty})`,
      )
    }
    return
  }

  // Mua online giao tận nhà
  if (!product.isSellOnline) {
    throw new BadRequestError('Sản phẩm này chỉ bán trực tiếp tại sân, không bán giao tận nhà')
  }
  if (!product.shop.allowDelivery) {
    throw new BadRequestError('Cửa hàng này hiện chưa hỗ trợ giao hàng tận nhà')
  }
  if (product.salePrice <= 0n) {
    throw new BadRequestError('Sản phẩm chưa có giá bán online hợp lệ')
  }
  if (params.quantity > product.onlineStockQty) {
    throw new BadRequestError(
      `Số lượng yêu cầu vượt quá tồn kho online hiện có (${product.onlineStockQty})`,
    )
  }
}

async function buildCartView(
  cart: { id: number; items: Prisma.JsonValue; updatedAt: Date },
  db: DbClient,
): Promise<CartViewResponse> {
  const storedItems = parseStoredCartItems(cart.items)
  if (storedItems.length === 0) {
    return {
      cartId: cart.id,
      items: [],
      shopGroups: [],
      totalItems: 0,
      totalQuantity: 0,
      grandTotal: 0n,
      updatedAt: cart.updatedAt,
    }
  }

  const uniqueProductIds = Array.from(new Set(storedItems.map((item) => item.productId)))
  const venueKeys = storedItems
    .filter((item): item is StoredCartItem & { venueId: number } => item.venueId !== undefined)
    .map((item) => ({ venueId: item.venueId, productId: item.productId }))

  const [products, venueProducts] = await Promise.all([
    cartRepo.findProductsForCartByIds(uniqueProductIds, db),
    cartRepo.findVenueProductsForCartKeys(venueKeys, db),
  ])

  const productMap = new Map(products.map((p) => [p.id, p]))
  const venueProductMap = new Map(
    venueProducts.map((vp) => [`${vp.venueId}:${vp.productId}`, vp]),
  )

  const enrichedItems: EnrichedCartItem[] = []
  const shopGroupMap = new Map<number, CartShopGroup>()

  for (const item of storedItems) {
    const product = productMap.get(item.productId)
    if (!product) {
      continue
    }

    const vp =
      item.venueId !== undefined
        ? venueProductMap.get(`${item.venueId}:${item.productId}`)
        : undefined

    let unitPrice = 0n
    let availableStock = 0
    let invalidReason: string | null = null

    if (product.status !== ProductStatus.ACTIVE || product.shop.status !== ShopStatus.ACTIVE) {
      invalidReason = 'Sản phẩm hoặc cửa hàng hiện đang tạm ngưng hoạt động'
    } else if (item.type === OrderItemType.RENTAL) {
      if (product.businessType === ProductBusinessType.SALE_ONLY) {
        invalidReason = 'Sản phẩm này chỉ bán, không hỗ trợ cho thuê'
      } else if (
        !vp ||
        !vp.isAvailable ||
        vp.venue.status !== VenueStatus.ACTIVE ||
        vp.rentalPricePerSlot === null ||
        vp.rentalPricePerSlot <= 0n
      ) {
        invalidReason = 'Dụng cụ không còn sẵn sàng cho thuê tại sân'
      } else {
        unitPrice = vp.rentalPricePerSlot
        availableStock = vp.rentalStockQty
        if (item.quantity > availableStock) {
          invalidReason = `Chỉ còn ${availableStock} sản phẩm cho thuê tại sân`
        }
      }
    } else if (product.businessType === ProductBusinessType.RENTAL_ONLY) {
      invalidReason = 'Sản phẩm này chỉ cho thuê, không hỗ trợ bán lẻ'
    } else if (item.venueId !== undefined) {
      if (!vp || !vp.isAvailable || vp.venue.status !== VenueStatus.ACTIVE) {
        invalidReason = 'Sản phẩm không còn bán tại cụm sân này'
      } else {
        unitPrice = vp.venueSalePrice ?? product.salePrice
        availableStock = vp.venueStockQty
        if (unitPrice <= 0n) {
          invalidReason = 'Sản phẩm chưa có giá bán hợp lệ tại sân'
        } else if (item.quantity > availableStock) {
          invalidReason = `Chỉ còn ${availableStock} sản phẩm tại sân`
        }
      }
    } else {
      if (!product.isSellOnline || !product.shop.allowDelivery || product.salePrice <= 0n) {
        invalidReason = 'Sản phẩm không hỗ trợ giao hàng tận nhà hoặc chưa có giá hợp lệ'
      } else {
        unitPrice = product.salePrice
        availableStock = product.onlineStockQty
        if (item.quantity > availableStock) {
          invalidReason = `Chỉ còn ${availableStock} sản phẩm trong kho online`
        }
      }
    }

    const slots = item.type === OrderItemType.RENTAL ? item.rentalSlots : 1
    const lineTotal = unitPrice * BigInt(item.quantity) * BigInt(slots)

    const enriched: EnrichedCartItem = {
      ...item,
      rentalSlots: slots,
      shopId: product.shop.id,
      shopName: product.shop.name,
      shopSlug: product.shop.slug,
      productName: product.name,
      productSlug: product.slug,
      thumbnailUrl: product.thumbnailUrl,
      specs: product.specs,
      venueName: vp?.venue.name ?? null,
      unitPrice,
      lineTotal,
      availableStock,
      isValid: invalidReason === null,
      invalidReason,
    }

    enrichedItems.push(enriched)

    let group = shopGroupMap.get(product.shop.id)
    if (!group) {
      group = {
        shopId: product.shop.id,
        shopName: product.shop.name,
        shopSlug: product.shop.slug,
        allowDelivery: product.shop.allowDelivery,
        items: [],
        subTotal: 0n,
        totalQuantity: 0,
      }
      shopGroupMap.set(product.shop.id, group)
    }

    group.items.push(enriched)
    group.subTotal += lineTotal
    group.totalQuantity += item.quantity
  }

  let totalQuantity = 0
  let grandTotal = 0n
  for (const item of enrichedItems) {
    totalQuantity += item.quantity
    grandTotal += item.lineTotal
  }

  return {
    cartId: cart.id,
    items: enrichedItems,
    shopGroups: Array.from(shopGroupMap.values()),
    totalItems: enrichedItems.length,
    totalQuantity,
    grandTotal,
    updatedAt: cart.updatedAt,
  }
}

function buildEmptyCartView(): CartViewResponse {
  return {
    cartId: 0,
    items: [],
    shopGroups: [],
    totalItems: 0,
    totalQuantity: 0,
    grandTotal: 0n,
    updatedAt: new Date(),
  }
}

export async function getCart(owner: CartOwnerContext): Promise<CartViewResponse> {
  assertCartOwner(owner)
  return prisma.$transaction(async (tx) => {
    let cart = null
    if (owner.userId) {
      if (owner.sessionId && GUEST_SESSION_ID_REGEX.test(owner.sessionId)) {
        const guestCart = await cartRepo.findCartBySessionId(owner.sessionId, tx)
        if (guestCart) {
          cart = await mergeGuestCartRecords(owner.userId, owner.sessionId, tx)
        }
      }
      if (!cart) {
        cart = await cartRepo.findCartByUserId(owner.userId, tx)
      }
    } else if (owner.sessionId) {
      cart = await cartRepo.findCartBySessionId(owner.sessionId, tx)
    }
    if (!cart) {
      return buildEmptyCartView()
    }
    return buildCartView(cart, tx)
  })
}

export async function addCartItem(
  owner: CartOwnerContext,
  input: AddCartItemBodyInput,
): Promise<CartViewResponse> {
  return prisma.$transaction(async (tx) => {
    const resolved = await resolveOrCreateCart(owner, tx)
    const cart = (await cartRepo.lockAndRefreshCart(resolved.id, tx)) ?? resolved
    const currentItems = parseStoredCartItems(cart.items)

    const venueId = input.venueId ?? undefined
    const targetKey = buildItemKey({
      productId: input.productId,
      venueId,
      type: input.type,
    })

    const existingIndex = currentItems.findIndex(
      (item) => buildItemKey(item) === targetKey,
    )
    const nextQuantity =
      existingIndex >= 0
        ? currentItems[existingIndex].quantity + input.quantity
        : input.quantity

    if (nextQuantity > CART_CONSTANTS.MAX_ITEM_QUANTITY) {
      throw new BadRequestError(
        `Số lượng tối đa cho mỗi mục trong giỏ hàng là ${CART_CONSTANTS.MAX_ITEM_QUANTITY}`,
      )
    }

    await assertItemStockAndEligibility(
      {
        productId: input.productId,
        venueId,
        type: input.type,
        quantity: nextQuantity,
      },
      tx,
    )

    const nextRentalSlots =
      input.type === OrderItemType.RENTAL
        ? (input.rentalSlots ??
          (existingIndex >= 0 ? currentItems[existingIndex].rentalSlots : 1))
        : 1

    if (existingIndex >= 0) {
      currentItems[existingIndex] = {
        ...currentItems[existingIndex],
        quantity: nextQuantity,
        rentalSlots: nextRentalSlots,
      }
    } else {
      currentItems.push({
        productId: input.productId,
        ...(venueId !== undefined ? { venueId } : {}),
        type: input.type,
        quantity: nextQuantity,
        rentalSlots: nextRentalSlots,
      })
    }

    const updatedCart = await cartRepo.updateCartItems(
      cart.id,
      serializeCartItems(currentItems),
      true,
      tx,
    )
    return buildCartView(updatedCart, tx)
  })
}

export async function updateCartItem(
  owner: CartOwnerContext,
  input: UpdateCartItemBodyInput,
): Promise<CartViewResponse> {
  return prisma.$transaction(async (tx) => {
    const resolved = await resolveOrCreateCart(owner, tx)
    const cart = (await cartRepo.lockAndRefreshCart(resolved.id, tx)) ?? resolved
    const currentItems = parseStoredCartItems(cart.items)

    const venueId = input.venueId ?? undefined
    const targetKey = buildItemKey({
      productId: input.productId,
      venueId,
      type: input.type,
    })

    const existingIndex = currentItems.findIndex(
      (item) => buildItemKey(item) === targetKey,
    )
    if (existingIndex === -1) {
      throw new NotFoundError('Sản phẩm không tồn tại trong giỏ hàng')
    }

    if (input.quantity === 0) {
      currentItems.splice(existingIndex, 1)
    } else {
      await assertItemStockAndEligibility(
        {
          productId: input.productId,
          venueId,
          type: input.type,
          quantity: input.quantity,
        },
        tx,
      )

      currentItems[existingIndex] = {
        ...currentItems[existingIndex],
        quantity: input.quantity,
        rentalSlots:
          input.type === OrderItemType.RENTAL
            ? (input.rentalSlots ?? currentItems[existingIndex].rentalSlots)
            : 1,
      }
    }

    const updatedCart = await cartRepo.updateCartItems(
      cart.id,
      serializeCartItems(currentItems),
      true,
      tx,
    )
    return buildCartView(updatedCart, tx)
  })
}

export async function removeCartItem(
  owner: CartOwnerContext,
  keyInput: CartItemKeyInput,
): Promise<CartViewResponse> {
  return prisma.$transaction(async (tx) => {
    const resolved = await resolveOrCreateCart(owner, tx)
    const cart = (await cartRepo.lockAndRefreshCart(resolved.id, tx)) ?? resolved
    const currentItems = parseStoredCartItems(cart.items)

    const targetKey = buildItemKey({
      productId: keyInput.productId,
      venueId: keyInput.venueId ?? undefined,
      type: keyInput.type,
    })

    const nextItems = currentItems.filter((item) => buildItemKey(item) !== targetKey)
    if (nextItems.length === currentItems.length) {
      throw new NotFoundError('Sản phẩm không tồn tại trong giỏ hàng')
    }

    const updatedCart = await cartRepo.updateCartItems(
      cart.id,
      serializeCartItems(nextItems),
      true,
      tx,
    )
    return buildCartView(updatedCart, tx)
  })
}

export async function clearCart(owner: CartOwnerContext): Promise<CartViewResponse> {
  assertCartOwner(owner)
  return prisma.$transaction(async (tx) => {
    const existing = owner.userId
      ? await cartRepo.findCartByUserId(owner.userId, tx)
      : await cartRepo.findCartBySessionId(owner.sessionId!, tx)
    if (!existing) {
      return buildEmptyCartView()
    }
    const cart = (await cartRepo.lockAndRefreshCart(existing.id, tx)) ?? existing
    const updatedCart = await cartRepo.updateCartItems(cart.id, [], true, tx)
    return buildCartView(updatedCart, tx)
  })
}

export async function mergeGuestCart(
  userId: number,
  sessionId?: string,
): Promise<CartViewResponse> {
  if (!sessionId) {
    throw new BadRequestError('Thiếu header x-session-id để thực hiện gộp giỏ hàng')
  }
  assertValidSessionId(sessionId)

  return prisma.$transaction(async (tx) => {
    const mergedCart = await mergeGuestCartRecords(userId, sessionId, tx)
    return buildCartView(mergedCart, tx)
  })
}

/**
 * Cross-module hook (gọi từ marketplace/order sau khi tạo Order từ giỏ hàng):
 * Xóa đúng các item đã checkout (theo shop vừa đặt), giữ nguyên item của các shop khác.
 */
export async function removeItemsFromUserCartInTx(
  tx: Prisma.TransactionClient,
  userId: number,
  purchasedItems: Array<{ productId: number; venueId?: number | null; type: OrderItemType }>,
): Promise<void> {
  if (purchasedItems.length === 0) {
    return
  }

  const existing = await cartRepo.findCartByUserId(userId, tx)
  if (!existing) {
    return
  }

  const cart = (await cartRepo.lockAndRefreshCart(existing.id, tx)) ?? existing
  const keysToRemove = new Set(purchasedItems.map((item) => buildItemKey(item)))
  const remainingItems = parseStoredCartItems(cart.items).filter(
    (item) => !keysToRemove.has(buildItemKey(item)),
  )

  await cartRepo.updateCartItems(
    cart.id,
    serializeCartItems(remainingItems),
    true,
    tx,
  )
}

/**
 * Cross-module hook (gọi từ queues/cart-abandoned.queue.ts):
 * Lấy danh sách giỏ hàng đã bỏ quên quá ngưỡng thời gian và có ít nhất 1 sản phẩm.
 */
export async function findAbandonedCartsForReminder(
  thresholdMinutes: number = CART_CONSTANTS.ABANDONED_THRESHOLD_MINUTES,
  cutoffDateOverride?: Date,
) {
  const cutoffDate =
    cutoffDateOverride ?? new Date(Date.now() - thresholdMinutes * 60 * 1000)
  const carts = await cartRepo.findAbandonedCartsBefore(cutoffDate)

  return carts
    .map((cart) => {
      if (!cart.user) return null
      const prefs = normalizePrivacyPreferences(cart.user.privacyPreferences)
      if (!prefs.abandonedCartEmail) return null
      const items = parseStoredCartItems(cart.items)
      if (items.length === 0) return null
      const totalQuantity = items.reduce((sum, item) => sum + item.quantity, 0)
      return {
        cartId: cart.id,
        userId: cart.user.id,
        email: cart.user.email,
        fullName: cart.user.fullName,
        itemCount: totalQuantity,
      }
    })
    .filter((entry): entry is NonNullable<typeof entry> => entry !== null)
}

export async function markAbandonedReminderSent(cartId: number) {
  return cartRepo.markAbandonedReminderSent(cartId, new Date())
}

export async function claimAbandonedCartReminder(
  cartId: number,
  cutoffDate: Date,
  sentAt: Date = new Date(),
): Promise<boolean> {
  const count = await cartRepo.claimAbandonedReminder(cartId, cutoffDate, sentAt)
  return count === 1
}

export async function revertAbandonedCartReminder(
  cartId: number,
  claimedAt: Date,
): Promise<void> {
  await cartRepo.revertAbandonedReminderClaim(cartId, claimedAt)
}

export async function cleanupStaleGuestCarts(
  retentionDays: number = GUEST_CART_RETENTION_DAYS,
  now: Date = new Date(),
): Promise<number> {
  const cutoffDate = new Date(now.getTime() - retentionDays * 24 * 60 * 60 * 1000)
  return cartRepo.deleteStaleGuestCartsBefore(cutoffDate)
}
