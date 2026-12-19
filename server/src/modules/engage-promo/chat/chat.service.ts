import type { Request } from 'express'
import {
  ChatStatus,
  ChatType,
  Prisma,
  SecurityActionType,
  SenderType,
  SeverityLevel,
  ShopStatus,
  UserRole,
  VenueStatus,
} from '@/generated/prisma/client'
import {
  BadRequestError,
  ForbiddenError,
  NotFoundError,
} from '@/common/errors'
import { prisma } from '@/database/prisma'
import { createLogger } from '@/common/logger'
import { getIO } from '@/common/websocket'
import { recordSecurityAuditLog } from '@/middlewares/interceptors/audit-log.interceptor'
import * as chatRepo from './chat.repo'
import type {
  GetMessagesQueryInput,
  ListChatsQueryInput,
  OpenChatBodyInput,
  SendMessageBodyInput,
} from './chat.schema'

const logger = createLogger('ChatService')

type ChatDetail = NonNullable<Awaited<ReturnType<typeof chatRepo.findChatById>>>

export interface ChatActor {
  userId: number
  role: UserRole
}

function emitSocketEvent(rooms: string[], event: string, payload: unknown): void {
  try {
    const io = getIO()
    for (const room of rooms) {
      io.to(room).emit(event, payload)
    }
  } catch (err) {
    logger.debug({ err, rooms, event }, 'Skipped WebSocket emit (gateway not active)')
  }
}

function resolveParticipantRole(chat: ChatDetail, actor: ChatActor): 'customer' | 'partner' | 'admin' | null {
  if (chat.userId === actor.userId) {
    return 'customer'
  }
  if (actor.role === UserRole.ADMIN) {
    return 'admin'
  }
  if (chat.chatType === ChatType.VENUE_SUPPORT && chat.venue?.ownerId === actor.userId) {
    return 'partner'
  }
  if (chat.chatType === ChatType.SHOP_SUPPORT && chat.shop?.ownerId === actor.userId) {
    return 'partner'
  }
  return null
}

async function authorizeChatAccess(
  chatId: number,
  actor: ChatActor,
  req?: Request,
): Promise<{ chat: ChatDetail; participant: 'customer' | 'partner' | 'admin' }> {
  const chat = await chatRepo.findChatById(chatId)
  if (!chat) {
    throw new NotFoundError('Cuộc trò chuyện không tồn tại')
  }

  const participant = resolveParticipantRole(chat, actor)
  if (!participant) {
    if (req) {
      await recordSecurityAuditLog({
        req,
        actionType: SecurityActionType.ABAC_DENIED,
        targetEntity: 'Chat',
        targetId: chatId,
        details: `User #${actor.userId} (${actor.role}) attempted unauthorized access on Chat #${chatId}`,
        severity: SeverityLevel.WARNING,
        userId: actor.userId,
      })
    }
    throw new ForbiddenError('Bạn không có quyền truy cập cuộc trò chuyện này')
  }

  return { chat, participant }
}

function resolveTargetRoomsForMessage(chat: ChatDetail): string[] {
  const rooms = new Set<string>([`user:${chat.userId}`])

  if (chat.chatType === ChatType.VENUE_SUPPORT) {
    if (chat.venueId !== null) {
      rooms.add(`venue:${chat.venueId}`)
    }
    if (chat.venue?.ownerId !== undefined) {
      rooms.add(`user:${chat.venue.ownerId}`)
    }
    rooms.add('admin')
  } else if (chat.chatType === ChatType.SHOP_SUPPORT) {
    if (chat.shopId !== null) {
      rooms.add(`shop:${chat.shopId}`)
    }
    if (chat.shop?.ownerId !== undefined) {
      rooms.add(`user:${chat.shop.ownerId}`)
    }
    rooms.add('admin')
  }

  return Array.from(rooms)
}

