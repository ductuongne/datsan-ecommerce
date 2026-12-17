import { Router } from 'express'
import { teamMatchRouter } from './team-match/team-match.routes'

export const matchPaymentRouter = Router()

matchPaymentRouter.use('/team-matches', teamMatchRouter)
