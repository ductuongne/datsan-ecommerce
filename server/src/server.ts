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
    for (const task of cronTasks) {
      task.stop()
    }
    server.close(async () => {
      await closeWebSocket()
      await prisma.$disconnect()
      await pgPool.end()
      await redisClient.quit().catch(() => redisClient.disconnect())
      console.log('✅ Đã đóng toàn bộ kết nối HTTP, WebSocket, PostgreSQL và Redis.')
      process.exit(0)
    })
  }

  process.on('SIGINT', () => handleShutdown('SIGINT'))
  process.on('SIGTERM', () => handleShutdown('SIGTERM'))
}

bootstrap().catch((err) => {
  console.error('❌ Không thể khởi động server:', err)
  process.exit(1)
})