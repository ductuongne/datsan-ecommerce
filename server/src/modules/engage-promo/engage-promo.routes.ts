import { Router } from 'express'
import { chatRouter } from './chat/chat.routes'

export const engagePromoRouter = Router()

engagePromoRouter.use('/chats', chatRouter)
