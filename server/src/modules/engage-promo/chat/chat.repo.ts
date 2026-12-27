import {
  ChatStatus,
  ChatType,
  Prisma,
  SenderType,
} from '@/generated/prisma/client'
import { prisma } from '@/database/prisma'

type DbClient = Prisma.TransactionClient | typeof prisma

const chatDetailInclude = {
  user: {
    select: { id: true, fullName: true, avatarUrl: true },
  },
  venue: {
    select: { id: true, ownerId: true, name: true, slug: true },
  },
  shop: {
    select: { id: true, ownerId: true, name: true, slug: true, logoUrl: true },
  },
  messages: {
    take: 1,
    orderBy: [{ sendDate: 'desc' }, { id: 'desc' }],
    include: {
      sender: { select: { id: true, fullName: true, avatarUrl: true } },
    },
  },
} as const satisfies Prisma.ChatInclude

const messageDetailInclude = {
  sender: {
    select: { id: true, fullName: true, avatarUrl: true },
  },
} as const satisfies Prisma.MessageInclude

export interface FindChatsFilter {
  userId?: number
  venueOwnerId?: number
  venueId?: number
  shopOwnerId?: number
  chatType?: ChatType
  status?: ChatStatus
}

export async function findVenueById(venueId: number, db: DbClient = prisma) {
  return db.venue.findUnique({
    where: { id: venueId },
    select: { id: true, ownerId: true, name: true, status: true },
  })
}

export async function findShopById(shopId: number, db: DbClient = prisma) {
  return db.shop.findUnique({
    where: { id: shopId },
    select: { id: true, ownerId: true, name: true, status: true },
  })
}

export async function findOpenChat(
  params: {
    userId: number
    chatType: ChatType
    venueId: number | null
    shopId: number | null
  },
  db: DbClient = prisma,
) {
  return db.chat.findFirst({
    where: {
      userId: params.userId,
      chatType: params.chatType,
      venueId: params.venueId,
      shopId: params.shopId,
      status: ChatStatus.OPEN,
    },
    include: chatDetailInclude,
    orderBy: [{ startedAt: 'desc' }, { id: 'desc' }],
  })
}

export async function createChat(
  data: {
    userId: number
    chatType: ChatType
    venueId: number | null
    shopId: number | null
  },
  db: DbClient = prisma,
) {
  return db.chat.create({
    data: {
      userId: data.userId,
      chatType: data.chatType,
      venueId: data.venueId,
      shopId: data.shopId,
      status: ChatStatus.OPEN,
    },
    include: chatDetailInclude,
  })
}

export async function findChatById(id: number, db: DbClient = prisma) {
  return db.chat.findUnique({
    where: { id },
    include: chatDetailInclude,
  })
}

