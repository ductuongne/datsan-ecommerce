import fs from 'node:fs/promises'
import path from 'node:path'
import type { SeedDbClient } from './helpers'

interface TableStatRow {
  table: string
  count: number
  minCreatedAt: string
  maxCreatedAt: string
}

async function safeDateRange(
  prisma: SeedDbClient,
  table: string,
  col: string,
): Promise<{ min: string; max: string }> {
  const rows = await prisma.$queryRawUnsafe<
    Array<{ min_dt: Date | null; max_dt: Date | null }>
  >(`SELECT MIN("${col}") AS min_dt, MAX("${col}") AS max_dt FROM "${table}"`)
  const minDt = rows[0]?.min_dt
  const maxDt = rows[0]?.max_dt
  return {
    min: minDt ? new Date(minDt).toISOString().slice(0, 10) : '-',
    max: maxDt ? new Date(maxDt).toISOString().slice(0, 10) : '-',
  }
}

export async function generateSeedStatsReport(
  prisma: SeedDbClient,
  options: { writeFile?: boolean } = { writeFile: true },
): Promise<{
  totalRecords: number
  tableStats: TableStatRow[]
  overlapCount: number
  invalidVoucherQuotaCount: number
}> {
  const tableSpecs: Array<{ table: string; countFn: () => Promise<number>; dateCol: string | null }> = [
    { table: 'User', countFn: () => prisma.user.count(), dateCol: 'createdAt' },
    { table: 'SecurityAuditLog', countFn: () => prisma.securityAuditLog.count(), dateCol: 'createdAt' },
    { table: 'Chat', countFn: () => prisma.chat.count(), dateCol: 'startedAt' },
    { table: 'Message', countFn: () => prisma.message.count(), dateCol: 'sendDate' },
    { table: 'Venue', countFn: () => prisma.venue.count(), dateCol: 'createdAt' },
    { table: 'Court', countFn: () => prisma.court.count(), dateCol: null },
    { table: 'Booking', countFn: () => prisma.booking.count(), dateCol: 'createdAt' },
    { table: 'TeamMatch', countFn: () => prisma.teamMatch.count(), dateCol: 'createdAt' },
    { table: 'TeamMatchMember', countFn: () => prisma.teamMatchMember.count(), dateCol: 'joinedAt' },
    { table: 'SplitPaymentShare', countFn: () => prisma.splitPaymentShare.count(), dateCol: 'expiresAt' },
    { table: 'PaymentTransaction', countFn: () => prisma.paymentTransaction.count(), dateCol: 'createdAt' },
    { table: 'Shop', countFn: () => prisma.shop.count(), dateCol: 'createdAt' },
    { table: 'Category', countFn: () => prisma.category.count(), dateCol: null },
    { table: 'Product', countFn: () => prisma.product.count(), dateCol: 'createdAt' },
    { table: 'VenueProduct', countFn: () => prisma.venueProduct.count(), dateCol: null },
    { table: 'Cart', countFn: () => prisma.cart.count(), dateCol: 'updatedAt' },
    { table: 'Order', countFn: () => prisma.order.count(), dateCol: 'createdAt' },
    { table: 'OrderItem', countFn: () => prisma.orderItem.count(), dateCol: null },
    { table: 'Review', countFn: () => prisma.review.count(), dateCol: 'createdAt' },
    { table: 'Voucher', countFn: () => prisma.voucher.count(), dateCol: 'startDate' },
    { table: 'VoucherRedemption', countFn: () => prisma.voucherRedemption.count(), dateCol: 'createdAt' },
    { table: 'ReferralLink', countFn: () => prisma.referralLink.count(), dateCol: 'createdAt' },
    { table: 'ReferralRecord', countFn: () => prisma.referralRecord.count(), dateCol: 'createdAt' },
    { table: 'SeoArticle', countFn: () => prisma.seoArticle.count(), dateCol: 'publishedAt' },
    { table: 'TrafficEventLog', countFn: () => prisma.trafficEventLog.count(), dateCol: 'createdAt' },
  ]

  const tableStats: TableStatRow[] = []
  let totalRecords = 0
  for (const spec of tableSpecs) {
    const count = await spec.countFn()
    totalRecords += count
    const range = spec.dateCol
      ? await safeDateRange(prisma, spec.table, spec.dateCol)
      : { min: '-', max: '-' }
    tableStats.push({
      table: spec.table,
      count,
      minCreatedAt: range.min,
      maxCreatedAt: range.max,
    })
  }

  // Distributions
  const [
    bookingByStatus,
    bookingBySport,
    bookingBySlotCategory,
    bookingByDistrict,
    orderByStatus,
    orderByChannel,
    paymentByStatus,
    paymentByType,
    paymentByErrorCode,
    auditByAction,
    auditBySeverity,
    reviewByRating,
    trafficByUtm,
    trafficByEvent,
    suspiciousClickCount,
    overlapRows,
    badVoucherRows,
  ] = await Promise.all([
    prisma.booking.groupBy({ by: ['status'], _count: { _all: true }, orderBy: { status: 'asc' } }),
    prisma.booking.groupBy({ by: ['sportType'], _count: { _all: true }, orderBy: { _count: { sportType: 'desc' } } }),
    prisma.booking.groupBy({ by: ['slotCategory'], _count: { _all: true }, orderBy: { slotCategory: 'asc' } }),
    prisma.booking.groupBy({ by: ['district'], _count: { _all: true }, orderBy: { _count: { district: 'desc' } }, take: 10 }),
    prisma.order.groupBy({ by: ['status'], _count: { _all: true }, orderBy: { status: 'asc' } }),
    prisma.order.groupBy({ by: ['channel'], _count: { _all: true }, orderBy: { channel: 'asc' } }),
    prisma.paymentTransaction.groupBy({ by: ['status'], _count: { _all: true }, orderBy: { status: 'asc' } }),
    prisma.paymentTransaction.groupBy({ by: ['transactionType'], _count: { _all: true }, orderBy: { _count: { transactionType: 'desc' } } }),
    prisma.paymentTransaction.groupBy({
      by: ['errorCode'],
      where: { errorCode: { not: null } },
      _count: { _all: true },
      orderBy: { _count: { errorCode: 'desc' } },
    }),
    prisma.securityAuditLog.groupBy({
      by: ['actionType'],
      _count: { _all: true },
      orderBy: { _count: { actionType: 'desc' } },
    }),
    prisma.securityAuditLog.groupBy({
      by: ['severity'],
      _count: { _all: true },
      orderBy: { severity: 'asc' },
    }),
    prisma.review.groupBy({
      by: ['rating'],
      _count: { _all: true },
      orderBy: { rating: 'desc' },
    }),
    prisma.$queryRaw<Array<{ source: string; count: number }>>`
      SELECT COALESCE(NULLIF(LOWER(TRIM("utmSource")), ''), 'direct') AS source, COUNT(*)::int AS count
      FROM "TrafficEventLog"
      GROUP BY 1
      ORDER BY 2 DESC
    `,
    prisma.trafficEventLog.groupBy({ by: ['eventType'], _count: { _all: true }, orderBy: { _count: { eventType: 'desc' } } }),
    prisma.trafficEventLog.count({ where: { isSuspiciousClick: true } }),
    prisma.$queryRaw<Array<{ cnt: number }>>`
      SELECT COUNT(*)::int AS cnt
      FROM "Booking" a
      JOIN "Booking" b
        ON a."courtId" = b."courtId"
       AND a."id" < b."id"
       AND a."bookingDate" = b."bookingDate"
       AND a."status" <> 'CANCELLED'
       AND b."status" <> 'CANCELLED'
       AND a."startTime" < b."endTime"
       AND a."endTime" > b."startTime"
    `,
    prisma.$queryRaw<Array<{ cnt: number }>>`
      SELECT COUNT(*)::int AS cnt
      FROM "Voucher"
      WHERE "usedCount" < 0 OR "usedCount" > "totalUsageLimit"
    `,
  ])

  const overlapCount = overlapRows[0]?.cnt ?? 0
  const invalidVoucherQuotaCount = badVoucherRows[0]?.cnt ?? 0

  console.log('\n=== DESCRIPTIVE STATS REPORT (25 PRISMA TABLES) ===')
  console.table(tableStats)
  console.log(`Total records across 25 tables: ${totalRecords}`)
  console.log(`Booking overlap violations: ${overlapCount}`)
  console.log(`Voucher quota violations: ${invalidVoucherQuotaCount}`)

  if (options.writeFile !== false) {
    const lines: string[] = [
      '# Báo Cáo Thống Kê Mô Tả Dữ Liệu Seed — DatSanVN',
      '',
      `> Tự động sinh bởi \`server/src/database/seeds/stats-report.ts\` vào lúc \`${new Date().toISOString()}\`.`,
      '> Phục vụ trực tiếp cho **Mục I.2.3** (mô tả dữ liệu thực nghiệm 6 tháng) trong báo cáo môn **Thương mại điện tử (ECOM430984)**.',
      '',
      '## 1. Tổng hợp 25 bảng Prisma',
      '',
      `- **Tổng số bản ghi toàn hệ thống:** \`${totalRecords.toLocaleString('vi-VN')}\``,
      `- **Số lỗi trùng lịch đặt sân (overlap):** \`${overlapCount}\``,
      `- **Số lỗi vượt hạn mức voucher:** \`${invalidVoucherQuotaCount}\``,
      `- **Số sự kiện click ảo (\`isSuspiciousClick = true\`):** \`${suspiciousClickCount}\``,
      '',
      '| Bảng (Model) | Số bản ghi | Từ ngày (min) | Đến ngày (max) |',
      '| --- | ---: | :---: | :---: |',
      ...tableStats.map(
        (r) => `| \`${r.table}\` | ${r.count} | ${r.minCreatedAt} | ${r.maxCreatedAt} |`,
      ),
      '',
      '## 2. Phân bố Booking theo trạng thái',
      '',
      '| Trạng thái | Số lượng |',
      '| --- | ---: |',
      ...bookingByStatus.map((r) => `| \`${r.status}\` | ${r._count._all} |`),
      '',
      '## 3. Phân bố Booking theo môn thể thao (`sportType`)',
      '',
      '| Môn thể thao | Số lượng |',
      '| --- | ---: |',
      ...bookingBySport.map((r) => `| \`${r.sportType}\` | ${r._count._all} |`),
      '',
      '## 4. Top 10 khu vực/quận đặt sân (`district`)',
      '',
      '| Quận / Huyện | Số booking |',
      '| --- | ---: |',
      ...bookingByDistrict.map((r) => `| ${r.district} | ${r._count._all} |`),
      '',
      '## 5. Phân bố Order theo trạng thái & kênh bán',
      '',
      '| Kênh bán (`channel`) | Số đơn |',
      '| --- | ---: |',
      ...orderByChannel.map((r) => `| \`${r.channel}\` | ${r._count._all} |`),
      '',
      '| Trạng thái (`status`) | Số đơn |',
      '| --- | ---: |',
      ...orderByStatus.map((r) => `| \`${r.status}\` | ${r._count._all} |`),
      '',
      '## 6. Phân bố Giao dịch thanh toán (`PaymentTransaction`)',
      '',
      '| Trạng thái | Số giao dịch |',
      '| --- | ---: |',
      ...paymentByStatus.map((r) => `| \`${r.status}\` | ${r._count._all} |`),
      '',
      '| Loại giao dịch (`transactionType`) | Số giao dịch |',
      '| --- | ---: |',
      ...paymentByType.map((r) => `| \`${r.transactionType}\` | ${r._count._all} |`),
      '',
      ...(paymentByErrorCode.length > 0
        ? [
            '| Mã lỗi thanh toán (`errorCode`) | Số giao dịch |',
            '| --- | ---: |',
            ...paymentByErrorCode.map((r) => `| \`${r.errorCode ?? '-'}\` | ${r._count._all} |`),
            '',
          ]
        : []),
      '## 6b. Khung giờ đặt sân (`slotCategory`) & Đánh giá (`Review`)',
      '',
      '| Khung giờ | Số booking |',
      '| --- | ---: |',
      ...bookingBySlotCategory.map((r) => `| \`${r.slotCategory}\` | ${r._count._all} |`),
      '',
      '| Số sao (`rating`) | Số đánh giá |',
      '| --- | ---: |',
      ...reviewByRating.map((r) => `| ${r.rating} ★ | ${r._count._all} |`),
      '',
      '## 6c. Phân bố Nhật ký An ninh (`SecurityAuditLog`)',
      '',
      '| Mức độ (`severity`) | Số log |',
      '| --- | ---: |',
      ...auditBySeverity.map((r) => `| \`${r.severity}\` | ${r._count._all} |`),
      '',
      '| Hành động (`actionType`) | Số log |',
      '| --- | ---: |',
      ...auditByAction.map((r) => `| \`${r.actionType}\` | ${r._count._all} |`),
      '',
      '## 7. Phân bố TrafficEventLog theo `utmSource` & `eventType`',
      '',
      '| Nguồn (`utmSource`) | Số sự kiện |',
      '| --- | ---: |',
      ...trafficByUtm.map((r) => `| \`${r.source}\` | ${r.count} |`),
      '',
      '| Loại sự kiện (`eventType`) | Số sự kiện |',
      '| --- | ---: |',
      ...trafficByEvent.map((r) => `| \`${r.eventType}\` | ${r._count._all} |`),
      '',
      '## 8. Nguồn dữ liệu',
      '',
      '- **Cụm sân thực tế tại Việt Nam:** OpenStreetMap (ODbL) qua Nominatim API (`data/osm-venues-vn.json`), đã làm sạch tên và chuẩn hóa tỉnh/thành theo `fullAddress`.',
      '- **Sản phẩm thể thao công khai:** DummyJSON (`data/sports-products.json`), đã loại bỏ 11 sản phẩm lệch ngữ cảnh (bóng chày, cricket, golf, bóng bầu dục Mỹ) và phân loại lại đúng danh mục.',
      '- **Nước uống, dụng cụ thể thao Việt Nam & dữ liệu lịch sử 6 tháng:** Sinh có kiểm soát bằng PRNG cố định (`mulberry32`, seed `20260430`) trong `marketplace.seed.ts` và `history.seed.ts`, tuân thủ 100% ràng buộc PostgreSQL.',
      '',
    ]

    const outPath = path.resolve(__dirname, 'data-stats-report.md')
    await fs.writeFile(outPath, lines.join('\n'), 'utf8')
    console.log(`Descriptive stats report saved to ${outPath}`)
  }

  return {
    totalRecords,
    tableStats,
    overlapCount,
    invalidVoucherQuotaCount,
  }
}
