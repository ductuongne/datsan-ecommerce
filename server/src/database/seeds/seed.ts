import { pgPool, prisma } from '@/database/prisma'
import { seedAnalytics } from './analytics.seed'
import { SEED_ADMIN_EMAIL, SEED_PASSWORD } from './helpers'
import { seedMarketplace } from './marketplace.seed'
import { seedTransactions } from './transactions.seed'
import { seedUsers } from './users.seed'
import { seedVenues } from './venues.seed'
import { seedOsmVenues } from './osm-venues.seed'
import { seedMergedVenues } from './merged-venues.seed'
import { seedPublicProducts } from './public-products.seed'

async function truncateAllTables(): Promise<void> {
  await prisma.$executeRawUnsafe(`
    TRUNCATE TABLE
      "TrafficEventLog",
      "SeoArticle",
      "Message",
      "Chat",
      "Review",
      "VoucherRedemption",
      "ReferralRecord",
      "ReferralLink",
      "PaymentTransaction",
      "OrderItem",
      "Order",
      "Cart",
      "VenueProduct",
      "Product",
      "Category",
      "Shop",
      "SplitPaymentShare",
      "TeamMatchMember",
      "TeamMatch",
      "Booking",
      "Court",
      "Venue",
      "Voucher",
      "SecurityAuditLog",
      "User"
    RESTART IDENTITY CASCADE;
  `)
}

async function main(): Promise<void> {
  const isReset = process.argv.includes('--reset')

  if (isReset) {
    console.log('Resetting database tables...')
    await truncateAllTables()
  } else {
    const existingAdmin = await prisma.user.findUnique({
      where: { email: SEED_ADMIN_EMAIL },
      select: { id: true },
    })

    if (existingAdmin) {
      console.log(
        `Seed skipped: "${SEED_ADMIN_EMAIL}" already exists. Run with --reset to wipe and re-seed.`,
      )
      return
    }
  }

  console.log('Seeding users, referral links, and security audit logs...')
  const users = await seedUsers(prisma)

  console.log('Seeding venues and courts...')
  const venues = await seedVenues(prisma, users)

  console.log('Seeding real OpenStreetMap Vietnam venues...')
  const osmCount = await seedOsmVenues(prisma, users)
  console.log(`Imported ${osmCount} real OpenStreetMap venues.`)

  console.log('Seeding merged local venue dataset (if present)...')
  const mergedResult = await seedMergedVenues(prisma, users)
  console.log(
    `Merged venues: created ${mergedResult.created}, skipped ${mergedResult.skippedExisting} existing.`,
  )

  console.log('Seeding shops, categories, products, venue products, and cart...')
  const market = await seedMarketplace(prisma, users, venues)

  console.log('Seeding public sports products from DummyJSON dataset...')
  const publicProductsResult = await seedPublicProducts(prisma)
  console.log(
    `Public products: created ${publicProductsResult.created}, skipped ${publicProductsResult.skippedExisting} existing.`,
  )

  console.log(
    'Seeding vouchers, bookings, team matches, orders, payments, reviews, and chats...',
  )
  await seedTransactions(prisma, users, venues, market)

  console.log('Seeding SEO articles and traffic event logs...')
  await seedAnalytics(prisma, users, venues, market)

  console.log('\nSeed completed successfully!')
  console.log('Default credentials (password for all accounts: %s):', SEED_PASSWORD)
  console.table([
    { role: 'ADMIN', email: 'admin@datsanvn.vn' },
    { role: 'PARTNER', email: 'partner1@datsanvn.vn' },
    { role: 'PARTNER', email: 'partner2@datsanvn.vn' },
    { role: 'USER', email: 'user1@datsanvn.vn' },
    { role: 'USER', email: 'user2@datsanvn.vn' },
    { role: 'USER', email: 'user3@datsanvn.vn' },
    { role: 'USER', email: 'user4@datsanvn.vn' },
  ])
}

main()
  .catch((error: unknown) => {
    console.error('Seed failed:', error)
    process.exitCode = 1
  })
  .finally(async () => {
    await prisma.$disconnect()
    await pgPool.end()
  })
