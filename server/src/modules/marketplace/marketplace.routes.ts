import { Router } from 'express'
import { categoryRouter } from './category/category.routes'
import { orderRouter } from './order/order.routes'

export const marketplaceRouter = Router()

marketplaceRouter.use('/categories', categoryRouter)
marketplaceRouter.use('/orders', orderRouter)
