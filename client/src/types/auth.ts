export type UserRole = 'USER' | 'PARTNER' | 'ADMIN'

export type UserStatus = 'ACTIVE' | 'BANNED'

export interface UserAddress {
  id: string
  label?: string
  recipientName: string
  phoneNumber: string
  street: string
  ward: string
  district: string
  province: string
  isDefault: boolean
}

export interface UserProfile {
  id: number
  role: UserRole
  fullName: string
  email: string
  phoneNumber: string
  avatarUrl: string | null
  walletBalance: string
  addresses: UserAddress[]
  status: UserStatus
  createdAt: string
}

export interface RegisterRequest {
  fullName: string
  email: string
  phoneNumber: string
  password: string
  referralCode?: string
}

export interface VerifyRegisterOtpRequest {
  email: string
  otp: string
}

export interface LoginRequest {
  email: string
  password: string
}

export interface ForgotPasswordRequest {
  email: string
}

export interface VerifyOtpRequest {
  email: string
  otp: string
}

export interface ResetPasswordRequest {
  resetToken: string
  newPassword: string
}

export interface ChangePasswordRequest {
  currentPassword: string
  newPassword: string
}

export interface AuthMessageResponse {
  message: string
}

export interface RefreshTokenResponse {
  refreshed: boolean
}

export interface VerifyOtpResponse {
  resetToken: string
}

export interface UpdateProfileRequest {
  fullName?: string
  phoneNumber?: string
  avatarUrl?: string | null
}

export interface CreateAddressRequest {
  label?: string
  recipientName: string
  phoneNumber: string
  street: string
  ward: string
  district: string
  province: string
  isDefault?: boolean
}

export type UpdateAddressRequest = Partial<CreateAddressRequest>

export interface AdminUserItem extends UserProfile {
  failedLoginCount: number
  lockedUntil: string | null
}

export interface ListUsersQuery {
  page?: number
  limit?: number
  role?: UserRole
  status?: UserStatus
  q?: string
}

export interface UpdateUserRoleRequest {
  role: UserRole
}

export interface UpdateUserStatusRequest {
  status: UserStatus
  reason?: string
}
