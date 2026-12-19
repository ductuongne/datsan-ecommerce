import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { Request } from 'express'
import {
  ChatStatus,
  ChatType,
  SecurityActionType,
  SenderType,
  SeverityLevel,
  ShopStatus,
  UserRole,
  VenueStatus,
} from '@/generated/prisma/client'
import { BadRequestError, ForbiddenError, NotFoundError } from '@/common/errors'

const { fakeTx } = vi.hoisted(() => ({
  fakeTx: {
    $executeRaw: vi.fn().mockResolvedValue(1),
  },
}))

vi.mock('@/database/prisma', () => ({
  prisma: {
    $transaction: vi.fn(async (cb: (tx: typeof fakeTx) => unknown) => cb(fakeTx)),
  },
}))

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

vi.mock('@/common/websocket', () => ({
  getIO: vi.fn(),
}))

vi.mock('@/middlewares/interceptors/audit-log.interceptor', () => ({
  recordSecurityAuditLog: vi.fn().mockResolvedValue(undefined),
}))

vi.mock('./chat.repo')

import { getIO } from '@/common/websocket'
import { recordSecurityAuditLog } from '@/middlewares/interceptors/audit-log.interceptor'
import * as chatRepo from './chat.repo'
import * as chatService from './chat.service'

type ChatDetail = NonNullable<Awaited<ReturnType<typeof chatRepo.findChatById>>>
type MessageDetail = Awaited<ReturnType<typeof chatRepo.createMessage>>

const fakeReq = {
  method: 'POST',
  originalUrl: '/api/v1/engage-promo/chats/1/messages',
  headers: {},
  ip: '127.0.0.1',
} as unknown as Request

function makeChat(overrides: Partial<ChatDetail> = {}): ChatDetail {
  return {
    id: 1,
    userId: 50,
    venueId: 10,
    shopId: null,
    chatType: ChatType.VENUE_SUPPORT,
    status: ChatStatus.OPEN,
    startedAt: new Date('2026-12-14T10:00:00.000Z'),
    endedAt: null,
    user: { id: 50, fullName: 'Khách A', avatarUrl: null },
    venue: { id: 10, ownerId: 20, name: 'Sân Phú Mỹ', slug: 'san-phu-my' },
    shop: null,
    messages: [],
    ...overrides,
  }
}

function makeMessage(overrides: Partial<MessageDetail> = {}): MessageDetail {
  return {
    id: 1001n,
    chatId: 1,
    senderId: 50,
    senderType: SenderType.CUSTOMER,
    content: 'Sân tối nay 19h còn trống không ạ?',
    metadata: null,
    sendDate: new Date('2026-12-14T10:05:00.000Z'),
    isRead: false,
    sender: { id: 50, fullName: 'Khách A', avatarUrl: null },
    ...overrides,
  }
}

