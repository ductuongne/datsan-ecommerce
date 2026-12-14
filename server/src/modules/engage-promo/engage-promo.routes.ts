import { Router } from 'express'
import { voucherRouter } from './voucher/voucher.routes'

export const engagePromoRouter = Router()

engagePromoRouter.use('/vouchers', voucherRouter)
