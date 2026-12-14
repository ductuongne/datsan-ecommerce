import { Router } from 'express'
import { cartRouter } from './cart/cart.routes'

export const marketplaceRouter = Router()

marketplaceRouter.use('/cart', cartRouter)
