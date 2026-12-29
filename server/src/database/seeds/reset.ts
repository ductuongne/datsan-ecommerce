import type { SeedDbClient } from './helpers'

export const ALL_SEED_TABLES = [
  'TrafficEventLog',
  'SeoArticle',
  'Message',
  'Chat',
  'Review',
  'VoucherRedemption',
  'ReferralRecord',
  'ReferralLink',
  'PaymentTransaction',
  'ReturnMedia',
  'ReturnRequest',
  'OrderItem',
  'Order',
  'Cart',
  'VenueProduct',
  'Product',
  'Category',
  'Shop',
  'SplitPaymentShare',
  'TeamMatchMember',
  'TeamMatch',
  'Booking',
  'Court',
  'Venue',
  'Voucher',
  'SecurityAuditLog',
  'User',
] as const

export async function resetDatabaseTables(prisma: SeedDbClient): Promise<void> {
  const tableList = ALL_SEED_TABLES.map((name) => `"${name}"`).join(',\n      ')
  await prisma.$executeRawUnsafe(`
    TRUNCATE TABLE
      ${tableList}
    RESTART IDENTITY CASCADE;
  `)
}
