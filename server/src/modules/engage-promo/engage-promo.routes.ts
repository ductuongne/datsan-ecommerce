import { Router } from 'express'
import { referralRouter } from './referral/referral.routes'
import { voucherRouter } from './voucher/voucher.routes'
import { reviewRouter } from './review/review.routes'
import { chatRouter } from './chat/chat.routes'

export const engagePromoRouter = Router()

engagePromoRouter.use('/referrals', referralRouter)
engagePromoRouter.use('/vouchers', voucherRouter)
engagePromoRouter.use('/reviews', reviewRouter)
engagePromoRouter.use('/chats', chatRouter)
