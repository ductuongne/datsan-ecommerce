import { Router } from 'express'
import { venueProductRouter } from './venue-product/venue-product.routes'

export const marketplaceRouter = Router()

marketplaceRouter.use('/venue-products', venueProductRouter)
