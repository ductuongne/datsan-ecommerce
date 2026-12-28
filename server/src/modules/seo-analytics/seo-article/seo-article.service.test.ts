import type { Request } from 'express'
import { describe, it, expect, vi } from 'vitest'
import { ArticleStatus, SportType, UserRole } from '@/generated/prisma/client'
import { BadRequestError, ConflictError, NotFoundError } from '@/common/errors'

vi.mock('@/config/env.config', () => ({
  envConfig: {
    NODE_ENV: 'test',
  },
}))

vi.mock('@/database/redis', () => ({
  existsKey: vi.fn().mockResolvedValue(false),
  incrWithTtl: vi.fn().mockResolvedValue(1),
  setNxWithTtl: vi.fn().mockResolvedValue(true),
}))

vi.mock('./seo-article.repo')

import { existsKey, incrWithTtl, setNxWithTtl } from '@/database/redis'
import * as seoArticleRepo from './seo-article.repo'
import * as seoArticleService from './seo-article.service'

type ArticleDetail = NonNullable<Awaited<ReturnType<typeof seoArticleRepo.findArticleById>>>

function makeArticle(overrides: Partial<ArticleDetail> = {}): ArticleDetail {
  return {
    id: 1,
    authorId: 1,
    targetDistrict: 'Quận 7',
    sportType: SportType.FOOTBALL,
    title: 'Top 10 sân bóng đá cỏ nhân tạo Quận 7',
    slug: 'top-10-san-bong-da-co-nhan-tao-quan-7',
    content: '<p>Danh sách các sân bóng đá chất lượng cao tại Quận 7.</p>',
    thumbnailUrl: 'https://cdn.example.com/san-q7.jpg',
    seoMetadata: {
      metaTitle: 'Top 10 sân bóng đá cỏ nhân tạo Quận 7',
      metaDescription: 'Danh sách các sân bóng đá chất lượng cao tại Quận 7.',
      ogImage: 'https://cdn.example.com/san-q7.jpg',
    },
    viewCount: 10,
    status: ArticleStatus.PUBLISHED,
    publishedAt: new Date('2026-12-01T00:00:00.000Z'),
    author: { id: 1, fullName: 'Admin', avatarUrl: null },
    ...overrides,
  }
}

