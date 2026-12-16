import { Router } from 'express'
import { assistantRouter } from './assistant/assistant.routes'

export const aiRouter = Router()

aiRouter.use('/assistant', assistantRouter)
