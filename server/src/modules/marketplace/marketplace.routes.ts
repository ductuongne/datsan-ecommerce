import { Router } from 'express'
import { productRouter } from './product/product.routes'

export const marketplaceRouter = Router()

marketplaceRouter.use('/products', productRouter)
