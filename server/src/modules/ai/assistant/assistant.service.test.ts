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

vi.mock('@/modules/engage-promo/chat/chat.service', () => ({
  getOrCreateAiAssistantChat: vi.fn(),
  appendChatMessageAndEmit: vi.fn(),
}))

vi.mock('./assistant.repo')

import {
  appendChatMessageAndEmit,
  getOrCreateAiAssistantChat,
} from '@/modules/engage-promo/chat/chat.service'
import * as assistantRepo from './assistant.repo'
import * as assistantService from './assistant.service'

describe('assistant.service', () => {
  beforeEach(() => {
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
      expect(assistantService.detectSportType('Tìm sân bóng đá 7 người')).toBe(SportType.FOOTBALL)
      expect(assistantService.detectSportType('Mua vợt cầu lông')).toBe(SportType.BADMINTON)
      expect(assistantService.detectSportType('Sân pickleball gần đây')).toBe(SportType.PICKLEBALL)
      expect(assistantService.detectSportType('Đặt sân quần vợt')).toBe(SportType.TENNIS)
      expect(assistantService.detectSportType('Sân bóng rổ trong nhà')).toBe(SportType.BASKETBALL)
      expect(assistantService.detectSportType('Thuê sân bóng chuyền')).toBe(SportType.VOLLEYBALL)
      expect(assistantService.detectSportType('Xin chào')).toBeUndefined()
    })

    it('bóc tách đúng ngân sách theo đơn vị k, triệu và VND', () => {
      expect(assistantService.detectBudgetVnd('Sân dưới 300k')).toBe(300_000n)
      expect(assistantService.detectBudgetVnd('Vợt tầm 1.5tr')).toBe(1_500_000n)
      expect(assistantService.detectBudgetVnd('Giá 250.000đ')).toBe(250_000n)
      expect(assistantService.detectBudgetVnd('Sân đẹp')).toBeUndefined()
    })

    it('chuẩn hóa tên quận/huyện từ cách gõ viết tắt', () => {
      expect(assistantService.detectDistrict('Tìm sân Q.7 tối nay')).toBe('Quận 7')
      expect(assistantService.detectDistrict('Tìm sân Q2')).toBe('TP. Thủ Đức')
      expect(assistantService.detectDistrict('Tìm sân quận 9')).toBe('TP. Thủ Đức')
      expect(assistantService.detectDistrict('Sân cầu lông ở Thủ Đức')).toBe('TP. Thủ Đức')
      expect(assistantService.detectDistrict('Khu vực Bình Thạnh')).toBe('Quận Bình Thạnh')
      expect(assistantService.detectDistrict('Sân bóng ở Bình Thủy')).toBe('Quận Bình Thủy')
      expect(assistantService.detectDistrict('Sân bóng đá Biên Hòa')).toBe('TP. Biên Hòa')
      expect(assistantService.detectDistrict('Sân ở Hải An')).toBe('Quận Hải An')
      expect(assistantService.detectDistrict('Sân cầu lông Nha Trang')).toBe('TP. Nha Trang')
      expect(assistantService.detectDistrict('Sân Pickleball Vũng Tàu')).toBe('TP. Vũng Tàu')
      expect(assistantService.detectDistrict('Sân bóng đá Đông Anh')).toBe('Huyện Đông Anh')
      expect(assistantService.detectDistrict('Tìm sân đẹp')).toBeUndefined()
      expect(assistantService.detectProvince('Tìm sân cầu lông Hà Nội')).toBe('TP. Hà Nội')
      expect(assistantService.detectProvince('Sân bóng đá ở TPHCM')).toBe('TP. Hồ Chí Minh')
      expect(assistantService.detectProvince('Sân tennis Đà Nẵng')).toBe('TP. Đà Nẵng')
      expect(assistantService.detectProvince('Tìm sân đẹp')).toBeUndefined()
    })

    it('phân loại đúng intent người dùng', () => {
      expect(assistantService.classifyIntent('Có mã giảm giá nào không?')).toBe('FIND_VOUCHER')
      expect(assistantService.classifyIntent('Tìm kèo ghép đội đá tối nay')).toBe('FIND_MATCH')
      expect(assistantService.classifyIntent('Mua vợt cầu lông Yonex')).toBe('FIND_PRODUCT')
      expect(assistantService.classifyIntent('Đặt sân bóng đá Quận 7')).toBe('FIND_VENUE')
      expect(assistantService.classifyIntent('Tìm sân bóng đá có cho thuê bóng')).toBe('FIND_VENUE')
      expect(assistantService.classifyIntent('Xin chào bạn ơi')).toBe('GENERAL_HELP')
    })
  })

  describe('askAssistant', () => {
    it('gợi ý cụm sân phù hợp, lưu cả tin nhắn CUSTOMER và AI_BOT kèm metadata chuẩn JSON', async () => {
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
          courts: [{ id: 1, sportType: SportType.FOOTBALL, basePricePerHour: 250_000n }],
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
      expect(appendChatMessageAndEmit).toHaveBeenNthCalledWith(
        1,
        expect.objectContaining({
          chatId: 99,
          userId: 50,
          senderId: 50,
          senderType: SenderType.CUSTOMER,
        }),
      )
      expect(appendChatMessageAndEmit).toHaveBeenNthCalledWith(
        2,
        expect.objectContaining({
          chatId: 99,
          userId: 50,
          senderId: null,
          senderType: SenderType.AI_BOT,
          content: expect.stringContaining('Sân Bóng Phú Mỹ'),
          metadata: expect.objectContaining({
            intent: 'FIND_VENUE',
            cards: [
              expect.objectContaining({
                id: 10,
                minPricePerHour: '250000',
              }),
            ],
          }),
        }),
      )
      expect(result.intent).toBe('FIND_VENUE')
      expect(result.chatId).toBe(99)
    })

    it('nhận diện tỉnh/thành khi không có quận và truyền province xuống repo', async () => {
      vi.mocked(assistantRepo.findRecommendedVenues).mockResolvedValue([])

      const result = await assistantService.askAssistant(50, {
        message: 'Tìm sân cầu lông Hà Nội',
      })

      expect(assistantRepo.findRecommendedVenues).toHaveBeenCalledWith({
        sportType: SportType.BADMINTON,
        province: 'TP. Hà Nội',
        district: undefined,
        maxPricePerHour: undefined,
        limit: 4,
      })
      expect(appendChatMessageAndEmit).toHaveBeenNthCalledWith(
        2,
        expect.objectContaining({
          metadata: expect.objectContaining({
            detectedFilters: expect.objectContaining({
              sportType: SportType.BADMINTON,
              province: 'TP. Hà Nội',
            }),
          }),
        }),
      )
      expect(result.intent).toBe('FIND_VENUE')
    })

    it('gợi ý sản phẩm theo thương hiệu trích xuất và ngân sách', async () => {
      vi.mocked(assistantRepo.findRecommendedProducts).mockResolvedValue([
        {
          id: 20,
          name: 'Vợt Yonex Astrox 77',
          slug: 'vot-yonex-astrox-77',
          brandName: 'Yonex',
          sportType: SportType.BADMINTON,
          specs: '4U/G5',
          salePrice: 1_800_000n,
          thumbnailUrl: 'https://cdn.example.com/vot.jpg',
          averageRating: new Prisma.Decimal('4.90'),
          reviewCount: 10,
          shop: { id: 5, name: 'Shop Cầu Lông', district: 'Quận 7' },
        },
      ])

      const result = await assistantService.askAssistant(50, {
        message: 'Tư vấn mua vợt cầu lông Yonex dưới 2 triệu',
      })

      expect(assistantRepo.findRecommendedProducts).toHaveBeenCalledWith({
        sportType: SportType.BADMINTON,
        keyword: 'yonex',
        maxPrice: 2_000_000n,
        limit: 4,
      })
      expect(result.intent).toBe('FIND_PRODUCT')
      expect(result.assistantMessage.content).toContain('Vợt Yonex Astrox 77')
    })

    it('lọc bỏ voucher đã hết lượt (usedCount >= totalUsageLimit) khi trả lời intent FIND_VOUCHER', async () => {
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

    it('trả lời lời chào hướng dẫn cho intent GENERAL_HELP mà không truy vấn DB thừa', async () => {
      const result = await assistantService.askAssistant(50, {
        message: 'Xin chào',
      })

      expect(result.intent).toBe('GENERAL_HELP')
      expect(assistantRepo.findRecommendedVenues).not.toHaveBeenCalled()
      expect(assistantRepo.findRecommendedProducts).not.toHaveBeenCalled()
    })
  })

  describe('getRecommendations', () => {
    it('chuẩn hóa district và gọi song song gợi ý sân + sản phẩm', async () => {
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
      expect(assistantRepo.findRecommendedProducts).toHaveBeenCalledWith({
        sportType: SportType.PICKLEBALL,
        maxPrice: 500_000n,
        limit: 5,
      })
      expect(result).toEqual({ venues: [], products: [] })
    })
  })

  describe('getActiveAiSession & các nhánh rỗng', () => {
    it('getActiveAiSession gọi getOrCreateAiAssistantChat cho user đang đăng nhập', async () => {
      const session = await assistantService.getActiveAiSession(50)

      expect(getOrCreateAiAssistantChat).toHaveBeenCalledWith(50, undefined, undefined)
      expect(session.id).toBe(99)
    })

    it('trả về thông báo gợi ý thay thế khi không tìm thấy sân, sản phẩm, voucher hoặc kèo phù hợp', async () => {
      vi.mocked(assistantRepo.findRecommendedVenues).mockResolvedValue([])
      vi.mocked(assistantRepo.findRecommendedProducts).mockResolvedValue([])
      vi.mocked(assistantRepo.findActivePublicVouchers).mockResolvedValue([])
      vi.mocked(assistantRepo.findOpenPublicMatches).mockResolvedValue([])

      const venueEmpty = await assistantService.askAssistant(50, { message: 'Tìm sân bóng đá' })
      const productEmpty = await assistantService.askAssistant(50, { message: 'Mua vợt' })
      const voucherEmpty = await assistantService.askAssistant(50, { message: 'Mã giảm giá' })
      const matchEmpty = await assistantService.askAssistant(50, { message: 'Tìm kèo tối nay' })

      expect(venueEmpty.assistantMessage.content).toContain('Hiện chưa tìm thấy cụm sân phù hợp')
      expect(productEmpty.assistantMessage.content).toContain('Mình chưa tìm thấy sản phẩm đúng với yêu cầu hiện tại')
      expect(voucherEmpty.assistantMessage.content).toContain('Hiện tại chưa có mã khuyến mãi công khai nào đang mở')
      expect(matchEmpty.assistantMessage.content).toContain('Hiện chưa có kèo ghép đội')
    })

    it('detectProvince tránh false positive từ chuỗi tiếng Việt thường và giữ các tỉnh sáp nhập', () => {
      expect(assistantService.detectProvince('Tìm sân bóng đá hn')).toBeUndefined()
      expect(assistantService.detectProvince('Hướng dẫn dn')).toBeUndefined()
      expect(assistantService.detectProvince('Tất cả màu áo đấu')).toBeUndefined()
      expect(assistantService.detectProvince('Mình làm đồng đội nhé')).toBeUndefined()
      expect(assistantService.detectProvince('Sơn lại vạch sân')).toBeUndefined()
      expect(assistantService.detectProvince('Tìm sân ở HN')).toBe('TP. Hà Nội')
      expect(assistantService.detectProvince('Tìm kèo tại DN')).toBe('TP. Đà Nẵng')
      expect(assistantService.detectProvince('Sân bóng đá Bà Rịa Vũng Tàu')).toBe(
        'TP. Hồ Chí Minh',
      )
    })
  })
})
