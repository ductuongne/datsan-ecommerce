import { Router } from 'express'
import { teamMatchRouter } from './team-match/team-match.routes'
import { paymentRouter } from './payment/payment.routes'

export const matchPaymentRouter = Router()

matchPaymentRouter.use('/team-matches', teamMatchRouter)
matchPaymentRouter.use('/payments', paymentRouter)
