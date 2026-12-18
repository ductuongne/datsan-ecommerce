import { Server as HttpServer } from 'http'
import { Server as SocketIOServer, Socket } from 'socket.io'
import { createAdapter } from '@socket.io/redis-adapter'
import Redis from 'ioredis'
import { prisma } from '@/database/prisma'
import { envConfig } from '@/config/env.config'
import { ACCESS_TOKEN_COOKIE } from '@/middlewares/guards/auth.guard'
import {
  isSessionRevoked,
  verifyAccessJwt,
} from '@/modules/identity/auth/helpers/token'
import { createLogger } from './logger'

const logger = createLogger('WebSocketGateway')

let io: SocketIOServer | null = null
let pubClient: Redis | null = null
let subClient: Redis | null = null

function parseCookieHeader(header?: string): Record<string, string> {
  if (!header) return {}
  return header.split(';').reduce<Record<string, string>>((acc, part) => {
    const index = part.indexOf('=')
    if (index === -1) return acc
    const key = part.slice(0, index).trim()
    const value = decodeURIComponent(part.slice(index + 1).trim())
    acc[key] = value
    return acc
  }, {})
}

export function initWebSocket(httpServer: HttpServer): SocketIOServer {
  if (io) {
    return io
  }

  const redisOptions = {
    maxRetriesPerRequest: null,
    enableReadyCheck: true,
    tls: envConfig.REDIS_URL.startsWith('rediss://') ? { rejectUnauthorized: false } : undefined,
  }

  pubClient = new Redis(envConfig.REDIS_URL, redisOptions)
  subClient = new Redis(envConfig.REDIS_URL, redisOptions)

  pubClient.on('error', (err) => logger.error({ err }, 'Redis PubClient error'))
  subClient.on('error', (err) => logger.error({ err }, 'Redis SubClient error'))

  io = new SocketIOServer(httpServer, {
    cors: {
      origin: envConfig.CLIENT_URL,
      methods: ['GET', 'POST'],
      credentials: true,
    },
    transports: ['websocket', 'polling'],
    pingInterval: 25_000,
    pingTimeout: 20_000,
    adapter: createAdapter(pubClient, subClient),
  })

  io.use(async (socket, next) => {
    const cookies = parseCookieHeader(socket.handshake.headers.cookie)
    const token =
      cookies[ACCESS_TOKEN_COOKIE] ??
      (typeof socket.handshake.auth?.token === 'string'
        ? socket.handshake.auth.token
        : null)
    if (!token) {
      return next(new Error('Authentication required'))
    }
    try {
      const payload = verifyAccessJwt(token)
      if (
        typeof payload.userId !== 'number' ||
        typeof payload.tokenVersion !== 'number'
      ) {
        return next(new Error('Invalid authentication token'))
      }
      if (
        typeof payload.sid === 'string' &&
        payload.sid &&
        (await isSessionRevoked(payload.sid))
      ) {
        return next(new Error('Session expired or revoked'))
      }
      const user = await prisma.user.findUnique({
        where: { id: payload.userId },
        select: { id: true, role: true, tokenVersion: true, status: true },
      })
      if (
        !user ||
        user.status !== 'ACTIVE' ||
        user.tokenVersion !== payload.tokenVersion
      ) {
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
