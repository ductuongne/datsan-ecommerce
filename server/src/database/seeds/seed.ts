import { pgPool, prisma } from '@/database/prisma'
import { seedAnalytics } from './analytics.seed'
import { SEED_ADMIN_EMAIL, SEED_PASSWORD } from './helpers'
import { seedHistory } from './history.seed'
import { seedMarketplace } from './marketplace.seed'
import { seedMergedVenues } from './merged-venues.seed'
import { seedOsmVenues } from './osm-venues.seed'
import { seedPublicProducts } from './public-products.seed'
import { resetDatabaseTables } from './reset'
import { generateSeedStatsReport } from './stats-report'
import { seedTransactions } from './transactions.seed'
import { validateSeedUrls } from './url-validator'
import { seedUsers } from './users.seed'
import { seedVenues } from './venues.seed'

async function collectAllSeededUrls(): Promise<string[]> {
  const [venues, products, articles, shops, categories, returnMedia] = await Promise.all([
    prisma.venue.findMany({ select: { imageUrls: true } }),
    prisma.product.findMany({ select: { thumbnailUrl: true, imageUrls: true } }),
    prisma.seoArticle.findMany({ select: { thumbnailUrl: true } }),
    prisma.shop.findMany({ select: { logoUrl: true } }),
    prisma.category.findMany({ select: { iconUrl: true } }),
    prisma.returnMedia.findMany({ select: { mediaUrl: true } }),
  ])

  const urls: string[] = []
  for (const v of venues) {
    if (Array.isArray(v.imageUrls)) {
      for (const u of v.imageUrls) if (typeof u === 'string') urls.push(u)
    }
  }
  for (const p of products) {
    urls.push(p.thumbnailUrl)
    if (Array.isArray(p.imageUrls)) {
      for (const u of p.imageUrls) if (typeof u === 'string') urls.push(u)
    }
  }
  for (const a of articles) {
    if (a.thumbnailUrl) urls.push(a.thumbnailUrl)
  }
  for (const s of shops) {
    if (s.logoUrl) urls.push(s.logoUrl)
  }
  for (const c of categories) {
    if (c.iconUrl) urls.push(c.iconUrl)
  }
  for (const m of returnMedia) {
    if (m.mediaUrl) urls.push(m.mediaUrl)
  }
  return urls
}

async function main(): Promise<void> {
  const isReset = process.argv.includes('--reset')
  const shouldCheckRemoteUrls = process.argv.includes('--check-urls')

  if (isReset) {
    console.log('Resetting all 27 database tables (RESTART IDENTITY CASCADE)...')
    await resetDatabaseTables(prisma)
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

  console.log('1/8 Seeding core users, referral links, and base audit logs...')
  const users = await seedUsers(prisma)

  console.log('2/8 Seeding core venues and courts...')
  const venues = await seedVenues(prisma, users)

  console.log('3/8 Seeding cleaned OpenStreetMap Vietnam venues...')
  const osmCount = await seedOsmVenues(prisma, users)
  console.log(`    Imported ${osmCount} OpenStreetMap venues.`)

  console.log('4/8 Seeding merged local venue dataset (if present)...')
  const mergedResult = await seedMergedVenues(prisma, users)
  console.log(
    `    Merged venues: created ${mergedResult.created}, skipped ${mergedResult.skippedExisting} existing.`,
  )

  console.log('5/8 Seeding shops, categories, core products, beverages, VN gear, and venue products...')
  const market = await seedMarketplace(prisma, users, venues)

  console.log('6/8 Seeding cleaned public sports products (DummyJSON)...')
  const publicProductsResult = await seedPublicProducts(prisma)
  console.log(
    `    Public products: created ${publicProductsResult.created}, skipped ${publicProductsResult.skippedExisting} existing.`,
  )

  console.log('7/8 Seeding core test vouchers, bookings, team matches, orders, payments, reviews, chats & SEO articles...')
  await seedTransactions(prisma, users, venues, market)
  await seedAnalytics(prisma, users, venues, market)

  console.log('8/8 Seeding 6-month deterministic history (users, bookings, orders, funnel, fraud, audit logs)...')
  await seedHistory(prisma)

  console.log('\nValidating seed URLs...')
  const allUrls = await collectAllSeededUrls()
  const urlReport = await validateSeedUrls(allUrls, {
    checkRemoteHttp: shouldCheckRemoteUrls,
  })
  console.log(
    `URL validation: ${urlReport.validCount}/${urlReport.totalChecked} valid${shouldCheckRemoteUrls ? ' (remote HTTP checked)' : ' (syntax + local files checked)'}.`,
  )
  if (urlReport.invalidIssues.length > 0) {
    console.warn('Invalid URL issues detected:', urlReport.invalidIssues.slice(0, 10))
  }

  await generateSeedStatsReport(prisma, { writeFile: true })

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
