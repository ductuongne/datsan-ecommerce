import { z } from 'zod'
import type {
  FulfillmentType,
  OrderStatus,
  ProductBusinessType,
  ReturnStatus,
} from '@/types/shop'

export const RESERVED_SHOP_SLUGS = new Set(['cart', 'checkout', 'product'])

export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  PENDING: 'Chờ xử lý',
  CONFIRMED: 'Đã xác nhận',
  PREPARING: 'Đang chuẩn bị',
  SHIPPING: 'Đang giao hàng',
  DELIVERED: 'Đã giao hàng',
  COMPLETED: 'Hoàn thành',
  CANCELLED: 'Đã hủy',
}

export const BUSINESS_TYPE_LABELS: Record<ProductBusinessType, string> = {
  SALE_ONLY: 'Chỉ bán',
  RENTAL_ONLY: 'Chỉ cho thuê',
  BOTH: 'Bán & Cho thuê',
}

export const FULFILLMENT_LABELS: Record<FulfillmentType, string> = {
  DELIVERY: 'Giao tận nơi',
  PICKUP_AT_VENUE: 'Nhận tại sân',
}

const VIETNAM_PHONE_REGEX = /^(0|\+84)(3|5|7|8|9)[0-9]{8}$/

export const deliveryInfoSchema = z.object({
  receiverName: z.string().trim().min(2, 'Tên người nhận tối thiểu 2 ký tự').max(150),
  phoneNumber: z
    .string()
    .trim()
    .regex(VIETNAM_PHONE_REGEX, 'Số điện thoại Việt Nam không hợp lệ'),
  province: z.string().trim().min(2, 'Vui lòng chọn Tỉnh/Thành phố').max(100),
  district: z.string().trim().min(2, 'Vui lòng nhập Quận/Huyện').max(100),
  fullAddress: z.string().trim().min(5, 'Địa chỉ giao hàng tối thiểu 5 ký tự').max(300),
})

export const pickupInfoSchema = z.object({
  receiverName: z.string().trim().min(2, 'Tên người nhận tối thiểu 2 ký tự').max(150),
  phoneNumber: z
    .string()
    .trim()
    .regex(VIETNAM_PHONE_REGEX, 'Số điện thoại Việt Nam không hợp lệ'),
  pickupNote: z.string().trim().max(300).optional(),
})

export const RETURN_WINDOW_DAYS = 10

export const RETURN_MEDIA_ACCEPT =
  'image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm,video/quicktime'

export const RETURN_STATUS_LABELS: Record<ReturnStatus, string> = {
  PENDING: 'Chờ duyệt',
  REFUNDED: 'Đã hoàn tiền',
  REJECTED: 'Từ chối',
  CANCELLED: 'Đã hủy',
}

export const RETURN_REASON_PRESETS = [
  'Sản phẩm bị lỗi hoặc hư hỏng khi nhận hàng',
  'Giao sai mẫu mã, kích thước hoặc quy cách',
  'Thiếu phụ kiện hoặc không đúng mô tả',
  'Khác',
] as const

export const createReturnFormSchema = z.object({
  quantity: z.coerce
    .number()
    .int('Số lượng phải là số nguyên')
    .positive('Số lượng trả phải lớn hơn 0'),
  reason: z
    .string()
    .trim()
    .min(3, 'Lý do trả hàng tối thiểu 3 ký tự')
    .max(255, 'Lý do tối đa 255 ký tự'),
  description: z
    .string()
    .trim()
    .min(10, 'Mô tả chi tiết tối thiểu 10 ký tự')
    .max(2000, 'Mô tả tối đa 2000 ký tự'),
  media: z
    .array(
      z.object({
        mediaUrl: z.string().trim().min(1).max(500, 'URL minh chứng tối đa 500 ký tự'),
        mediaType: z.enum(['IMAGE', 'VIDEO']),
      }),
    )
    .min(1, 'Cần đính kèm ít nhất 1 ảnh hoặc video minh chứng')
    .max(6, 'Tối đa 6 ảnh/video minh chứng'),
})

export const rejectReturnFormSchema = z.object({
  rejectReason: z
    .string()
    .trim()
    .min(5, 'Lý do từ chối tối thiểu 5 ký tự')
    .max(500, 'Lý do từ chối tối đa 500 ký tự'),
})
