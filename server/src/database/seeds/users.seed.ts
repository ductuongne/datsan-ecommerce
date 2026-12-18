import {
  SecurityActionType,
  SeverityLevel,
  UserRole,
  UserStatus,
  type ReferralLink,
  type User,
} from '@/generated/prisma/client'
import { hashPassword } from '@/modules/identity/auth/helpers/password'
import {
  SEED_ADMIN_EMAIL,
  SEED_PASSWORD,
  daysFromNow,
  type SeedDbClient,
} from './helpers'

export interface SeedUsersResult {
  admin: User
  partner1: User
  partner2: User
  user1: User
  user2: User
  user3: User
  user4: User
  referralLink1: ReferralLink
}

export async function seedUsers(prisma: SeedDbClient): Promise<SeedUsersResult> {
  const passwordHash = await hashPassword(SEED_PASSWORD)

  const [admin, partner1, partner2, user1, user2, user3, user4] = await Promise.all([
    prisma.user.create({
      data: {
        role: UserRole.ADMIN,
        fullName: 'Quản trị viên DatSanVN',
        email: SEED_ADMIN_EMAIL,
        phoneNumber: '0901000001',
        passwordHash,
        walletBalance: 0n,
        addresses: [],
        status: UserStatus.ACTIVE,
        createdAt: daysFromNow(-60, 8, 0),
      },
    }),
    prisma.user.create({
      data: {
        role: UserRole.PARTNER,
        fullName: 'Trần Minh Quân',
        email: 'partner1@datsanvn.vn',
        phoneNumber: '0902000001',
        passwordHash,
        walletBalance: 15_000_000n,
        addresses: [
          {
            id: 'addr-partner1-1',
            label: 'Văn phòng CLB',
            recipientName: 'Trần Minh Quân',
            phoneNumber: '0902000001',
            street: '88 Nguyễn Văn Hưởng',
            ward: 'Phường Thảo Điền',
            district: 'TP. Thủ Đức',
            province: 'TP. Hồ Chí Minh',
            isDefault: true,
          },
        ],
        status: UserStatus.ACTIVE,
        createdAt: daysFromNow(-45, 9, 0),
      },
    }),
    prisma.user.create({
      data: {
        role: UserRole.PARTNER,
        fullName: 'Nguyễn Thảo Vy',
        email: 'partner2@datsanvn.vn',
        phoneNumber: '0902000002',
        passwordHash,
        walletBalance: 8_500_000n,
        addresses: [
          {
            id: 'addr-partner2-1',
            label: 'Cửa hàng chính',
            recipientName: 'Nguyễn Thảo Vy',
            phoneNumber: '0902000002',
            street: '102 Trần Thái Tông',
            ward: 'Phường Dịch Vọng Hậu',
            district: 'Quận Cầu Giấy',
            province: 'TP. Hà Nội',
            isDefault: true,
          },
        ],
        status: UserStatus.ACTIVE,
        createdAt: daysFromNow(-40, 10, 0),
      },
    }),
    prisma.user.create({
      data: {
        role: UserRole.USER,
        fullName: 'Lê Hoàng Nam',
        email: 'user1@datsanvn.vn',
        phoneNumber: '0903000001',
        passwordHash,
        walletBalance: 2_500_000n,
        addresses: [
          {
            id: 'addr-user1-home',
            label: 'Nhà riêng',
            recipientName: 'Lê Hoàng Nam',
            phoneNumber: '0903000001',
            street: '25 Xuân Thủy',
            ward: 'Phường Thảo Điền',
            district: 'TP. Thủ Đức',
            province: 'TP. Hồ Chí Minh',
            isDefault: true,
          },
          {
            id: 'addr-user1-work',
            label: 'Công ty',
            recipientName: 'Lê Hoàng Nam',
            phoneNumber: '0903000001',
            street: '72 Lê Thánh Tôn',
            ward: 'Phường Bến Nghé',
            district: 'Quận 1',
            province: 'TP. Hồ Chí Minh',
            isDefault: false,
          },
        ],
        status: UserStatus.ACTIVE,
        createdAt: daysFromNow(-30, 14, 0),
      },
    }),
    prisma.user.create({
      data: {
        role: UserRole.USER,
        fullName: 'Phạm Gia Huy',
        email: 'user2@datsanvn.vn',
        phoneNumber: '0903000002',
        passwordHash,
        walletBalance: 1_200_000n,
        addresses: [
          {
            id: 'addr-user2-home',
            label: 'Nhà riêng',
            recipientName: 'Phạm Gia Huy',
            phoneNumber: '0903000002',
            street: '145 Xô Viết Nghệ Tĩnh',
            ward: 'Phường 17',
            district: 'Quận Bình Thạnh',
            province: 'TP. Hồ Chí Minh',
            isDefault: true,
          },
        ],
        status: UserStatus.ACTIVE,
        createdAt: daysFromNow(-20, 11, 0),
      },
    }),
    prisma.user.create({
      data: {
        role: UserRole.USER,
        fullName: 'Võ Khánh Linh',
        email: 'user3@datsanvn.vn',
        phoneNumber: '0903000003',
        passwordHash,
        walletBalance: 900_000n,
        addresses: [
          {
            id: 'addr-user3-home',
            label: 'Chung cư',
            recipientName: 'Võ Khánh Linh',
            phoneNumber: '0903000003',
            street: '68 Duy Tân',
            ward: 'Phường Dịch Vọng Hậu',
            district: 'Quận Cầu Giấy',
            province: 'TP. Hà Nội',
            isDefault: true,
          },
        ],
        status: UserStatus.ACTIVE,
        createdAt: daysFromNow(-15, 16, 0),
      },
    }),
    prisma.user.create({
      data: {
        role: UserRole.USER,
        fullName: 'Đỗ Quốc Bảo',
        email: 'user4@datsanvn.vn',
        phoneNumber: '0903000004',
        passwordHash,
        walletBalance: 500_000n,
        addresses: [
          {
            id: 'addr-user4-home',
            label: 'Nhà riêng',
            recipientName: 'Đỗ Quốc Bảo',
            phoneNumber: '0903000004',
            street: '34 Bạch Đằng',
            ward: 'Phường Thạch Thang',
            district: 'Quận Hải Châu',
            province: 'TP. Đà Nẵng',
            isDefault: true,
          },
        ],
        status: UserStatus.ACTIVE,
        createdAt: daysFromNow(-10, 18, 0),
      },
    }),
  ])

  const referralLink1 = await prisma.referralLink.create({
    data: {
      userId: user1.id,
      code: 'DSV-SEED01',
      clickCount: 18,
      createdAt: daysFromNow(-25, 10, 0),
    },
  })

  await prisma.securityAuditLog.createMany({
    data: [
      {
        userId: admin.id,
        actionType: SecurityActionType.LOGIN_SUCCESS,
        ipAddress: '113.161.72.14',
        userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131.0.0.0',
        targetEntity: 'User',
        targetId: admin.id,
        details: 'Admin logged in successfully from trusted office IP',
        severity: SeverityLevel.INFO,
        createdAt: daysFromNow(-6, 8, 15),
      },
      {
        userId: admin.id,
        actionType: SecurityActionType.APPROVE_VENUE,
        ipAddress: '113.161.72.14',
        userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131.0.0.0',
        targetEntity: 'Venue',
        targetId: 1,
        details: 'Approved venue Sân bóng Thảo Điền Arena (commission 10%)',
        severity: SeverityLevel.INFO,
        createdAt: daysFromNow(-5, 9, 30),
      },
      {
        userId: admin.id,
        actionType: SecurityActionType.APPROVE_SHOP,
        ipAddress: '113.161.72.14',
        userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131.0.0.0',
        targetEntity: 'Shop',
        targetId: 1,
        details: 'Approved shop Saigon Pro Sport Gear',
        severity: SeverityLevel.INFO,
        createdAt: daysFromNow(-5, 9, 45),
      },
      {
        userId: user1.id,
        actionType: SecurityActionType.WALLET_TOPUP,
        ipAddress: '14.169.45.88',
        userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Safari/604.1',
        targetEntity: 'User',
        targetId: user1.id,
        details: 'Wallet top-up 3,000,000 VND via VietQR (SEPAY-SEED-TOPUP-01)',
        severity: SeverityLevel.INFO,
        createdAt: daysFromNow(-4, 14, 10),
      },
      {
        userId: user2.id,
        actionType: SecurityActionType.WALLET_DEDUCT,
        ipAddress: '27.72.104.21',
        userAgent: 'Mozilla/5.0 (Linux; Android 14) Chrome/131.0.0.0 Mobile',
        targetEntity: 'Booking',
        targetId: 2,
        details: 'Deducted 255,000 VND from internal wallet for booking BK26SEED02',
        severity: SeverityLevel.INFO,
        createdAt: daysFromNow(-2, 11, 20),
      },
      {
        userId: user3.id,
        actionType: SecurityActionType.LOGIN_FAILED,
        ipAddress: '118.70.129.55',
        userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Chrome/131.0.0.0',
        targetEntity: 'User',
        targetId: user3.id,
        details: 'Invalid password attempt (1/5)',
        severity: SeverityLevel.WARNING,
        createdAt: daysFromNow(-1, 20, 5),
      },
      {
        userId: user4.id,
        actionType: SecurityActionType.ABAC_DENIED,
        ipAddress: '171.244.19.82',
        userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Edge/131.0.0.0',
        targetEntity: 'Booking',
        targetId: 1,
        details: 'User attempted unauthorized access to another user booking',
        severity: SeverityLevel.WARNING,
        createdAt: daysFromNow(-1, 21, 40),
      },
      {
        userId: null,
        actionType: SecurityActionType.ACCOUNT_LOCKED,
        ipAddress: '45.134.10.99',
        userAgent: 'python-requests/2.32.3',
        targetEntity: 'Auth',
        targetId: null,
        details: 'Temporary lock triggered after 5 consecutive failed login attempts',
        severity: SeverityLevel.CRITICAL,
        createdAt: daysFromNow(0, 3, 12),
      },
    ],
  })

  return {
    admin,
    partner1,
    partner2,
    user1,
    user2,
    user3,
    user4,
    referralLink1,
  }
}
