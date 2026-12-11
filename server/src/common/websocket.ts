import { Server as HttpServer } from 'http'
import { Server as SocketIOServer, Socket } from 'socket.io'
import { createAdapter } from '@socket.io/redis-adapter'
import Redis from 'ioredis'
import jwt from 'jsonwebtoken'
import { prisma } from '@/database/prisma'
import { envConfig } from '@/config/env.config'
import type { AccessTokenPayload } from '@/types/express'
import { createLogger } from './logger'

const logger = createLogger('WebSocketGateway')

let io: SocketIOServer | null = null
let pubClient: Redis | null = null
let subClient: Redis | null = null

export function initWebSocket(httpServer: HttpServer): SocketIOServer {
  if (io) {
    return io
  }

  const redisOptions = {
    maxRetriesPerRequest: null,
    enableReadyCheck: true,
    tls: envConfig.REDIS_URL.startsWith('rediss://')
      ? { rejectUnauthorized: false }
      : undefined,
  }

  pubClient = new Redis(envConfig.REDIS_URL, redisOptions)
  subClient = new Redis(envConfig.REDIS_URL, redisOptions)

  pubClient.on('error', (err) => logger.error({ err }, 'Redis PubClient error'))
  subClient.on('error', (err) => logger.error({ err }, 'Redis SubClient error'))

  io = new SocketIOServer(httpServer, {
    cors: {
      origin: envConfig.NODE_ENV === 'production' ? envConfig.CLIENT_URL : '*',
      methods: ['GET', 'POST'],
      credentials: true,
    },
    transports: ['websocket', 'polling'],
    pingInterval: 25_000,
    pingTimeout: 20_000,
    adapter: createAdapter(pubClient, subClient),
  })

  // Middleware xác thực JWT + tokenVersion cho Socket.IO
  io.use(async (socket, next) => {
    const token = socket.handshake.auth?.token
    if (typeof token !== 'string' || !token) {
      return next(new Error('Authentication required'))
    }

    try {
      const payload = jwt.verify(token, envConfig.ACCESS_TOKEN_SECRET) as AccessTokenPayload
      const user = await prisma.user.findUnique({
        where: { id: payload.userId },
        select: { id: true, role: true, tokenVersion: true, status: true },
      })

      if (!user || user.status !== 'ACTIVE' || user.tokenVersion !== payload.tokenVersion) {
        return next(new Error('Session expired or revoked'))
      }

      socket.data.userId = user.id
      socket.data.role = user.role
      next()
    } catch {
      next(new Error('Invalid authentication token'))
    }
  })

  io.on('connection', (socket: Socket) => {
    const userId = socket.data.userId as number
    const role = socket.data.role as string

    socket.join(`user:${userId}`)
    if (role === 'ADMIN') {
      socket.join('admin')
    }
    logger.info({ socketId: socket.id, userId, role }, 'WebSocket client connected')

    // Chủ sân vào phòng nhận tin nhắn & thông báo đặt sân của cụm sân mình sở hữu
    socket.on('join_venue', async (venueId: number) => {
      try {
        const venue = await prisma.venue.findUnique({
          where: { id: Number(venueId) },
          select: { ownerId: true },
        })
        if (!venue || (venue.ownerId !== userId && role !== 'ADMIN')) {
          socket.emit('ws_error', { message: 'Bạn không có quyền truy cập phòng cụm sân này' })
          return
        }
        socket.join(`venue:${venueId}`)
      } catch (err) {
        logger.error({ err, userId, venueId }, 'join_venue failed')
      }
    })

    // Chủ shop vào phòng nhận tin nhắn & đơn hàng mới của cửa hàng mình sở hữu
    socket.on('join_shop', async (shopId: number) => {
      try {
        const shop = await prisma.shop.findUnique({
          where: { id: Number(shopId) },
          select: { ownerId: true },
        })
        if (!shop || (shop.ownerId !== userId && role !== 'ADMIN')) {
          socket.emit('ws_error', { message: 'Bạn không có quyền truy cập phòng cửa hàng này' })
          return
        }
        socket.join(`shop:${shopId}`)
      } catch (err) {
        logger.error({ err, userId, shopId }, 'join_shop failed')
      }
    })

    socket.on('disconnect', (reason) => {
      logger.info({ socketId: socket.id, userId, reason }, 'WebSocket client disconnected')
    })
  })

  logger.info('WebSocket server initialized with Redis Pub/Sub adapter')
  return io
}

export function getIO(): SocketIOServer {
  if (!io) {
    throw new Error('WebSocket server has not been initialized. Call initWebSocket() first.')
  }
  return io
}

export async function closeWebSocket(): Promise<void> {
  if (io) {
    await new Promise<void>((resolve) => io!.close(() => resolve()))
    io = null
  }
  if (pubClient) {
    await pubClient.quit().catch(() => pubClient?.disconnect())
    pubClient = null
  }
  if (subClient) {
    await subClient.quit().catch(() => subClient?.disconnect())
    subClient = null
  }
}