export async function openOrGetChat(userId: number, input: OpenChatBodyInput) {
  let venueId: number | null = null
  let shopId: number | null = null

  if (input.chatType === ChatType.VENUE_SUPPORT) {
    const venue = await chatRepo.findVenueById(input.venueId!)
    if (!venue) {
      throw new NotFoundError(`Cụm sân #${input.venueId} không tồn tại`)
    }
    if (venue.status !== VenueStatus.ACTIVE) {
      throw new BadRequestError('Cụm sân hiện không hoạt động nên chưa thể mở hội thoại hỗ trợ')
    }
    if (venue.ownerId === userId) {
      throw new BadRequestError('Bạn không thể tự tạo hội thoại hỗ trợ với cụm sân của chính mình')
    }
    venueId = venue.id
  } else if (input.chatType === ChatType.SHOP_SUPPORT) {
    const shop = await chatRepo.findShopById(input.shopId!)
    if (!shop) {
      throw new NotFoundError(`Cửa hàng #${input.shopId} không tồn tại`)
    }
    if (shop.status !== ShopStatus.ACTIVE) {
      throw new BadRequestError('Cửa hàng hiện không hoạt động nên chưa thể mở hội thoại hỗ trợ')
    }
    if (shop.ownerId === userId) {
      throw new BadRequestError('Bạn không thể tự tạo hội thoại hỗ trợ với cửa hàng của chính mình')
    }
    shopId = shop.id
  }

  const lockKey = `chat:open:${userId}:${input.chatType}:${venueId ?? 0}:${shopId ?? 0}`
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${lockKey}))`
    const existing = await chatRepo.findOpenChat(
      { userId, chatType: input.chatType, venueId, shopId },
      tx,
    )
    if (existing) {
      return existing
    }
    return chatRepo.createChat(
      { userId, chatType: input.chatType, venueId, shopId },
      tx,
    )
  })
}

export async function listChats(query: ListChatsQueryInput, actor: ChatActor) {
  const skip = (query.page - 1) * query.limit

  if (query.scope === 'all') {
    if (actor.role !== UserRole.ADMIN) {
      throw new ForbiddenError('Chỉ quản trị viên mới có thể xem toàn bộ hội thoại hệ thống')
    }
    const { totalItems, items } = await chatRepo.findChats(
      {
        venueId: query.venueId,
        chatType: query.chatType,
        status: query.status,
      },
      skip,
      query.limit,
    )
    return { items, pagination: { page: query.page, limit: query.limit, totalItems } }
  }

  if (query.scope === 'venue') {
    if (actor.role !== UserRole.PARTNER && actor.role !== UserRole.ADMIN) {
      throw new ForbiddenError('Chỉ đối tác hoặc quản trị viên mới xem được hộp thư cụm sân')
    }
    const { totalItems, items } = await chatRepo.findChats(
      {
        venueOwnerId: actor.role === UserRole.PARTNER ? actor.userId : undefined,
        venueId: query.venueId,
        chatType: ChatType.VENUE_SUPPORT,
        status: query.status,
      },
      skip,
      query.limit,
    )
    return { items, pagination: { page: query.page, limit: query.limit, totalItems } }
  }

  if (query.scope === 'shop') {
    if (actor.role !== UserRole.PARTNER && actor.role !== UserRole.ADMIN) {
      throw new ForbiddenError('Chỉ đối tác hoặc quản trị viên mới xem được hộp thư cửa hàng')
    }
    const { totalItems, items } = await chatRepo.findChats(
      {
        shopOwnerId: actor.role === UserRole.PARTNER ? actor.userId : undefined,
        chatType: ChatType.SHOP_SUPPORT,
        status: query.status,
      },
      skip,
      query.limit,
    )
    return { items, pagination: { page: query.page, limit: query.limit, totalItems } }
  }

  const { totalItems, items } = await chatRepo.findChats(
    {
      userId: actor.userId,
      chatType: query.chatType,
      status: query.status,
    },
    skip,
    query.limit,
  )

  return { items, pagination: { page: query.page, limit: query.limit, totalItems } }
}

export async function getMessages(
  chatId: number,
  query: GetMessagesQueryInput,
  actor: ChatActor,
  req: Request,
) {
  await authorizeChatAccess(chatId, actor, req)
  const { items, nextCursor, hasMore } = await chatRepo.findMessagesByChatId(
    chatId,
    query.cursor,
    query.limit,
  )

  return {
    items,
    pagination: {
      limit: query.limit,
      nextCursor,
      hasMore,
    },
  }
}

export async function sendMessage(
  chatId: number,
  input: SendMessageBodyInput,
  actor: ChatActor,
  req: Request,
) {
  const { chat, participant } = await authorizeChatAccess(chatId, actor, req)

  if (chat.status === ChatStatus.CLOSED) {
    throw new BadRequestError('Cuộc trò chuyện đã đóng, không thể gửi thêm tin nhắn')
  }

  if (chat.chatType === ChatType.AI_ASSISTANT && participant !== 'customer') {
    await recordSecurityAuditLog({
      req,
      actionType: SecurityActionType.ABAC_DENIED,
      targetEntity: 'Chat',
      targetId: chatId,
      details: `User #${actor.userId} (${actor.role}) attempted to send message to AI_ASSISTANT Chat #${chatId}`,
      severity: SeverityLevel.WARNING,
      userId: actor.userId,
    })
    throw new ForbiddenError('Không thể gửi tin nhắn thủ công vào phiên trợ lý AI của người dùng khác')
  }

  const senderType =
    participant === 'customer' ? SenderType.CUSTOMER : SenderType.PARTNER

  const message = await chatRepo.createMessage({
    chatId: chat.id,
    senderId: actor.userId,
    senderType,
    content: input.content,
    metadata: input.metadata as Prisma.InputJsonValue | undefined,
  })

  const rooms = resolveTargetRoomsForMessage(chat)
  emitSocketEvent(rooms, 'new_message', {
    id: message.id.toString(),
    chatId: message.chatId,
    chatType: chat.chatType,
    venueId: chat.venueId,
    shopId: chat.shopId,
    senderId: message.senderId,
    senderType: message.senderType,
    content: message.content,
    metadata: message.metadata,
    sendDate: message.sendDate,
    isRead: message.isRead,
    sender: message.sender,
  })

  return message
}

