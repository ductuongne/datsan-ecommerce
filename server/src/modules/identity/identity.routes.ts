import { Router } from 'express'
import { authRouter } from './auth/auth.routes'

export const identityRouter = Router()

identityRouter.use('/auth', authRouter)
