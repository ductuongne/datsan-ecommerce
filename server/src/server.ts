import { createServer } from 'http'
import { createApp } from './app'
import { envConfig } from './config/env.config'
import { prisma, pgPool } from './database/prisma'
import { redisClient } from './database/redis'
import { initWebSocket, closeWebSocket } from './common/websocket'
import { startCartAbandonedCron } from './queues/cart-abandoned.queue'
import { startFraudClickDetectorCron } from './queues/fraud-click-detector.queue'
import { startBookingHoldExpiryCron } from './queues/booking-hold-expiry.queue'
import { startMatchAutoCancelCron } from './queues/match-auto-cancel.queue'
import { startSplitShareExpiryCron } from './queues/split-share-expiry.queue'
import { startOrderExpiryCron } from './queues/order-expiry.queue'
import { startOrderAutoCompleteCron } from './queues/order-auto-complete.queue'

async function bootstrap() {
  const app = createApp()
  const httpServer = createServer(app)

  // Khởi tạo Socket.IO với Redis Pub/Sub Adapter (Chat Venue/Shop/AI & cập nhật trạng thái sân/kèo realtime)
  initWebSocket(httpServer)

  const cronTasks = [
    startCartAbandonedCron(),
    startFraudClickDetectorCron(),
    startBookingHoldExpiryCron(),
    startMatchAutoCancelCron(),
    startSplitShareExpiryCron(),
    startOrderExpiryCron(),
    startOrderAutoCompleteCron(),
  ]

  const server = httpServer.listen(envConfig.PORT, () => {
    console.log(`🚀 Sports O2O & E-Commerce Server đang chạy tại: http://localhost:${envConfig.PORT}`)
  })

  // Graceful Shutdown
  let isShuttingDown = false
  const handleShutdown = async (signal: string) => {
    if (isShuttingDown) {
      return
    }
    isShuttingDown = true
    console.log(`\n🛑 Nhận tín hiệu ${signal}. Đang đóng server an toàn...`)

    const forceExitTimer = setTimeout(() => {
      console.error('⚠️ Quá thời gian đóng server an toàn (10s), buộc thoát.')
      process.exit(1)
    }, 10_000)
    forceExitTimer.unref()

    for (const task of cronTasks) {
      task.stop()
    }

    try {
      await closeWebSocket()
      server.closeIdleConnections?.()
      await new Promise<void>((resolve) => server.close(() => resolve()))
      await prisma.$disconnect()
      await pgPool.end()
      await redisClient.quit().catch(() => redisClient.disconnect())
      clearTimeout(forceExitTimer)
      console.log(
        '✅ Đã đóng toàn bộ kết nối HTTP, WebSocket, PostgreSQL và Redis.',
      )
      process.exit(0)
    } catch (err) {
      console.error('❌ Lỗi khi đóng server:', err)
      process.exit(1)
    }
  }

  process.on('SIGINT', () => handleShutdown('SIGINT'))
  process.on('SIGTERM', () => handleShutdown('SIGTERM'))
}

bootstrap().catch((err) => {
  console.error('❌ Không thể khởi động server:', err)
  process.exit(1)
})