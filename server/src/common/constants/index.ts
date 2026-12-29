export const PAGINATION_DEFAULT = {
  PAGE: 1,
  LIMIT: 12,
  MAX_LIMIT: 100,
} as const

export const BOOKING_CONSTANTS = {
  HOLD_MINUTES: 10, // Giữ chỗ sân 10 phút chờ thanh toán VietQR
  PAID_CANCEL_WINDOW_MINUTES: 60, // Cho phép tự hủy & hoàn ví trong 60 phút sau khi thanh toán thành công
  SPLIT_EXTENDED_HOLD_MINUTES: 120,
  SPLIT_MIN_BUFFER_BEFORE_START_MINUTES: 120,
  SPLIT_LAST_MINUTE_HOLD_MINUTES: 15,
  SPLIT_LAST_MINUTE_BUFFER_MINUTES: 15,
  MAX_MATCH_SLOTS: 30,
  DEFAULT_COMMISSION_RATE: 0.1, // 10% hoa hồng sàn mặc định
  MAX_SEARCH_RADIUS_KM: 30,
} as const

export const SECURITY_CONSTANTS = {
  MAX_FAILED_LOGIN_ATTEMPTS: 5,
  ACCOUNT_LOCK_MINUTES: 15,
  OTP_TTL_SECONDS: 600, // 10 phút
  OTP_COOLDOWN_SECONDS: 60,
  OTP_MAX_ATTEMPTS: 5,
  SUSPICIOUS_CLICK_THRESHOLD_PER_MIN: 20, // Ngưỡng gắn cờ click ảo trên TrafficEventLog
} as const

export const CART_CONSTANTS = {
  MAX_ITEM_QUANTITY: 50,
  ABANDONED_THRESHOLD_MINUTES: 60,
} as const

export const ORDER_CONSTANTS = {
  UNPAID_EXPIRY_MINUTES: 30, // Hủy đơn chưa thanh toán sau 30 phút để nhả tồn kho & voucher
  RETURN_WINDOW_DAYS: 10, // Cửa sổ cho phép khách yêu cầu trả hàng kể từ thời điểm DELIVERED
} as const