import { Router } from 'express'
import { authRouter } from './auth/auth.routes'
import { userRouter } from './user/user.routes'
import { auditRouter } from './audit/audit.routes'

export const identityRouter = Router()

identityRouter.use('/auth', authRouter)
identityRouter.use('/users', userRouter)
identityRouter.use('/audit-logs', auditRouter)
