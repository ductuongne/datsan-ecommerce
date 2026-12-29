import type { SportType } from './booking'

export type ShopStatus = 'PENDING' | 'ACTIVE' | 'SUSPENDED'

export type ProductBusinessType = 'SALE_ONLY' | 'RENTAL_ONLY' | 'BOTH'

export type ProductStatus = 'ACTIVE' | 'OUT_OF_STOCK' | 'HIDDEN'

export type OrderItemType = 'SALE' | 'RENTAL'

export type OrderChannel = 'VENUE_PAGE' | 'MARKETPLACE'

export type FulfillmentType = 'DELIVERY' | 'PICKUP_AT_VENUE'

export type OrderStatus =
  | 'PENDING'
  | 'CONFIRMED'
  | 'PREPARING'
  | 'SHIPPING'
  | 'DELIVERED'
  | 'COMPLETED'
  | 'CANCELLED'

export type PaymentStatus = 'PENDING' | 'PAID' | 'FAILED' | 'REFUNDED'

export type ReturnStatus = 'PENDING' | 'REFUNDED' | 'REJECTED' | 'CANCELLED'

export type ReturnMediaType = 'IMAGE' | 'VIDEO'

export interface ReturnMediaItem {
  id: number
  returnRequestId: number
  mediaUrl: string
  mediaType: ReturnMediaType
  createdAt: string
}

export interface OrderItemReturnSummary {
  id: number
  orderItemId: number
  quantity: number
  reason: string
  description: string
  status: ReturnStatus
  refundAmount: string
  rejectReason: string | null
  restock: boolean
  createdAt: string
  updatedAt: string
  resolvedAt: string | null
  media: ReturnMediaItem[]
}

export interface ReturnRequestItem extends OrderItemReturnSummary {
  orderItem: {
    id: number
    orderId: number
    productId: number
    itemType: OrderItemType
    productName: string
    unitPrice: string
    quantity: number
    rentalSlots: number
    product?: {
      id: number
      name: string
      slug: string
      thumbnailUrl: string
      specs: string | null
    }
    order: {
      id: number
      orderCode: string
      userId: number
      shopId: number
      venueId: number | null
      fulfillmentType: FulfillmentType
      itemsSubTotal: string
      shippingFee: string
      voucherDiscount: string
      finalTotal: string
      paymentStatus: PaymentStatus
      status: OrderStatus
      deliveredAt: string | null
      completedAt: string | null
      user?: { id: number; fullName: string; email: string; phoneNumber: string }
      shop?: { id: number; ownerId: number; name: string; slug: string }
      venue?: { id: number; name: string } | null
    }
  }
}

export interface CreateReturnRequestPayload {
  orderItemId: number
  quantity: number
  reason: string
  description: string
  media: Array<{ mediaUrl: string; mediaType: ReturnMediaType }>
}

export interface ListReturnRequestsQuery {
  page?: number
  limit?: number
  scope?: 'my' | 'shop' | 'all'
  shopId?: number
  orderId?: number
  status?: ReturnStatus
  search?: string
}

export interface ApproveReturnRequestPayload {
  restock?: boolean
}

export interface RejectReturnRequestPayload {
  rejectReason: string
}

export interface SeoMetadata {
  metaTitle?: string
  metaDescription?: string
  keywords?: string[]
  ogImage?: string
}

export interface CategoryItem {
  id: number
  parentId: number | null
  name: string
  slug: string
  iconUrl: string | null
  isVisible: boolean
  children?: CategoryItem[]
}

export interface CreateCategoryRequest {
  parentId?: number | null
  name: string
  slug?: string
  iconUrl?: string | null
  isVisible?: boolean
}

export type UpdateCategoryRequest = Partial<CreateCategoryRequest>

export interface ShopOwnerBrief {
  id: number
  fullName: string
  avatarUrl: string | null
}

export interface ShopItem {
  id: number
  ownerId: number
  name: string
  slug: string
  commissionRate: string
  allowDelivery: boolean
  phoneNumber: string
  province: string
  district: string
  fullAddress: string
  latitude: string
  longitude: string
  openTime: string
  closeTime: string
  logoUrl: string
  seoMetadata: SeoMetadata
  status: ShopStatus
  createdAt: string
  owner?: ShopOwnerBrief
  distanceKm?: number
  _count?: {
    products: number
  }
}

export interface CreateShopRequest {
  name: string
  slug?: string
  allowDelivery?: boolean
  phoneNumber: string
  province: string
  district: string
  fullAddress: string
  latitude: number
  longitude: number
  openTime: string
  closeTime: string
  logoUrl: string
  seoMetadata?: SeoMetadata
}

export type UpdateShopRequest = Partial<CreateShopRequest>

export interface UpdateShopStatusRequest {
  status: 'ACTIVE' | 'SUSPENDED'
  reason?: string
}

export interface UpdateShopCommissionRequest {
  commissionRate: number
}

export interface ListShopsQuery {
  page?: number
  limit?: number
  province?: string
  district?: string
  allowDelivery?: boolean
  status?: ShopStatus
  includeAll?: boolean
  search?: string
}

export interface ProductItem {
  id: number
  shopId: number
  categoryId: number
  brandName: string
  sportType: SportType | null
  name: string
  slug: string
  specs: string | null
  businessType: ProductBusinessType
  salePrice: string
  onlineStockQty: number
  isSellOnline: boolean
  description: string
  thumbnailUrl: string
  imageUrls: string[]
  averageRating: string
  reviewCount: number
  seoMetadata: SeoMetadata
  status: ProductStatus
  createdAt: string
  shop?: Pick<ShopItem, 'id' | 'name' | 'slug' | 'allowDelivery' | 'province' | 'district'>
  category?: Pick<CategoryItem, 'id' | 'name' | 'slug'>
}

