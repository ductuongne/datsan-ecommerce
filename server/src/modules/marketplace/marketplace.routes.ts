import { Router } from 'express'
import { categoryRouter } from './category/category.routes'

export const marketplaceRouter = Router()

marketplaceRouter.use('/categories', categoryRouter)