export async function markAsRead(chatId: number, actor: ChatActor, req: Request) {
  const { participant } = await authorizeChatAccess(chatId, actor, req)

  const senderTypesToMark: SenderType[] =
    participant === 'customer'
      ? [SenderType.PARTNER, SenderType.AI_BOT, SenderType.SYSTEM]
      : [SenderType.CUSTOMER]

  const result = await chatRepo.markMessagesAsRead(chatId, senderTypesToMark)
  return {
    chatId,
    updatedCount: result.count,
  }
}

export async function getUnreadSummary(actor: ChatActor) {
  const customerUnread = await chatRepo.countCustomerUnreadMessages(actor.userId)
  const partnerUnread =
    actor.role === UserRole.PARTNER || actor.role === UserRole.ADMIN
      ? await chatRepo.countPartnerUnreadMessages(actor.userId)
      : 0

  return {
    customerUnread,
    partnerUnread,
    totalUnread: customerUnread + partnerUnread,
  }
}

export async function closeConversation(chatId: number, actor: ChatActor, req: Request) {
  const { chat } = await authorizeChatAccess(chatId, actor, req)
  if (chat.status === ChatStatus.CLOSED) {
    throw new BadRequestError('Cuộc trò chuyện đã đóng trước đó')
  }

  const closed = await chatRepo.closeChat(chatId, new Date())

  const notifyRooms = new Set<string>([`user:${chat.userId}`])
  if (chat.chatType === ChatType.VENUE_SUPPORT) {
    if (chat.venueId !== null) notifyRooms.add(`venue:${chat.venueId}`)
    if (chat.venue?.ownerId !== undefined) notifyRooms.add(`user:${chat.venue.ownerId}`)
    notifyRooms.add('admin')
  } else if (chat.chatType === ChatType.SHOP_SUPPORT) {
    if (chat.shopId !== null) notifyRooms.add(`shop:${chat.shopId}`)
    if (chat.shop?.ownerId !== undefined) notifyRooms.add(`user:${chat.shop.ownerId}`)
    notifyRooms.add('admin')
  }

  emitSocketEvent(Array.from(notifyRooms), 'chat_closed', {
    chatId: closed.id,
    chatType: closed.chatType,
    endedAt: closed.endedAt,
  })

  return closed
}

/**
 * Cross-module hook (gọi từ ai/assistant):
 * Lấy hoặc khởi tạo phiên chat AI_ASSISTANT đang mở của người dùng.
 */
export async function getOrCreateAiAssistantChat(
  userId: number,
  chatId?: number,
  req?: Request,
) {
  if (chatId !== undefined) {
    const existing = await chatRepo.findChatById(chatId)
    if (!existing) {
      throw new NotFoundError('Phiên trò chuyện AI không tồn tại')
    }
    if (existing.userId !== userId || existing.chatType !== ChatType.AI_ASSISTANT) {
      if (req) {
        await recordSecurityAuditLog({
          req,
          actionType: SecurityActionType.ABAC_DENIED,
          targetEntity: 'Chat',
          targetId: chatId,
          details: `User #${userId} attempted unauthorized access on AI_ASSISTANT Chat #${chatId}`,
          severity: SeverityLevel.WARNING,
          userId,
        })
      }
      throw new ForbiddenError('Bạn không có quyền sử dụng phiên trò chuyện AI này')
    }
    if (existing.status === ChatStatus.CLOSED) {
      throw new BadRequestError('Phiên trò chuyện AI này đã đóng, vui lòng mở phiên mới')
    }
    return existing
  }

  return openOrGetChat(userId, { chatType: ChatType.AI_ASSISTANT })
}

/**
 * Cross-module hook (gọi từ ai/assistant):
 * Lưu tin nhắn (CUSTOMER hoặc AI_BOT) và emit realtime vào room `user:<userId>`.
 */
export async function appendChatMessageAndEmit(params: {
  chatId: number
  userId: number
  senderId: number | null
  senderType: SenderType
  content: string
  metadata?: Prisma.InputJsonValue
}) {
  const message = await chatRepo.createMessage({
    chatId: params.chatId,
    senderId: params.senderId,
    senderType: params.senderType,
    content: params.content,
    metadata: params.metadata,
  })

  emitSocketEvent([`user:${params.userId}`], 'new_message', {
    id: message.id.toString(),
    chatId: message.chatId,
    chatType: ChatType.AI_ASSISTANT,
    senderId: message.senderId,
    senderType: message.senderType,
    content: message.content,
    metadata: message.metadata,
    sendDate: message.sendDate,
    isRead: message.isRead,
    sender: message.sender,
  })

  return message
}
