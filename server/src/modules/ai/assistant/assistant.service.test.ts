import { describe, it, expect, vi, beforeEach } from 'vitest'
import {
  ChatStatus,
  ChatType,
  DiscountType,
  Prisma,
  SenderType,
  SkillLevel,
  SportType,
  VoucherAppliesTo,
  VoucherCategory,
} from '@/generated/prisma/client'

vi.mock('@/config/env.config', () => ({
  envConfig: {
    NODE_ENV: 'test',
  },
}))
vi.mock('@/common/logger', () => ({
  createLogger: () => ({
    debug: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  }),
}))
vi.mock('@/modules/engage-promo/chat/chat.service', () => ({
  getOrCreateAiAssistantChat: vi.fn(),
  appendChatMessageAndEmit: vi.fn(),
}))
vi.mock('./gemini.client', () => ({
  isGeminiAssistantEnabled: vi.fn().mockReturnValue(false),
  runGeminiAssistant: vi.fn(),
}))
vi.mock('./assistant.repo')

import {
  appendChatMessageAndEmit,
  getOrCreateAiAssistantChat,
} from '@/modules/engage-promo/chat/chat.service'
import * as assistantRepo from './assistant.repo'
import * as geminiClient from './gemini.client'
import * as assistantService from './assistant.service'

