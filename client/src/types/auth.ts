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

export interface UserPrivacyPreferences {
  gpsLocation: boolean
  abandonedCartEmail: boolean
  analyticsTracking: boolean
  policyAcceptedAt?: string
  updatedAt?: string
}

export type UpdatePrivacyPreferencesRequest = Partial<
  Pick<
    UserPrivacyPreferences,
    'gpsLocation' | 'abandonedCartEmail' | 'analyticsTracking'
  >
>

export interface UserProfile {
  id: number
  role: UserRole
  fullName: string
  email: string
  phoneNumber: string
  avatarUrl: string | null
  walletBalance: string
  addresses: UserAddress[]
  privacyPreferences?: UserPrivacyPreferences
  status: UserStatus
  createdAt: string
}

export interface RegisterRequest {
  fullName: string
  email: string
  phoneNumber: string
  password: string
  referralCode?: string
  acceptedPolicy: boolean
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

export type SecurityActionType =
  | 'LOGIN_SUCCESS'
  | 'LOGIN_FAILED'
  | 'ACCOUNT_LOCKED'
  | 'PASSWORD_CHANGED'
  | 'ABAC_DENIED'
  | 'WALLET_TOPUP'
  | 'WALLET_DEDUCT'
  | 'WALLET_REFUND'
  | 'APPROVE_VENUE'
  | 'SUSPEND_VENUE'
  | 'APPROVE_SHOP'
  | 'SUSPEND_SHOP'
  | 'UPDATE_COMMISSION'
  | 'HIDE_REVIEW'

export type SeverityLevel = 'INFO' | 'WARNING' | 'CRITICAL'

export interface AuditLogActor {
  id: number
  fullName: string
  email: string
  role: UserRole
}

export interface SecurityAuditLogItem {
  id: string
  userId: number | null
  actionType: SecurityActionType
  ipAddress: string
  userAgent: string
  targetEntity: string
  targetId: number | null
  details: string
  severity: SeverityLevel
  createdAt: string
  user: AuditLogActor | null
}

export interface ListAuditLogsQuery {
  page?: number
  limit?: number
  userId?: number
  actionType?: SecurityActionType
  severity?: SeverityLevel
  from?: string
  to?: string
}
