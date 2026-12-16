import { Router } from 'express'
import { requireAuth } from '@/middlewares/guards/auth.guard'
import { validateRequest } from '@/middlewares/pipes/validate.pipe'
import { generalApiLimiter } from '@/middlewares/rate-limit.middleware'
import * as chatController from './chat.controller'
import {
  chatIdParamsSchema,
  getMessagesQuerySchema,
  listChatsQuerySchema,
  openChatBodySchema,
  sendMessageBodySchema,
} from './chat.schema'

export const chatRouter = Router()

chatRouter.use(generalApiLimiter, requireAuth)

// Đặt /unread-count TRƯỚC /:chatId
chatRouter.get('/unread-count', chatController.getUnreadSummary)

chatRouter.get(
  '/',
  validateRequest({ query: listChatsQuerySchema }),
  chatController.listChats,
)
chatRouter.post(
  '/',
  validateRequest({ body: openChatBodySchema }),
  chatController.openChat,
)

chatRouter.get(
  '/:chatId/messages',
  validateRequest({ params: chatIdParamsSchema, query: getMessagesQuerySchema }),
  chatController.getMessages,
)
chatRouter.post(
  '/:chatId/messages',
  validateRequest({ params: chatIdParamsSchema, body: sendMessageBodySchema }),
  chatController.sendMessage,
)
chatRouter.post(
  '/:chatId/read',
  validateRequest({ params: chatIdParamsSchema }),
  chatController.markAsRead,
)
chatRouter.post(
  '/:chatId/close',
  validateRequest({ params: chatIdParamsSchema }),
  chatController.closeConversation,
)