describe('assistant.service', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(geminiClient.isGeminiAssistantEnabled).mockReturnValue(false)
    vi.mocked(assistantRepo.findRecentChatMessages).mockResolvedValue([])
    vi.mocked(getOrCreateAiAssistantChat).mockResolvedValue({
      id: 99,
      userId: 50,
      venueId: null,
      shopId: null,
      chatType: ChatType.AI_ASSISTANT,
      status: ChatStatus.OPEN,
      startedAt: new Date('2026-12-14T10:00:00.000Z'),
      endedAt: null,
      user: { id: 50, fullName: 'Khách A', avatarUrl: null },
      venue: null,
      shop: null,
      messages: [],
    })
    vi.mocked(appendChatMessageAndEmit).mockImplementation(async (params) => ({
      id: params.senderType === SenderType.CUSTOMER ? 100n : 101n,
      chatId: params.chatId,
      senderId: params.senderId,
      senderType: params.senderType,
      content: params.content,
      metadata: (params.metadata ?? null) as Prisma.JsonValue,
      sendDate: new Date('2026-12-14T10:01:00.000Z'),
      isRead: false,
      sender: null,
    }))
  })

  describe('NLP helpers (detectSportType, detectBudgetVnd, detectDistrict, classifyIntent)', () => {
    it('nhận diện đúng môn thể thao từ tiếng Việt có dấu và không dấu', () => {
      expect(assistantService.detectSportType('Tìm sân bóng đá 7 người')).toBe(
        SportType.FOOTBALL,
      )
      expect(assistantService.detectSportType('Mua vợt cầu lông')).toBe(
        SportType.BADMINTON,
      )
      expect(assistantService.detectSportType('Sân pickleball gần đây')).toBe(
        SportType.PICKLEBALL,
      )
      expect(assistantService.detectSportType('Đặt sân quần vợt')).toBe(
        SportType.TENNIS,
      )
      expect(assistantService.detectSportType('Sân bóng rổ trong nhà')).toBe(
        SportType.BASKETBALL,
      )
      expect(assistantService.detectSportType('Thuê sân bóng chuyền')).toBe(
        SportType.VOLLEYBALL,
      )
      expect(assistantService.detectSportType('Xin chào')).toBeUndefined()
    })

    it('bóc tách đúng ngân sách theo đơn vị k, triệu và VND', () => {
      expect(assistantService.detectBudgetVnd('Sân dưới 300k')).toBe(300_000n)
      expect(assistantService.detectBudgetVnd('Vợt tầm 1.5tr')).toBe(1_500_000n)
      expect(assistantService.detectBudgetVnd('Giá 250.000đ')).toBe(250_000n)
      expect(assistantService.detectBudgetVnd('Sân đẹp')).toBeUndefined()
    })

    it('chuẩn hóa tên quận/huyện từ cách gõ viết tắt', () => {
      expect(assistantService.detectDistrict('Tìm sân Q.7 tối nay')).toBe(
        'Quận 7',
      )
      expect(assistantService.detectDistrict('Tìm sân Q2')).toBe('TP. Thủ Đức')
      expect(assistantService.detectDistrict('Sân cầu lông ở Thủ Đức')).toBe(
        'TP. Thủ Đức',
      )
      expect(assistantService.detectDistrict('Khu vực Bình Thạnh')).toBe(
        'Quận Bình Thạnh',
      )
      expect(assistantService.detectProvince('Tìm sân cầu lông Hà Nội')).toBe(
        'TP. Hà Nội',
      )
      expect(assistantService.detectProvince('Sân bóng đá ở TPHCM')).toBe(
        'TP. Hồ Chí Minh',
      )
    })

    it('phân loại đúng intent người dùng', () => {
      expect(
        assistantService.classifyIntent('Có mã giảm giá nào không?'),
      ).toBe('FIND_VOUCHER')
      expect(
        assistantService.classifyIntent('Tìm kèo ghép đội đá tối nay'),
      ).toBe('FIND_MATCH')
      expect(assistantService.classifyIntent('Mua vợt cầu lông Yonex')).toBe(
        'FIND_PRODUCT',
      )
      expect(assistantService.classifyIntent('Đặt sân bóng đá Quận 7')).toBe(
        'FIND_VENUE',
      )
      expect(assistantService.classifyIntent('Xin chào bạn ơi')).toBe(
        'GENERAL_HELP',
      )
    })
  })

  describe('askAssistant (Rule-based fallback)', () => {
    it('gợi ý cụm sân phù hợp và lưu metadata chuẩn JSON', async () => {
      vi.mocked(assistantRepo.findRecommendedVenues).mockResolvedValue([
        {
          id: 10,
          name: 'Sân Bóng Phú Mỹ',
          slug: 'san-bong-phu-my',
          district: 'Quận 7',
          province: 'TP. Hồ Chí Minh',
          fullAddress: '123 Huỳnh Tấn Phát',
          averageRating: new Prisma.Decimal('4.80'),
          reviewCount: 25,
          courts: [
            {
              id: 1,
              sportType: SportType.FOOTBALL,
              basePricePerHour: 250_000n,
            },
          ],
        },
      ])

      const result = await assistantService.askAssistant(50, {
        message: 'Tìm sân bóng đá Q.7 dưới 300k',
      })

      expect(assistantRepo.findRecommendedVenues).toHaveBeenCalledWith({
        sportType: SportType.FOOTBALL,
        province: undefined,
        district: 'Quận 7',
        maxPricePerHour: 300_000n,
        limit: 4,
      })
      expect(result.intent).toBe('FIND_VENUE')
      expect(result.assistantMessage.content).toContain('Sân Bóng Phú Mỹ')
    })

    it('lọc bỏ voucher hết lượt khi trả lời FIND_VOUCHER', async () => {
      vi.mocked(assistantRepo.findActivePublicVouchers).mockResolvedValue([
        {
          id: 1,
          code: 'EXHAUSTED',
          voucherCategory: VoucherCategory.GENERAL,
          appliesTo: VoucherAppliesTo.BOTH,
          discountType: DiscountType.FIXED_AMOUNT,
          discountValue: 50_000n,
          minOrderValue: 100_000n,
          maxDiscountAmt: null,
          totalUsageLimit: 10,
          usedCount: 10,
          endDate: new Date('2026-12-31T00:00:00.000Z'),
        },
        {
          id: 2,
          code: 'OFFPEAK20',
          voucherCategory: VoucherCategory.OFF_PEAK,
          appliesTo: VoucherAppliesTo.BOOKING,
          discountType: DiscountType.PERCENTAGE,
          discountValue: 20n,
          minOrderValue: 100_000n,
          maxDiscountAmt: 50_000n,
          totalUsageLimit: 100,
          usedCount: 5,
          endDate: new Date('2026-12-31T00:00:00.000Z'),
        },
      ])

      const result = await assistantService.askAssistant(50, {
        message: 'Cho mình xem mã giảm giá hôm nay',
      })

      expect(result.intent).toBe('FIND_VOUCHER')
      expect(result.assistantMessage.content).toContain('OFFPEAK20')
      expect(result.assistantMessage.content).not.toContain('EXHAUSTED')
    })

    it('gợi ý kèo ghép đội công khai cho intent FIND_MATCH', async () => {
      vi.mocked(assistantRepo.findOpenPublicMatches).mockResolvedValue([
        {
          id: 7,
          hostTeamName: 'FC Bình Thạnh',
          sportType: SportType.FOOTBALL,
          skillLevel: SkillLevel.INTERMEDIATE,
          province: 'TP. Hồ Chí Minh',
          district: 'Quận Bình Thạnh',
          matchDate: new Date('2026-12-15T00:00:00.000Z'),
          preferredStartTime: new Date('1970-01-01T19:00:00.000Z'),
          preferredEndTime: new Date('1970-01-01T20:30:00.000Z'),
          hostSlots: 5,
          targetSlots: 10,
          currentSlots: 5,
          inviteCode: 'MATCH-1234',
          matchDeadline: new Date('2026-12-15T18:00:00.000Z'),
          booking: null,
        },
      ])

      const result = await assistantService.askAssistant(50, {
        message: 'Tìm kèo ghép đội bóng đá Bình Thạnh',
      })

      expect(result.intent).toBe('FIND_MATCH')
      expect(result.assistantMessage.content).toContain('FC Bình Thạnh')
    })
  })

  describe('askAssistant (Gemini Tool-based RAG)', () => {
    it('gọi Gemini kèm lịch sử hội thoại, thực thi tool search_venues và gắn cards vào metadata', async () => {
      vi.mocked(geminiClient.isGeminiAssistantEnabled).mockReturnValue(true)
      vi.mocked(assistantRepo.findRecentChatMessages).mockResolvedValue([
        {
          id: 90n,
          senderType: SenderType.CUSTOMER,
          content: 'Mình ở Bình Thạnh',
        },
        {
          id: 91n,
          senderType: SenderType.AI_BOT,
          content: 'Bạn muốn tìm sân môn gì tại Bình Thạnh ạ?',
        },
      ])
      vi.mocked(assistantRepo.findRecommendedVenues).mockResolvedValue([
        {
          id: 12,
          name: 'CLB Cầu Lông Bình Thạnh Pro',
          slug: 'clb-cau-long-binh-thanh-pro',
          district: 'Quận Bình Thạnh',
          province: 'TP. Hồ Chí Minh',
          fullAddress: '210 Điện Biên Phủ',
          averageRating: new Prisma.Decimal('4.90'),
          reviewCount: 15,
          courts: [
            {
              id: 3,
              sportType: SportType.BADMINTON,
              basePricePerHour: 120_000n,
            },
          ],
        },
      ])
      vi.mocked(geminiClient.runGeminiAssistant).mockImplementation(
        async ({ executeTool }) => {
          const toolRes = await executeTool('search_venues', {
            sportType: 'BADMINTON',
            district: 'Bình Thạnh',
            maxPricePerHour: 150000,
          })
          expect(toolRes.n).toBe(1)
          expect(toolRes.items).toEqual([
            'CLB Cầu Lông Bình Thạnh Pro (Quận Bình Thạnh) 120k/h',
          ])
          return {
            text: 'Gợi ý bạn **CLB Cầu Lông Bình Thạnh Pro** giá từ 120.000đ/giờ nhé!',
            model: 'gemini-3.5-flash-lite',
            toolCallsCount: 1,
            promptTokens: 320,
            outputTokens: 45,
          }
        },
      )

      const result = await assistantService.askAssistant(50, {
        message: 'Tìm sân cầu lông dưới 150k',
      })

      expect(assistantRepo.findRecentChatMessages).toHaveBeenCalledWith(
        99,
        4,
        100n,
      )
      expect(assistantRepo.findRecommendedVenues).toHaveBeenCalledWith({
        sportType: SportType.BADMINTON,
        province: undefined,
        district: 'Quận Bình Thạnh',
        maxPricePerHour: 150_000n,
        sortBy: 'rating',
        limit: 4,
      })
      expect(result.intent).toBe('FIND_VENUE')
      expect(result.assistantMessage.content).toContain(
        'CLB Cầu Lông Bình Thạnh Pro',
      )
      expect(appendChatMessageAndEmit).toHaveBeenLastCalledWith(
        expect.objectContaining({
          metadata: expect.objectContaining({
            intent: 'FIND_VENUE',
            cards: [
              expect.objectContaining({
                id: 12,
                slug: 'clb-cau-long-binh-thanh-pro',
                minPricePerHour: '120000',
              }),
            ],
          }),
        }),
      )
    })

    it('trả lời câu hỏi chính sách trực tiếp từ Gemini mà không gọi DB thừa', async () => {
      vi.mocked(geminiClient.isGeminiAssistantEnabled).mockReturnValue(true)
      vi.mocked(geminiClient.runGeminiAssistant).mockResolvedValue({
        text: 'DatSanVN giữ chỗ 10 phút và hỗ trợ tự hủy hoàn ví trong 60 phút sau khi thanh toán.',
        model: 'gemini-3.5-flash-lite',
        toolCallsCount: 0,
        promptTokens: 250,
        outputTokens: 30,
      })

      const result = await assistantService.askAssistant(50, {
        message: 'Đặt sân rồi có hủy hoàn tiền được không?',
      })

      expect(result.intent).toBe('GENERAL_HELP')
      expect(assistantRepo.findRecommendedVenues).not.toHaveBeenCalled()
      expect(assistantRepo.findRecommendedProducts).not.toHaveBeenCalled()
      expect(result.assistantMessage.content).toContain('60 phút')
    })

    it('bypass Gemini (0 token) cho câu chào hỏi và nút bấm gợi ý nhanh', async () => {
      vi.mocked(geminiClient.isGeminiAssistantEnabled).mockReturnValue(true)
      vi.mocked(geminiClient.runGeminiAssistant).mockClear()
      vi.mocked(assistantRepo.findActivePublicVouchers).mockResolvedValue([])

      await assistantService.askAssistant(50, {
        message: 'Xin chào!',
      })
      await assistantService.askAssistant(50, {
        message: 'Xem mã giảm giá hôm nay',
      })

      expect(geminiClient.runGeminiAssistant).not.toHaveBeenCalled()
    })

    it('tự động fallback về rule-based NLP khi Gemini timeout hoặc quá quota', async () => {
      vi.mocked(geminiClient.isGeminiAssistantEnabled).mockReturnValue(true)
      vi.mocked(geminiClient.runGeminiAssistant).mockRejectedValue(
        new Error('429 RESOURCE_EXHAUSTED'),
      )
      vi.mocked(assistantRepo.findRecommendedProducts).mockResolvedValue([
        {
          id: 20,
          name: 'Vợt Yonex Astrox 77',
          slug: 'vot-yonex-astrox-77',
          brandName: 'Yonex',
          sportType: SportType.BADMINTON,
          specs: '4U/G5',
          salePrice: 1_800_000n,
          thumbnailUrl: '/images/product-racket.png',
          averageRating: new Prisma.Decimal('4.90'),
          reviewCount: 10,
          shop: { id: 5, name: 'Shop Cầu Lông', district: 'Quận 7' },
        },
      ])

      const result = await assistantService.askAssistant(50, {
        message: 'Mua vợt cầu lông Yonex dưới 2 triệu',
      })

      expect(result.intent).toBe('FIND_PRODUCT')
      expect(result.assistantMessage.content).toContain('Vợt Yonex Astrox 77')
    })
  })

  describe('getRecommendations & getActiveAiSession', () => {
    it('getActiveAiSession gọi getOrCreateAiAssistantChat', async () => {
      const session = await assistantService.getActiveAiSession(50)
      expect(getOrCreateAiAssistantChat).toHaveBeenCalledWith(
        50,
        undefined,
        undefined,
      )
      expect(session.id).toBe(99)
    })

    it('getRecommendations gọi song song gợi ý sân và sản phẩm', async () => {
      vi.mocked(assistantRepo.findRecommendedVenues).mockResolvedValue([])
      vi.mocked(assistantRepo.findRecommendedProducts).mockResolvedValue([])
      const result = await assistantService.getRecommendations({
        sportType: SportType.PICKLEBALL,
        district: '  Quận   7 ',
        maxPrice: 500_000n,
        limit: 5,
      })
      expect(assistantRepo.findRecommendedVenues).toHaveBeenCalledWith({
        sportType: SportType.PICKLEBALL,
        district: 'Quận 7',
        maxPricePerHour: 500_000n,
        limit: 5,
      })
      expect(result).toEqual({ venues: [], products: [] })
    })
  })
})