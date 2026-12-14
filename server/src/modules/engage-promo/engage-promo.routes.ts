import { Router } from 'express'
import { reviewRouter } from './review/review.routes'

export const engagePromoRouter = Router()

engagePromoRouter.use('/reviews', reviewRouter)