export async function findChats(
  filter: FindChatsFilter,
  skip: number,
  take: number,
) {
  const where: Prisma.ChatWhereInput = {
    ...(filter.userId !== undefined ? { userId: filter.userId } : {}),
    ...(filter.venueId !== undefined ? { venueId: filter.venueId } : {}),
    ...(filter.venueOwnerId !== undefined
      ? { venue: { ownerId: filter.venueOwnerId } }
      : {}),
    ...(filter.shopOwnerId !== undefined
      ? { shop: { ownerId: filter.shopOwnerId } }
      : {}),
    ...(filter.chatType !== undefined ? { chatType: filter.chatType } : {}),
    ...(filter.status !== undefined ? { status: filter.status } : {}),
  }

  const userClause =
    filter.userId !== undefined
      ? Prisma.sql`AND c."userId" = ${filter.userId}`
      : Prisma.empty
  const venueClause =
    filter.venueId !== undefined
      ? Prisma.sql`AND c."venueId" = ${filter.venueId}`
      : Prisma.empty
  const venueOwnerClause =
    filter.venueOwnerId !== undefined
      ? Prisma.sql`AND v."ownerId" = ${filter.venueOwnerId}`
      : Prisma.empty
  const shopOwnerClause =
    filter.shopOwnerId !== undefined
      ? Prisma.sql`AND s."ownerId" = ${filter.shopOwnerId}`
      : Prisma.empty
  const chatTypeClause =
    filter.chatType !== undefined
      ? Prisma.sql`AND c."chatType" = ${filter.chatType}::"ChatType"`
      : Prisma.empty
  const statusClause =
    filter.status !== undefined
      ? Prisma.sql`AND c."status" = ${filter.status}::"ChatStatus"`
      : Prisma.empty

  const [totalItems, idRows] = await Promise.all([
    prisma.chat.count({ where }),
    prisma.$queryRaw<Array<{ id: number }>>`
      SELECT c."id"
      FROM "Chat" c
      LEFT JOIN "Venue" v ON v."id" = c."venueId"
      LEFT JOIN "Shop" s ON s."id" = c."shopId"
      WHERE 1 = 1
        ${userClause}
        ${venueClause}
        ${venueOwnerClause}
        ${shopOwnerClause}
        ${chatTypeClause}
        ${statusClause}
      ORDER BY
        c."status" ASC,
        COALESCE(
          (SELECT MAX(m."sendDate") FROM "Message" m WHERE m."chatId" = c."id"),
          c."startedAt"
        ) DESC,
        c."id" DESC
      LIMIT ${take}
      OFFSET ${skip}
    `,
  ])

  const pageIds = idRows.map((row) => row.id)
  if (pageIds.length === 0) {
    return { totalItems, items: [] }
  }

  const rows = await prisma.chat.findMany({
    where: { id: { in: pageIds } },
    include: chatDetailInclude,
  })
  const rowMap = new Map(rows.map((row) => [row.id, row]))
  const items = pageIds
    .map((id) => rowMap.get(id))
    .filter((item): item is NonNullable<typeof item> => item !== undefined)

  return { totalItems, items }
}

export async function createMessage(
  data: {
    chatId: number
    senderId: number | null
    senderType: SenderType
    content: string
    metadata?: Prisma.InputJsonValue
  },
  db: DbClient = prisma,
) {
  return db.message.create({
    data: {
      chatId: data.chatId,
      senderId: data.senderId,
      senderType: data.senderType,
      content: data.content,
      ...(data.metadata !== undefined ? { metadata: data.metadata } : {}),
      isRead: false,
    },
    include: messageDetailInclude,
  })
}

export async function findMessagesByChatId(
  chatId: number,
  cursor: bigint | undefined,
  take: number,
) {
  const rows = await prisma.message.findMany({
    where: {
      chatId,
      ...(cursor !== undefined ? { id: { lt: cursor } } : {}),
    },
    orderBy: { id: 'desc' },
    take: take + 1,
    include: messageDetailInclude,
  })

  const hasMore = rows.length > take
  const sliced = hasMore ? rows.slice(0, take) : rows
  const nextCursor =
    hasMore && sliced.length > 0 ? sliced[sliced.length - 1].id.toString() : null

  return {
    items: sliced.reverse(),
    nextCursor,
    hasMore,
  }
}

export async function markMessagesAsRead(
  chatId: number,
  senderTypesToMark: SenderType[],
) {
  return prisma.message.updateMany({
    where: {
      chatId,
      isRead: false,
      senderType: { in: senderTypesToMark },
    },
    data: { isRead: true },
  })
}

export async function countCustomerUnreadMessages(userId: number): Promise<number> {
  return prisma.message.count({
    where: {
      isRead: false,
      senderType: { not: SenderType.CUSTOMER },
      chat: {
        userId,
        status: ChatStatus.OPEN,
        chatType: { in: [ChatType.VENUE_SUPPORT, ChatType.SHOP_SUPPORT] },
      },
    },
  })
}

export async function countPartnerUnreadMessages(ownerId: number): Promise<number> {
  return prisma.message.count({
    where: {
      isRead: false,
      senderType: SenderType.CUSTOMER,
      chat: {
        status: ChatStatus.OPEN,
        OR: [{ venue: { ownerId } }, { shop: { ownerId } }],
      },
    },
  })
}

export async function closeChat(chatId: number, endedAt: Date) {
  return prisma.chat.update({
    where: { id: chatId },
    data: {
      status: ChatStatus.CLOSED,
      endedAt,
    },
    include: chatDetailInclude,
  })
}

export async function acquireChatOpenLockInTx(
  lockKey: string,
  tx: Prisma.TransactionClient,
): Promise<void> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${lockKey}))`
}
