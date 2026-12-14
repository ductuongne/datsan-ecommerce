import { z } from 'zod'
import { OrderItemType } from '@/generated/prisma/client'
import { CART_CONSTANTS } from '@/common/constants'

const MAX_RENTAL_SLOTS = 12

export const cartItemKeySchema = z
  .object({
    productId: z.coerce.number().int().positive('productId phải là số nguyên dương'),
    venueId: z.coerce.number().int().positive('venueId phải là số nguyên dương').nullable().optional(),
    type: z.enum(OrderItemType),
  })
  .superRefine((data, ctx) => {
    if (data.type === OrderItemType.RENTAL && !data.venueId) {
      ctx.addIssue({
        code: 'custom',
        path: ['venueId'],
        message: 'Thuê dụng cụ (RENTAL) bắt buộc phải chọn cụm sân (venueId)',
      })
    }
  })

export const addCartItemBodySchema = z
  .object({
    productId: z.coerce.number().int().positive('productId phải là số nguyên dương'),
    venueId: z.coerce.number().int().positive('venueId phải là số nguyên dương').nullable().optional(),
    type: z.enum(OrderItemType).default(OrderItemType.SALE),
    quantity: z.coerce
      .number()
      .int('Số lượng phải là số nguyên')
      .positive('Số lượng thêm vào phải lớn hơn 0')
      .max(
        CART_CONSTANTS.MAX_ITEM_QUANTITY,
        `Số lượng tối đa cho mỗi mục là ${CART_CONSTANTS.MAX_ITEM_QUANTITY}`,
      ),
    rentalSlots: z.coerce
      .number()
      .int('Số khung giờ thuê phải là số nguyên')
      .positive('Số khung giờ thuê tối thiểu là 1')
      .max(MAX_RENTAL_SLOTS, `Số khung giờ thuê tối đa là ${MAX_RENTAL_SLOTS}`)
      .optional(),
  })
  .superRefine((data, ctx) => {
    if (data.type === OrderItemType.RENTAL && !data.venueId) {
      ctx.addIssue({
        code: 'custom',
        path: ['venueId'],
        message: 'Thuê dụng cụ (RENTAL) bắt buộc phải chọn cụm sân (venueId)',
      })
    }
  })

export const updateCartItemBodySchema = z
  .object({
    productId: z.coerce.number().int().positive('productId phải là số nguyên dương'),
    venueId: z.coerce.number().int().positive('venueId phải là số nguyên dương').nullable().optional(),
    type: z.enum(OrderItemType),
    quantity: z.coerce
      .number()
      .int('Số lượng phải là số nguyên')
      .min(0, 'Số lượng không được âm')
      .max(
        CART_CONSTANTS.MAX_ITEM_QUANTITY,
        `Số lượng tối đa cho mỗi mục là ${CART_CONSTANTS.MAX_ITEM_QUANTITY}`,
      ),
    rentalSlots: z.coerce
      .number()
      .int('Số khung giờ thuê phải là số nguyên')
      .positive('Số khung giờ thuê tối thiểu là 1')
      .max(MAX_RENTAL_SLOTS, `Số khung giờ thuê tối đa là ${MAX_RENTAL_SLOTS}`)
      .optional(),
  })
  .superRefine((data, ctx) => {
    if (data.type === OrderItemType.RENTAL && !data.venueId) {
      ctx.addIssue({
        code: 'custom',
        path: ['venueId'],
        message: 'Thuê dụng cụ (RENTAL) bắt buộc phải chọn cụm sân (venueId)',
      })
    }
  })

export type CartItemKeyInput = z.infer<typeof cartItemKeySchema>
export type AddCartItemBodyInput = z.infer<typeof addCartItemBodySchema>
export type UpdateCartItemBodyInput = z.infer<typeof updateCartItemBodySchema>