describe('chat.service', () => {
  const emitMock = vi.fn()
  const toMock = vi.fn(() => ({ emit: emitMock }))

  beforeEach(() => {
    vi.mocked(getIO).mockReturnValue({ to: toMock } as unknown as ReturnType<typeof getIO>)
  })

  describe('openOrGetChat', () => {
    it('chặn chủ sân tự mở chat VENUE_SUPPORT với sân của chính mình', async () => {
      vi.mocked(chatRepo.findVenueById).mockResolvedValue({
        id: 10,
        ownerId: 20,
        name: 'Sân Phú Mỹ',
        status: VenueStatus.ACTIVE,
      })

      await expect(
        chatService.openOrGetChat(20, { chatType: ChatType.VENUE_SUPPORT, venueId: 10 }),
      ).rejects.toThrow(BadRequestError)
    })

    it('tái sử dụng phiên chat OPEN hiện có thay vì tạo mới', async () => {
      const existing = makeChat({ id: 7 })
      vi.mocked(chatRepo.findVenueById).mockResolvedValue({
        id: 10,
        ownerId: 20,
        name: 'Sân Phú Mỹ',
        status: VenueStatus.ACTIVE,
      })
      vi.mocked(chatRepo.findOpenChat).mockResolvedValue(existing)

      const result = await chatService.openOrGetChat(50, {
        chatType: ChatType.VENUE_SUPPORT,
        venueId: 10,
      })

      expect(chatRepo.createChat).not.toHaveBeenCalled()
      expect(result).toEqual(existing)
    })

    it('tạo phiên SHOP_SUPPORT mới khi chưa có hội thoại đang mở', async () => {
      const created = makeChat({
        id: 8,
        venueId: null,
        shopId: 3,
        chatType: ChatType.SHOP_SUPPORT,
        venue: null,
        shop: { id: 3, ownerId: 30, name: 'Shop Cầu Lông', slug: 'shop-cau-long', logoUrl: '' },
      })
      vi.mocked(chatRepo.findShopById).mockResolvedValue({
        id: 3,
        ownerId: 30,
        name: 'Shop Cầu Lông',
        status: ShopStatus.ACTIVE,
      })
      vi.mocked(chatRepo.findOpenChat).mockResolvedValue(null)
      vi.mocked(chatRepo.createChat).mockResolvedValue(created)

      const result = await chatService.openOrGetChat(50, {
        chatType: ChatType.SHOP_SUPPORT,
        shopId: 3,
      })

      expect(chatRepo.createChat).toHaveBeenCalledWith(
        {
          userId: 50,
          chatType: ChatType.SHOP_SUPPORT,
          venueId: null,
          shopId: 3,
        },
        fakeTx,
      )
      expect(result).toEqual(created)
    })

    it('chặn mở chat khi cụm sân hoặc cửa hàng không ở trạng thái ACTIVE', async () => {
      vi.mocked(chatRepo.findVenueById).mockResolvedValue({
        id: 10,
        ownerId: 20,
        name: 'Sân Tạm Ngưng',
        status: VenueStatus.SUSPENDED,
      })
      await expect(
        chatService.openOrGetChat(50, { chatType: ChatType.VENUE_SUPPORT, venueId: 10 }),
      ).rejects.toThrow(BadRequestError)

      vi.mocked(chatRepo.findShopById).mockResolvedValue({
        id: 3,
        ownerId: 30,
        name: 'Shop Tạm Ngưng',
        status: ShopStatus.SUSPENDED,
      })
      await expect(
        chatService.openOrGetChat(50, { chatType: ChatType.SHOP_SUPPORT, shopId: 3 }),
      ).rejects.toThrow(BadRequestError)
    })
  })

  describe('listChats & getMessages', () => {
    it('listChats phân quyền theo scope all / venue / shop / customer', async () => {
      await expect(
        chatService.listChats(
          { page: 1, limit: 10, scope: 'all' },
          { userId: 50, role: UserRole.USER },
        ),
      ).rejects.toThrow(ForbiddenError)

      await expect(
        chatService.listChats(
          { page: 1, limit: 10, scope: 'venue' },
          { userId: 50, role: UserRole.USER },
        ),
      ).rejects.toThrow(ForbiddenError)

      vi.mocked(chatRepo.findChats).mockResolvedValue({ totalItems: 1, items: [makeChat()] })
      const shopResult = await chatService.listChats(
        { page: 1, limit: 10, scope: 'shop' },
        { userId: 30, role: UserRole.PARTNER },
      )
      expect(chatRepo.findChats).toHaveBeenLastCalledWith(
        expect.objectContaining({
          shopOwnerId: 30,
          chatType: ChatType.SHOP_SUPPORT,
        }),
        0,
        10,
      )
      expect(shopResult.pagination.totalItems).toBe(1)

      await chatService.listChats(
        { page: 1, limit: 10, scope: 'customer' },
        { userId: 50, role: UserRole.USER },
      )
      expect(chatRepo.findChats).toHaveBeenLastCalledWith(
        expect.objectContaining({ userId: 50 }),
        0,
        10,
      )
    })

    it('getMessages kiểm tra ABAC và trả về danh sách tin nhắn phân trang cursor', async () => {
      vi.mocked(chatRepo.findChatById).mockResolvedValue(makeChat({ id: 1, userId: 50 }))
      vi.mocked(chatRepo.findMessagesByChatId).mockResolvedValue({
        items: [makeMessage({ id: 10n })],
        nextCursor: '10',
        hasMore: true,
      })

      const res = await chatService.getMessages(
        1,
        { limit: 20 },
        { userId: 50, role: UserRole.USER },
        fakeReq,
      )

      expect(chatRepo.findMessagesByChatId).toHaveBeenCalledWith(1, undefined, 20)
      expect(res.pagination).toEqual({ limit: 20, nextCursor: '10', hasMore: true })
    })
  })

  describe('sendMessage & ABAC', () => {
    it('chặn người lạ nhắn tin vào chat của người khác và ghi SecurityAuditLog ABAC_DENIED', async () => {
      vi.mocked(chatRepo.findChatById).mockResolvedValue(makeChat({ id: 1, userId: 50 }))

      await expect(
        chatService.sendMessage(
          1,
          { content: 'Xem trộm' },
          { userId: 999, role: UserRole.USER },
          fakeReq,
        ),
      ).rejects.toThrow(ForbiddenError)

      expect(recordSecurityAuditLog).toHaveBeenCalledWith(
        expect.objectContaining({
          actionType: SecurityActionType.ABAC_DENIED,
          targetEntity: 'Chat',
          targetId: 1,
          severity: SeverityLevel.WARNING,
        }),
      )
    })

    it('chặn gửi tin nhắn khi cuộc trò chuyện đã CLOSED', async () => {
      vi.mocked(chatRepo.findChatById).mockResolvedValue(
        makeChat({ id: 1, status: ChatStatus.CLOSED }),
      )

      await expect(
        chatService.sendMessage(
          1,
          { content: 'Alo' },
          { userId: 50, role: UserRole.USER },
          fakeReq,
        ),
      ).rejects.toThrow(BadRequestError)
    })

    it('khách gửi tin nhắn vào VENUE_SUPPORT: lưu SenderType.CUSTOMER và emit tới room venue:<id>', async () => {
      const msg = makeMessage({ id: 500n, senderType: SenderType.CUSTOMER })
      vi.mocked(chatRepo.findChatById).mockResolvedValue(makeChat({ id: 1, venueId: 10 }))
      vi.mocked(chatRepo.createMessage).mockResolvedValue(msg)

      const result = await chatService.sendMessage(
        1,
        { content: 'Sân tối nay 19h còn trống không ạ?' },
        { userId: 50, role: UserRole.USER },
        fakeReq,
      )

      expect(chatRepo.createMessage).toHaveBeenCalledWith(
        expect.objectContaining({
          chatId: 1,
          senderId: 50,
          senderType: SenderType.CUSTOMER,
        }),
      )
      expect(toMock).toHaveBeenCalledWith('venue:10')
      expect(toMock).toHaveBeenCalledWith('user:20')
      expect(toMock).toHaveBeenCalledWith('user:50')
      expect(toMock).toHaveBeenCalledWith('admin')
      expect(emitMock).toHaveBeenCalledWith(
        'new_message',
        expect.objectContaining({
          id: '500',
          chatId: 1,
          senderType: SenderType.CUSTOMER,
        }),
      )
      expect(result).toEqual(msg)
    })

    it('chủ sân trả lời trong VENUE_SUPPORT: lưu SenderType.PARTNER và emit tới room user:<customerId>', async () => {
      const msg = makeMessage({ id: 501n, senderId: 20, senderType: SenderType.PARTNER })
      vi.mocked(chatRepo.findChatById).mockResolvedValue(
        makeChat({ id: 1, userId: 50, venueId: 10 }),
      )
      vi.mocked(chatRepo.createMessage).mockResolvedValue(msg)

      await chatService.sendMessage(
        1,
        { content: 'Dạ 19h còn sân 5A ạ' },
        { userId: 20, role: UserRole.PARTNER },
        fakeReq,
      )

      expect(chatRepo.createMessage).toHaveBeenCalledWith(
        expect.objectContaining({
          senderId: 20,
          senderType: SenderType.PARTNER,
        }),
      )
      expect(toMock).toHaveBeenCalledWith('user:50')
    })
  })

  describe('markAsRead, getUnreadSummary & closeConversation', () => {
    it('markAsRead đánh dấu đúng chiều người gửi cho khách hàng và chủ sân', async () => {
      vi.mocked(chatRepo.findChatById).mockResolvedValue(makeChat({ id: 1, userId: 50 }))
      vi.mocked(chatRepo.markMessagesAsRead).mockResolvedValue({ count: 3 })

      const customerRes = await chatService.markAsRead(
        1,
        { userId: 50, role: UserRole.USER },
        fakeReq,
      )
      expect(chatRepo.markMessagesAsRead).toHaveBeenLastCalledWith(1, [
        SenderType.PARTNER,
        SenderType.AI_BOT,
        SenderType.SYSTEM,
      ])
      expect(customerRes).toEqual({ chatId: 1, updatedCount: 3 })

      await chatService.markAsRead(1, { userId: 20, role: UserRole.PARTNER }, fakeReq)
      expect(chatRepo.markMessagesAsRead).toHaveBeenLastCalledWith(1, [SenderType.CUSTOMER])
    })

    it('getUnreadSummary chỉ đếm partnerUnread với PARTNER hoặc ADMIN', async () => {
      vi.mocked(chatRepo.countCustomerUnreadMessages).mockResolvedValue(2)
      vi.mocked(chatRepo.countPartnerUnreadMessages).mockResolvedValue(5)

      const userSummary = await chatService.getUnreadSummary({
        userId: 50,
        role: UserRole.USER,
      })
      expect(userSummary).toEqual({ customerUnread: 2, partnerUnread: 0, totalUnread: 2 })
      expect(chatRepo.countPartnerUnreadMessages).not.toHaveBeenCalled()

      const partnerSummary = await chatService.getUnreadSummary({
        userId: 20,
        role: UserRole.PARTNER,
      })
      expect(partnerSummary).toEqual({ customerUnread: 2, partnerUnread: 5, totalUnread: 7 })
    })

    it('closeConversation đóng hội thoại và emit chat_closed vào cả phòng khách lẫn phòng sân', async () => {
      const openChat = makeChat({ id: 1, userId: 50, venueId: 10 })
      const closedChat = makeChat({
        id: 1,
        userId: 50,
        venueId: 10,
        status: ChatStatus.CLOSED,
        endedAt: new Date('2026-12-14T11:00:00.000Z'),
      })
      vi.mocked(chatRepo.findChatById).mockResolvedValue(openChat)
      vi.mocked(chatRepo.closeChat).mockResolvedValue(closedChat)

      const result = await chatService.closeConversation(
        1,
        { userId: 20, role: UserRole.PARTNER },
        fakeReq,
      )

      expect(toMock).toHaveBeenCalledWith('user:50')
      expect(toMock).toHaveBeenCalledWith('venue:10')
      expect(emitMock).toHaveBeenCalledWith(
        'chat_closed',
        expect.objectContaining({ chatId: 1 }),
      )
      expect(result.status).toBe(ChatStatus.CLOSED)
    })
  })

  describe('cross-module hooks cho ai/assistant', () => {
    it('getOrCreateAiAssistantChat chặn truy cập chat AI của người khác hoặc chat sai loại', async () => {
      vi.mocked(chatRepo.findChatById).mockResolvedValueOnce(null)
      await expect(chatService.getOrCreateAiAssistantChat(50, 404)).rejects.toThrow(NotFoundError)

      vi.mocked(chatRepo.findChatById).mockResolvedValueOnce(
        makeChat({ id: 2, userId: 99, chatType: ChatType.AI_ASSISTANT, venueId: null, venue: null }),
      )
      await expect(chatService.getOrCreateAiAssistantChat(50, 2, fakeReq)).rejects.toThrow(
        ForbiddenError,
      )
      expect(recordSecurityAuditLog).toHaveBeenCalledWith(
        expect.objectContaining({
          actionType: SecurityActionType.ABAC_DENIED,
          targetEntity: 'Chat',
          targetId: 2,
          userId: 50,
        }),
      )

      vi.mocked(chatRepo.findChatById).mockResolvedValueOnce(
        makeChat({
          id: 3,
          userId: 50,
          chatType: ChatType.AI_ASSISTANT,
          status: ChatStatus.CLOSED,
          venueId: null,
          venue: null,
        }),
      )
      await expect(chatService.getOrCreateAiAssistantChat(50, 3)).rejects.toThrow(BadRequestError)
    })

    it('appendChatMessageAndEmit lưu tin nhắn AI_BOT và emit realtime vào phòng user:<id>', async () => {
      const botMsg = makeMessage({
        id: 777n,
        chatId: 9,
        senderId: null,
        senderType: SenderType.AI_BOT,
        content: 'Mình gợi ý 3 sân gần bạn...',
        sender: null,
      })
      vi.mocked(chatRepo.createMessage).mockResolvedValue(botMsg)

      const result = await chatService.appendChatMessageAndEmit({
        chatId: 9,
        userId: 50,
        senderId: null,
        senderType: SenderType.AI_BOT,
        content: 'Mình gợi ý 3 sân gần bạn...',
        metadata: { intent: 'RECOMMEND_VENUE' },
      })

      expect(toMock).toHaveBeenCalledWith('user:50')
      expect(emitMock).toHaveBeenCalledWith(
        'new_message',
        expect.objectContaining({
          id: '777',
          chatType: ChatType.AI_ASSISTANT,
          senderType: SenderType.AI_BOT,
        }),
      )
      expect(result).toEqual(botMsg)
    })
  })
})
