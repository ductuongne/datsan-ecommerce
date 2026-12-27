import { z } from 'zod'
import {
  FulfillmentType,
  OrderChannel,
  OrderItemType,
  OrderStatus,
  PaymentStatus,
  SportType,
} from '@/generated/prisma/client'
import { CART_CONSTANTS, PAGINATION_DEFAULT } from '@/common/constants'

const VIETNAM_PHONE_REGEX = /^(0|\+84)(3|5|7|8|9)[0-9]{8}$/

export const orderIdParamsSchema = z.object({
  orderId: z.coerce.number().int().positive('orderId phải là số nguyên dương'),
})

const deliveryInfoSchema = z.object({
  receiverName: z.string().trim().min(2, 'Tên người nhận tối thiểu 2 ký tự').max(150),
  phoneNumber: z
    .string()
    .trim()
    .regex(VIETNAM_PHONE_REGEX, 'Số điện thoại Việt Nam không hợp lệ'),
  province: z.string().trim().min(2, 'Vui lòng chọn Tỉnh/Thành phố').max(100),
  district: z.string().trim().min(2, 'Vui lòng chọn Quận/Huyện').max(100),
  fullAddress: z.string().trim().min(5, 'Địa chỉ giao hàng tối thiểu 5 ký tự').max(300),
})

const pickupInfoSchema = z.object({
  receiverName: z.string().trim().min(2, 'Tên người nhận tối thiểu 2 ký tự').max(150),
  phoneNumber: z
    .string()
    .trim()
    .regex(VIETNAM_PHONE_REGEX, 'Số điện thoại Việt Nam không hợp lệ'),
  pickupNote: z.string().trim().max(300).optional(),
})

const createOrderItemSchema = z.object({
  productId: z.coerce.number().int().positive('productId phải là số nguyên dương'),
  itemType: z.enum(OrderItemType),
  quantity: z.coerce
    .number()
    .int('Số lượng phải là số nguyên')
    .positive('Số lượng phải lớn hơn 0')
    .max(
      CART_CONSTANTS.MAX_ITEM_QUANTITY,
      `Số lượng tối đa cho mỗi sản phẩm là ${CART_CONSTANTS.MAX_ITEM_QUANTITY}`,
    ),
  rentalSlots: z.coerce.number().int().positive().max(12).optional().default(1),
})

export const createOrderBodySchema = z
  .object({
    shopId: z.coerce.number().int().positive('shopId phải là số nguyên dương'),
    venueId: z.coerce.number().int().positive('venueId phải là số nguyên dương').nullable().optional(),
    bookingId: z.coerce.number().int().positive('bookingId phải là số nguyên dương').nullable().optional(),
    channel: z.enum(OrderChannel),
    fulfillmentType: z.enum(FulfillmentType),
    items: z.array(createOrderItemSchema).min(1, 'Đơn hàng phải có ít nhất 1 sản phẩm').max(50),
    voucherCode: z
      .string()
      .trim()
      .min(1)
      .max(50)
      .transform((val) => val.toUpperCase())
      .optional(),
    deliveryInfo: deliveryInfoSchema.optional(),
    pickupInfo: pickupInfoSchema.optional(),
    sessionId: z.string().trim().max(120).optional(),
    utmSource: z.string().trim().max(100).optional(),
    utmMedium: z.string().trim().max(100).optional(),
    utmCampaign: z.string().trim().max(150).optional(),
    customerNote: z.string().trim().max(500).optional(),
    clearFromCart: z.boolean().optional().default(true),
  })
  .superRefine((data, ctx) => {
    // Chặn trùng (productId, itemType) trong cùng 1 đơn hàng
    const seen = new Set<string>()
    for (let i = 0; i < data.items.length; i += 1) {
      const item = data.items[i]
      const key = `${item.productId}:${item.itemType}`
      if (seen.has(key)) {
        ctx.addIssue({
          code: 'custom',
          path: ['items', i, 'productId'],
          message: 'Không được trùng cùng sản phẩm và loại giao dịch trong một đơn hàng',
        })
      }
      seen.add(key)

      if (item.itemType === OrderItemType.SALE && item.rentalSlots !== 1) {
        ctx.addIssue({
          code: 'custom',
          path: ['items', i, 'rentalSlots'],
          message: 'Sản phẩm mua lẻ (SALE) phải có rentalSlots = 1',
        })
      }
    }

    if (data.fulfillmentType === FulfillmentType.DELIVERY) {
      if (data.channel === OrderChannel.VENUE_PAGE) {
        ctx.addIssue({
          code: 'custom',
          path: ['channel'],
          message: 'Kênh đặt tại sân (VENUE_PAGE) không hỗ trợ giao tận nhà (DELIVERY)',
        })
      }
      if (data.venueId) {
        ctx.addIssue({
          code: 'custom',
          path: ['venueId'],
          message: 'Đơn giao tận nhà (DELIVERY) không được gắn venueId',
        })
      }
      if (data.bookingId) {
        ctx.addIssue({
          code: 'custom',
          path: ['bookingId'],
          message: 'Đơn giao tận nhà (DELIVERY) không được gắn bookingId',
        })
      }
      if (!data.deliveryInfo) {
        ctx.addIssue({
          code: 'custom',
          path: ['deliveryInfo'],
          message: 'Đơn giao tận nhà bắt buộc phải có thông tin nhận hàng (deliveryInfo)',
        })
      }
      if (data.items.some((item) => item.itemType === OrderItemType.RENTAL)) {
        ctx.addIssue({
          code: 'custom',
          path: ['items'],
          message: 'Đồ thuê (RENTAL) chỉ hỗ trợ nhận trực tiếp tại sân (PICKUP_AT_VENUE)',
        })
      }
    }

    if (data.fulfillmentType === FulfillmentType.PICKUP_AT_VENUE && !data.venueId) {
      ctx.addIssue({
        code: 'custom',
        path: ['venueId'],
        message: 'Đơn nhận tại sân (PICKUP_AT_VENUE) bắt buộc phải chọn cụm sân (venueId)',
      })
    }

    const hasRental = data.items.some((item) => item.itemType === OrderItemType.RENTAL)
    if (hasRental && !data.bookingId) {
      ctx.addIssue({
        code: 'custom',
        path: ['bookingId'],
        message: 'Đơn có đồ thuê (RENTAL) bắt buộc phải gắn với lịch đặt sân (bookingId)',
      })
    }
  })

