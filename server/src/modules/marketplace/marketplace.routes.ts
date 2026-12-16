import { Router } from 'express'
import { orderRouter } from './order/order.routes'

export const marketplaceRouter = Router()

marketplaceRouter.use('/orders', orderRouter)