describe('seo-article.service', () => {
  describe('sanitizeArticleHtml', () => {
    it('loại bỏ thẻ script, iframe và thuộc tính onerror chống XSS nhưng giữ thẻ định dạng hợp lệ', () => {
      const dirty =
        '<h2>Giới thiệu</h2><p>Sân đẹp <img src="https://cdn.example.com/a.jpg" onerror="alert(1)" /></p><script>stealCookie()</script><a href="javascript:alert(2)">Click</a>'
      const clean = seoArticleService.sanitizeArticleHtml(dirty)

      expect(clean).toContain('<h2>Giới thiệu</h2>')
      expect(clean).toContain('https://cdn.example.com/a.jpg')
      expect(clean).not.toContain('<script')
      expect(clean).not.toContain('onerror')
      expect(clean).not.toContain('javascript:')
    })
  })

  describe('listArticles', () => {
    it('ép chỉ lọc bài PUBLISHED cho guest/USER và chuẩn hóa khoảng trắng targetDistrict', async () => {
      vi.mocked(seoArticleRepo.findArticles).mockResolvedValue({
        totalItems: 0,
        items: [],
      })

      const result = await seoArticleService.listArticles(
        {
          page: 2,
          limit: 10,
          targetDistrict: '  Quận   7  ',
          sportType: SportType.FOOTBALL,
          status: ArticleStatus.DRAFT,
          includeAll: true,
        },
        UserRole.USER,
      )

      expect(seoArticleRepo.findArticles).toHaveBeenCalledWith(
        {
          targetDistrict: 'Quận 7',
          sportType: SportType.FOOTBALL,
          status: ArticleStatus.PUBLISHED,
          search: undefined,
        },
        10,
        10,
      )
      expect(result.pagination).toEqual({ page: 2, limit: 10, totalItems: 0 })
    })

    it('cho phép ADMIN xem tất cả trạng thái khi includeAll=true hoặc lọc theo status chỉ định', async () => {
      vi.mocked(seoArticleRepo.findArticles).mockResolvedValue({
        totalItems: 2,
        items: [],
      })

      await seoArticleService.listArticles(
        { page: 1, limit: 12, includeAll: true },
        UserRole.ADMIN,
      )

      expect(seoArticleRepo.findArticles).toHaveBeenLastCalledWith(
        {
          targetDistrict: undefined,
          sportType: undefined,
          status: undefined,
          search: undefined,
        },
        0,
        12,
      )

      await seoArticleService.listArticles(
        { page: 1, limit: 12, status: ArticleStatus.DRAFT },
        UserRole.ADMIN,
      )

      expect(seoArticleRepo.findArticles).toHaveBeenLastCalledWith(
        {
          targetDistrict: undefined,
          sportType: undefined,
          status: ArticleStatus.DRAFT,
          search: undefined,
        },
        0,
        12,
      )
    })
  })

  describe('getArticleById & getArticleBySlug', () => {
    it('chặn người dùng thường xem bài DRAFT theo ID hoặc Slug', async () => {
      const draft = makeArticle({ status: ArticleStatus.DRAFT })
      vi.mocked(seoArticleRepo.findArticleById).mockResolvedValue(draft)
      vi.mocked(seoArticleRepo.findArticleBySlug).mockResolvedValue(draft)

      await expect(seoArticleService.getArticleById(1, UserRole.USER)).rejects.toThrow(
        NotFoundError,
      )
      await expect(
        seoArticleService.getArticleBySlug(draft.slug, UserRole.USER),
      ).rejects.toThrow(NotFoundError)
      expect(seoArticleRepo.incrementViewCount).not.toHaveBeenCalled()
    })

    it('cho phép ADMIN xem bài DRAFT mà không tăng viewCount', async () => {
      const draft = makeArticle({ status: ArticleStatus.DRAFT, viewCount: 0 })
      vi.mocked(seoArticleRepo.findArticleBySlug).mockResolvedValue(draft)

      const result = await seoArticleService.getArticleBySlug(draft.slug, UserRole.ADMIN)

      expect(result).toEqual(draft)
      expect(seoArticleRepo.incrementViewCount).not.toHaveBeenCalled()
    })

    it('không tăng viewCount khi khách hoặc USER đọc bài PUBLISHED qua getArticleBySlug (tách sang POST /view)', async () => {
      vi.mocked(seoArticleRepo.incrementViewCount).mockClear()
      const published = makeArticle({ id: 5, viewCount: 10, status: ArticleStatus.PUBLISHED })
      vi.mocked(seoArticleRepo.findArticleBySlug).mockResolvedValue(published)

      const result = await seoArticleService.getArticleBySlug(published.slug)

      expect(seoArticleRepo.incrementViewCount).not.toHaveBeenCalled()
      expect(result.viewCount).toBe(10)
    })
  })

  describe('createArticle', () => {
    const baseInput = {
      targetDistrict: '  Quận   Bình   Thạnh  ',
      sportType: SportType.BADMINTON,
      title: 'Kinh nghiệm đặt sân cầu lông Bình Thạnh',
      content: '<p>Hướng dẫn chọn sân cầu lông đẹp</p><script>alert("xss")</script>',
      thumbnailUrl: 'https://cdn.example.com/thumb.jpg',
      status: ArticleStatus.PUBLISHED,
    }

    it('sanitize HTML, tự sinh slug, chuẩn hóa district, điền seoMetadata mặc định và gán publishedAt khi PUBLISHED', async () => {
      const created = makeArticle({ id: 20 })
      vi.mocked(seoArticleRepo.findArticleSlugOwner).mockResolvedValue(null)
      vi.mocked(seoArticleRepo.createArticle).mockResolvedValue(created)

      const result = await seoArticleService.createArticle(1, baseInput)

      expect(seoArticleRepo.createArticle).toHaveBeenCalledWith(
        expect.objectContaining({
          authorId: 1,
          targetDistrict: 'Quận Bình Thạnh',
          sportType: SportType.BADMINTON,
          slug: 'kinh-nghiem-dat-san-cau-long-binh-thanh',
          content: '<p>Hướng dẫn chọn sân cầu lông đẹp</p>',
          publishedAt: expect.any(Date),
          seoMetadata: expect.objectContaining({
            metaTitle: 'Kinh nghiệm đặt sân cầu lông Bình Thạnh',
            metaDescription: 'Hướng dẫn chọn sân cầu lông đẹp',
            ogImage: 'https://cdn.example.com/thumb.jpg',
          }),
        }),
      )
      expect(result).toEqual(created)
    })

    it('ném ConflictError nếu slug bị trùng', async () => {
      vi.mocked(seoArticleRepo.findArticleSlugOwner).mockResolvedValue({
        id: 2,
        slug: 'kinh-nghiem-dat-san-cau-long-binh-thanh',
      })

      await expect(seoArticleService.createArticle(1, baseInput)).rejects.toThrow(
        ConflictError,
      )
    })

    it('ném BadRequestError nếu nội dung sau khi sanitize bị rỗng hoàn toàn (toàn thẻ script)', async () => {
      vi.mocked(seoArticleRepo.findArticleSlugOwner).mockResolvedValue(null)

      await expect(
        seoArticleService.createArticle(1, {
          ...baseInput,
          content: '<script>alert(1)</script><iframe src="https://evil.com"></iframe>',
        }),
      ).rejects.toThrow(BadRequestError)
      expect(seoArticleRepo.createArticle).not.toHaveBeenCalled()
    })
  })

  describe('updateArticle, updateArticleStatus & deleteArticle', () => {
    it('ném ConflictError khi cập nhật sang slug đã thuộc bài khác', async () => {
      vi.mocked(seoArticleRepo.findArticleById).mockResolvedValue(makeArticle({ id: 1 }))
      vi.mocked(seoArticleRepo.findArticleSlugOwner).mockResolvedValue({
        id: 9,
        slug: 'slug-trung',
      })

      await expect(
        seoArticleService.updateArticle(1, { slug: 'slug-trung' }),
      ).rejects.toThrow(ConflictError)
    })

    it('tự động gán publishedAt khi chuyển từ DRAFT sang PUBLISHED', async () => {
      const draft = makeArticle({ id: 3, status: ArticleStatus.DRAFT, publishedAt: null })
      const published = makeArticle({ id: 3, status: ArticleStatus.PUBLISHED })
      vi.mocked(seoArticleRepo.findArticleById).mockResolvedValue(draft)
      vi.mocked(seoArticleRepo.updateArticle).mockResolvedValue(published)

      await seoArticleService.updateArticleStatus(3, ArticleStatus.PUBLISHED)

      expect(seoArticleRepo.updateArticle).toHaveBeenCalledWith(3, {
        status: ArticleStatus.PUBLISHED,
        publishedAt: expect.any(Date),
      })
    })

    it('giữ nguyên publishedAt cũ khi đổi trạng thái bài đã từng xuất bản', async () => {
      const oldDate = new Date('2026-11-01T00:00:00.000Z')
      const published = makeArticle({
        id: 3,
        status: ArticleStatus.PUBLISHED,
        publishedAt: oldDate,
      })
      vi.mocked(seoArticleRepo.findArticleById).mockResolvedValue(published)
      vi.mocked(seoArticleRepo.updateArticle).mockResolvedValue(published)

      await seoArticleService.updateArticleStatus(3, ArticleStatus.ARCHIVED)

      expect(seoArticleRepo.updateArticle).toHaveBeenCalledWith(3, {
        status: ArticleStatus.ARCHIVED,
        publishedAt: oldDate,
      })
    })

    it('xóa bài viết thành công và ném NotFoundError nếu bài viết không tồn tại', async () => {
      vi.mocked(seoArticleRepo.findArticleById).mockResolvedValueOnce(null)
      await expect(seoArticleService.deleteArticle(404)).rejects.toThrow(NotFoundError)

      vi.mocked(seoArticleRepo.findArticleById).mockResolvedValueOnce(makeArticle({ id: 1 }))
      vi.mocked(seoArticleRepo.deleteArticle).mockResolvedValue(makeArticle({ id: 1 }))

      const result = await seoArticleService.deleteArticle(1)
      expect(result).toEqual({ message: 'Xóa bài viết SEO thành công' })
    })

    it('updateArticle giữ nguyên slug khi chỉ sửa title, sanitize content, chuẩn hóa district và chặn slug rỗng', async () => {
      const existing = makeArticle({ id: 1, slug: 'bai-cu', status: ArticleStatus.DRAFT, publishedAt: null })
      const updated = makeArticle({
        id: 1,
        title: 'Bài mới',
        slug: 'bai-cu',
        status: ArticleStatus.PUBLISHED,
      })
      vi.mocked(seoArticleRepo.findArticleById).mockResolvedValue(existing)
      vi.mocked(seoArticleRepo.updateArticle).mockResolvedValue(updated)

      const result = await seoArticleService.updateArticle(1, {
        title: 'Bài mới',
        targetDistrict: '  Quận   1  ',
        content: '<p>Nội dung chuẩn</p><script>bad()</script>',
        status: ArticleStatus.PUBLISHED,
      })

      expect(seoArticleRepo.updateArticle).toHaveBeenCalledWith(
        1,
        expect.objectContaining({
          title: 'Bài mới',
          targetDistrict: 'Quận 1',
          content: '<p>Nội dung chuẩn</p>',
          status: ArticleStatus.PUBLISHED,
          publishedAt: expect.any(Date),
        }),
      )
      expect(seoArticleRepo.updateArticle).toHaveBeenCalledWith(
        1,
        expect.not.objectContaining({ slug: expect.anything() }),
      )
      expect(result).toEqual(updated)

      await expect(
        seoArticleService.updateArticle(1, { slug: '   ' }),
      ).rejects.toThrow(BadRequestError)
    })

    it('getSitemapArticles trả về danh sách slug bài viết phục vụ sitemap', async () => {
      const rows = [
        {
          slug: 'san-bong-q7',
          targetDistrict: 'Quận 7',
          sportType: SportType.FOOTBALL,
          publishedAt: new Date('2026-12-01T00:00:00.000Z'),
        },
      ]
      vi.mocked(seoArticleRepo.findPublishedSitemapEntries).mockResolvedValue(rows)

      const result = await seoArticleService.getSitemapArticles()

      expect(result).toEqual(rows)
    })

    it('sanitizeArticleMarkdown chặn XSS lồng thẻ, event handler cách bằng / và entity out-of-range', () => {
      const payload =
        '# Tiêu đề\n<scr<script>ipt>alert(1)</scr</script>ipt><img src=x/onerror=alert(2)><a href="&#106;avascript:alert(3)">x</a>&#9999999999;'
      const cleaned = seoArticleService.sanitizeArticleMarkdown(payload)

      expect(cleaned).not.toMatch(/<script/i)
      expect(cleaned).not.toMatch(/onerror\s*=/i)
      expect(cleaned).not.toMatch(/javascript\s*:/i)
      expect(cleaned).toContain('# Tiêu đề')
    })

    it('getFullSitemap gộp đủ 4 nguồn và sinh landingPages không trùng lặp', async () => {
      const now = new Date('2026-12-20T00:00:00.000Z')
      vi.mocked(seoArticleRepo.findFullSitemapSources).mockResolvedValue({
        articles: [
          {
            slug: 'bai-1',
            targetDistrict: 'Quận 7',
            sportType: SportType.FOOTBALL,
            publishedAt: now,
          },
        ],
        venues: [
          {
            slug: 'san-a',
            province: 'TP. Hồ Chí Minh',
            district: 'Quận 7',
            createdAt: now,
            courts: [{ sportType: SportType.FOOTBALL }, { sportType: SportType.FOOTBALL }],
          },
          {
            slug: 'san-b',
            province: 'TP. Hồ Chí Minh',
            district: 'Quận 7',
            createdAt: now,
            courts: [{ sportType: SportType.FOOTBALL }],
          },
        ],
        shops: [{ slug: 'shop-a', createdAt: now }],
        products: [{ slug: 'prod-a', createdAt: now }],
      })

      const result = await seoArticleService.getFullSitemap()

      expect(result.articles).toHaveLength(1)
      expect(result.venues).toHaveLength(2)
      expect(result.shops).toHaveLength(1)
      expect(result.products).toHaveLength(1)
      expect(result.landingPages).toEqual([
        {
          province: 'TP. Hồ Chí Minh',
          district: 'Quận 7',
          sportType: SportType.FOOTBALL,
          canonicalPath: '/san/khu-vuc/quan-7/football',
          venueCount: 2,
          hasArticle: true,
        },
      ])
    })

    it('getDistrictSportLanding tính lowestPricePerHour, metaTitle/breadcrumbs và xử lý khi không có sân', async () => {
      vi.mocked(seoArticleRepo.findLandingPageSources).mockResolvedValueOnce({
        totalVenues: 1,
        venues: [
          {
            id: 1,
            name: 'Sân Q7 Arena',
            slug: 'san-q7-arena',
            province: 'TP. Hồ Chí Minh',
            district: 'Quận 7',
            fullAddress: '123 Nguyễn Thị Thập',
            latitude: 10.734 as never,
            longitude: 106.721 as never,
            imageUrls: ['https://cdn.example.com/a.jpg'],
            averageRating: 4.8 as never,
            reviewCount: 10,
            seoMetadata: {},
            courts: [
              { id: 10, sportType: SportType.PICKLEBALL, basePricePerHour: 150_000n },
            ],
          },
        ],
        articles: [],
        offPeakVouchers: [],
      })

      const filled = await seoArticleService.getDistrictSportLanding({
        province: 'TP. Hồ Chí Minh',
        district: 'Quận 7',
        sportType: SportType.PICKLEBALL,
        limit: 12,
      })

      expect(filled.summary).toEqual({ totalVenues: 1, lowestPricePerHour: '150000' })
      expect(filled.seo.canonicalPath).toBe('/san/khu-vuc/quan-7/pickleball')
      expect(filled.seo.breadcrumbs).toHaveLength(3)

      vi.mocked(seoArticleRepo.findLandingPageSources).mockResolvedValueOnce({
        totalVenues: 0,
        venues: [],
        articles: [],
        offPeakVouchers: [],
      })

      const empty = await seoArticleService.getDistrictSportLanding({
        district: 'Quận 7',
        limit: 12,
      })
      expect(empty.summary).toEqual({ totalVenues: 0, lowestPricePerHour: null })
      expect(empty.seo.canonicalPath).toBe('/san?district=Qu%E1%BA%ADn%207')

      vi.mocked(seoArticleRepo.findLandingPageSources).mockResolvedValueOnce({
        totalVenues: 0,
        venues: [],
        articles: [],
        offPeakVouchers: [],
      })

      const hcmFootball = await seoArticleService.getDistrictSportLanding({
        province: 'TP. Hồ Chí Minh',
        sportType: SportType.FOOTBALL,
        limit: 12,
      })
      expect(hcmFootball.seo.canonicalPath).toBe('/san/khu-vuc/ho-chi-minh/football')
    })
  })

  it('giữ nguyên Markdown blockquote đầu dòng và loại bỏ javascript: trong sanitizeArticleMarkdown', () => {
    const cleaned = seoArticleService.sanitizeArticleMarkdown(
      '> Trích dẫn\n[x](javascript:alert(1))',
    )
    expect(cleaned).toContain('> Trích dẫn')
    expect(cleaned).not.toMatch(/javascript:/i)
  })

  it('giữ nguyên ký tự & trong code block Markdown và vẫn chặn XSS', () => {
    const cleaned = seoArticleService.sanitizeArticleMarkdown(
      'Dùng `a && b` trong code\n```ts\nif (x && y) {}\n```<script>alert(1)</script>',
    )
    expect(cleaned).toContain('`a && b`')
    expect(cleaned).toContain('if (x && y) {}')
    expect(cleaned).not.toMatch(/<script/i)
  })

  describe('getArticleBySlug & recordArticleViewBySlug', () => {
    const makeReq = (sessionId?: string, ip = '203.0.113.10') =>
      ({
        headers: sessionId !== undefined ? { 'x-session-id': sessionId } : {},
        ip,
      }) as unknown as Request

    it('getArticleBySlug chỉ đọc thuần túy và không gọi incrementViewCount', async () => {
      vi.mocked(seoArticleRepo.incrementViewCount).mockClear()
      const article = makeArticle({ id: 5, status: ArticleStatus.PUBLISHED })
      vi.mocked(seoArticleRepo.findArticleBySlug).mockResolvedValueOnce(article)

      const result = await seoArticleService.getArticleBySlug('top-10-san')
      expect(result).toEqual(article)
      expect(seoArticleRepo.incrementViewCount).not.toHaveBeenCalled()
    })

    it('bỏ qua ADMIN, bài không tồn tại hoặc DRAFT mà không gọi Redis hay incrementViewCount', async () => {
      vi.mocked(seoArticleRepo.findArticleBySlug).mockClear()
      vi.mocked(seoArticleRepo.incrementViewCount).mockClear()
      vi.mocked(existsKey).mockClear()

      expect(
        await seoArticleService.recordArticleViewBySlug(
          'valid-slug',
          makeReq('valid-session-0001'),
          UserRole.ADMIN,
        ),
      ).toEqual({ counted: false })
      expect(seoArticleRepo.findArticleBySlug).not.toHaveBeenCalled()

      vi.mocked(seoArticleRepo.findArticleBySlug).mockResolvedValueOnce(null)
      expect(
        await seoArticleService.recordArticleViewBySlug('missing', makeReq('valid-session-0001')),
      ).toEqual({ counted: false })

      vi.mocked(seoArticleRepo.findArticleBySlug).mockResolvedValueOnce(
        makeArticle({ id: 2, status: ArticleStatus.DRAFT }),
      )
      expect(
        await seoArticleService.recordArticleViewBySlug('draft-slug', makeReq('valid-session-0001')),
      ).toEqual({ counted: false })

      expect(existsKey).not.toHaveBeenCalled()
      expect(seoArticleRepo.incrementViewCount).not.toHaveBeenCalled()
    })

    it('băm x-session-id hợp lệ thành 32 hex và fallback hash IP khi x-session-id không hợp lệ', async () => {
      vi.mocked(seoArticleRepo.incrementViewCount).mockClear()
      vi.mocked(setNxWithTtl).mockClear()
      vi.mocked(existsKey).mockResolvedValue(false)
      vi.mocked(incrWithTtl).mockResolvedValue(1)
      vi.mocked(setNxWithTtl).mockResolvedValue(true)
      vi.mocked(seoArticleRepo.findArticleBySlug).mockResolvedValue(
        makeArticle({ id: 7, status: ArticleStatus.PUBLISHED }),
      )
      vi.mocked(seoArticleRepo.incrementViewCount).mockResolvedValue({
        id: 7,
        viewCount: 11,
      })

      expect(
        await seoArticleService.recordArticleViewBySlug(
          'valid-slug',
          makeReq('sess-valid-1234567890'),
        ),
      ).toEqual({ counted: true })
      const validKey = vi.mocked(setNxWithTtl).mock.calls[0][0]
      expect(validKey).toMatch(/^seo:article:view:7:[0-9a-f]{32}$/)
      expect(validKey).not.toContain('sess-valid-1234567890')

      expect(
        await seoArticleService.recordArticleViewBySlug(
          'valid-slug',
          makeReq('bad:*key'),
        ),
      ).toEqual({ counted: true })
      const fallbackKey = vi.mocked(setNxWithTtl).mock.calls[1][0]
      expect(fallbackKey).toMatch(/^seo:article:view:7:[0-9a-f]{32}$/)
      expect(fallbackKey).not.toContain('bad')
      expect(fallbackKey).not.toContain('*')
      expect(seoArticleRepo.incrementViewCount).toHaveBeenCalledTimes(2)
    })

    it('bỏ qua khi existsKey=true, quota IP > 10, setNxWithTtl=false hoặc Redis lỗi', async () => {
      vi.mocked(seoArticleRepo.incrementViewCount).mockClear()
      vi.mocked(seoArticleRepo.findArticleBySlug).mockResolvedValue(
        makeArticle({ id: 7, status: ArticleStatus.PUBLISHED }),
      )

      vi.mocked(existsKey).mockResolvedValueOnce(true)
      expect(
        await seoArticleService.recordArticleViewBySlug('valid-slug', makeReq('valid-session-0001')),
      ).toEqual({ counted: false })

      vi.mocked(existsKey).mockResolvedValueOnce(false)
      vi.mocked(incrWithTtl).mockResolvedValueOnce(11)
      expect(
        await seoArticleService.recordArticleViewBySlug('valid-slug', makeReq('valid-session-0002')),
      ).toEqual({ counted: false })

      vi.mocked(existsKey).mockResolvedValueOnce(false)
      vi.mocked(incrWithTtl).mockResolvedValueOnce(2)
      vi.mocked(setNxWithTtl).mockResolvedValueOnce(false)
      expect(
        await seoArticleService.recordArticleViewBySlug('valid-slug', makeReq('valid-session-0003')),
      ).toEqual({ counted: false })

      vi.mocked(existsKey).mockRejectedValueOnce(new Error('Redis down'))
      expect(
        await seoArticleService.recordArticleViewBySlug('valid-slug', makeReq('valid-session-0004')),
      ).toEqual({ counted: false })

      expect(seoArticleRepo.incrementViewCount).not.toHaveBeenCalled()
    })
  })
})