const emptyToUndefined = (val: unknown): unknown =>
  typeof val === 'string' && val.trim() === '' ? undefined : val
const DATE_ONLY_REGEX = /^\d{4}-\d{2}-\d{2}$/

const createVnDateQuerySchema = (boundary: 'start' | 'end') =>
  z.preprocess(
    emptyToUndefined,
    z
      .string()
      .trim()
      .transform((raw, ctx): Date => {
        if (DATE_ONLY_REGEX.test(raw)) {
          const check = new Date(`${raw}T00:00:00.000Z`)
          if (Number.isNaN(check.getTime()) || !check.toISOString().startsWith(raw)) {
            ctx.addIssue({ code: 'custom', message: 'Ngày không hợp lệ' })
            return z.NEVER
          }
          const suffix =
            boundary === 'start' ? 'T00:00:00.000+07:00' : 'T23:59:59.999+07:00'
          return new Date(`${raw}${suffix}`)
        }
        const parsed = new Date(raw)
        if (!Number.isNaN(parsed.getTime())) return parsed
        ctx.addIssue({
          code: 'custom',
          message: 'Định dạng thời gian không hợp lệ (YYYY-MM-DD hoặc ISO 8601)',
        })
        return z.NEVER
      })
      .optional(),
  )

export const listOrdersQuerySchema = z
  .object({
    page: z.coerce.number().int().positive().default(PAGINATION_DEFAULT.PAGE),
    limit: z.coerce
      .number()
      .int()
      .positive()
      .max(PAGINATION_DEFAULT.MAX_LIMIT)
      .default(PAGINATION_DEFAULT.LIMIT),
    scope: z.enum(['my', 'shop', 'all']).optional().default('my'),
    shopId: z.preprocess(emptyToUndefined, z.coerce.number().int().positive().optional()),
    status: z.preprocess(emptyToUndefined, z.enum(OrderStatus).optional()),
    paymentStatus: z.preprocess(emptyToUndefined, z.enum(PaymentStatus).optional()),
    channel: z.preprocess(emptyToUndefined, z.enum(OrderChannel).optional()),
    fulfillmentType: z.preprocess(
      emptyToUndefined,
      z.enum(FulfillmentType).optional(),
    ),
    venueId: z.preprocess(emptyToUndefined, z.coerce.number().int().positive().optional()),
    district: z.preprocess(emptyToUndefined, z.string().trim().max(100).optional()),
    utmSource: z.preprocess(emptyToUndefined, z.string().trim().max(100).optional()),
    sportType: z.preprocess(emptyToUndefined, z.enum(SportType).optional()),
    from: createVnDateQuerySchema('start'),
    to: createVnDateQuerySchema('end'),
    search: z.preprocess(emptyToUndefined, z.string().trim().max(50).optional()),
  })
  .refine((data) => !(data.from && data.to && data.from > data.to), {
    message: 'Ngày bắt đầu (from) phải nhỏ hơn hoặc bằng ngày kết thúc (to)',
    path: ['from'],
  })

export const cancelOrderBodySchema = z.object({
  cancelReason: z.string().trim().min(3, 'Lý do hủy tối thiểu 3 ký tự').max(500).optional(),
})

export const updateOrderStatusBodySchema = z.object({
  status: z.enum(OrderStatus),
  cancelReason: z.string().trim().max(500).optional(),
})

export type OrderIdParamsInput = z.infer<typeof orderIdParamsSchema>
export type CreateOrderBodyInput = z.infer<typeof createOrderBodySchema>
export type ListOrdersQueryInput = z.infer<typeof listOrdersQuerySchema>
export type CancelOrderBodyInput = z.infer<typeof cancelOrderBodySchema>
export type UpdateOrderStatusBodyInput = z.infer<typeof updateOrderStatusBodySchema>
