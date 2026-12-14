import { Router } from 'express'
import { shopRouter } from './shop/shop.routes'

export const marketplaceRouter = Router()

marketplaceRouter.use('/shops', shopRouter)
