import { Router } from 'express'
import { referralRouter } from './referral/referral.routes'

export const engagePromoRouter = Router()

engagePromoRouter.use('/referrals', referralRouter)