export interface CreateProductRequest {
  shopId?: number
  categoryId: number
  brandName: string
  sportType?: SportType | null
  name: string
  slug?: string
  specs?: string | null
  businessType: ProductBusinessType
  salePrice?: string
  onlineStockQty?: number
  isSellOnline?: boolean
  description: string
  thumbnailUrl: string
  imageUrls?: string[]
  seoMetadata?: SeoMetadata
  status?: ProductStatus
}

export type UpdateProductRequest = Partial<Omit<CreateProductRequest, 'shopId'>>

export type ProductSortBy = 'newest' | 'price_asc' | 'price_desc' | 'rating_desc'

export interface NearbyShopsQuery {
  lat: number
  lng: number
  radiusMeters?: number
  allowDelivery?: boolean
  page?: number
  limit?: number
}

export interface ListProductsQuery {
  page?: number
  limit?: number
  shopId?: number
  categoryId?: number
  sportType?: SportType
  businessType?: ProductBusinessType
  brandName?: string
  minPrice?: string
  maxPrice?: string
  sortBy?: ProductSortBy
  status?: ProductStatus
  includeAll?: boolean
  search?: string
}

export interface VenueProductItem {
  id: number
  venueId: number
  productId: number
  venueStockQty: number
  rentalStockQty: number
  venueSalePrice: string | null
  rentalPricePerSlot: string | null
  isAvailable: boolean
  product?: ProductItem
}

export interface AssignVenueProductRequest {
  venueId: number
  productId: number
  venueStockQty?: number
  rentalStockQty?: number
  venueSalePrice?: string | null
  rentalPricePerSlot?: string | null
  isAvailable?: boolean
}

export interface UpdateVenueProductRequest {
  venueStockQty?: number
  rentalStockQty?: number
  venueSalePrice?: string | null
  rentalPricePerSlot?: string | null
  isAvailable?: boolean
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
  unitPrice: string
  lineTotal: string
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
  subTotal: string
  totalQuantity: number
}

export interface CartViewData {
  cartId: number
  items: EnrichedCartItem[]
  shopGroups: CartShopGroup[]
  totalItems: number
  totalQuantity: number
  grandTotal: string
  updatedAt: string
}

export interface CartItemKeyRequest {
  productId: number
  venueId?: number | null
  type: OrderItemType
}

export interface AddCartItemRequest {
  productId: number
  venueId?: number | null
  type?: OrderItemType
  quantity: number
  rentalSlots?: number
}

export interface UpdateCartItemRequest {
  productId: number
  venueId?: number | null
  type: OrderItemType
  quantity: number
  rentalSlots?: number
}

export interface DeliveryInfo {
  receiverName: string
  phoneNumber: string
  province: string
  district: string
  fullAddress: string
}

export interface PickupInfo {
  receiverName: string
  phoneNumber: string
  pickupNote?: string
}

export interface OrderItemDto {
  id: number
  orderId: number
  productId: number
  itemType: OrderItemType
  productName: string
  unitPrice: string
  quantity: number
  rentalSlots: number
  review?: { id: number; rating: number } | null
  returnRequests?: OrderItemReturnSummary[]
}

export interface OrderDetailItem {
  id: number
  orderCode: string
  userId: number
  shopId: number
  venueId: number | null
  bookingId: number | null
  channel: OrderChannel
  voucherCode: string | null
  fulfillmentType: FulfillmentType
  shippingDistrict: string | null
  itemsSubTotal: string
  shippingFee: string
  voucherDiscount: string
  platformCommission: string
  finalTotal: string
  paymentStatus: PaymentStatus
  status: OrderStatus
  deliveryInfo: DeliveryInfo | null
  pickupInfo: PickupInfo | null
  cancelReason: string | null
  customerNote: string | null
  deliveredAt?: string | null
  completedAt?: string | null
  createdAt: string
  updatedAt?: string
  items?: OrderItemDto[]
  shop?: Pick<ShopItem, 'id' | 'name' | 'slug' | 'phoneNumber'>
  user?: {
    id: number
    fullName: string
    email: string
    phoneNumber: string
  }
  venue?: {
    id: number
    name: string
    slug: string
    district: string
  } | null
  booking?: {
    id: number
    bookingCode: string
    bookingDate: string
    startTime: string
    endTime: string
    status: string
  } | null
}

export interface CreateOrderItemInput {
  productId: number
  itemType: OrderItemType
  quantity: number
  rentalSlots?: number
}

export interface CreateOrderRequest {
  shopId: number
  venueId?: number | null
  bookingId?: number | null
  channel: OrderChannel
  fulfillmentType: FulfillmentType
  items: CreateOrderItemInput[]
  voucherCode?: string
  deliveryInfo?: DeliveryInfo
  pickupInfo?: PickupInfo
  sessionId?: string
  utmSource?: string
  utmMedium?: string
  utmCampaign?: string
  customerNote?: string
  clearFromCart?: boolean
}

export interface CancelOrderRequest {
  cancelReason?: string
}

export interface UpdateOrderStatusRequest {
  status: OrderStatus
  cancelReason?: string
}

export interface ListOrdersQuery {
  page?: number
  limit?: number
  shopId?: number
  venueId?: number
  status?: OrderStatus
  paymentStatus?: PaymentStatus
  channel?: OrderChannel
  fulfillmentType?: FulfillmentType
  district?: string
  utmSource?: string
  sportType?: SportType
  from?: string
  to?: string
  search?: string
}
