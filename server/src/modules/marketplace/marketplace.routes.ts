import { Router } from 'express'
import { categoryRouter } from './category/category.routes'
import { shopRouter } from './shop/shop.routes'
import { productRouter } from './product/product.routes'
import { venueProductRouter } from './venue-product/venue-product.routes'
import { cartRouter } from './cart/cart.routes'
import { orderRouter } from './order/order.routes'
import { returnRouter } from './return/return.routes'

export const marketplaceRouter = Router()

marketplaceRouter.use('/categories', categoryRouter)
marketplaceRouter.use('/shops', shopRouter)
marketplaceRouter.use('/products', productRouter)
marketplaceRouter.use('/venue-products', venueProductRouter)
marketplaceRouter.use('/cart', cartRouter)
marketplaceRouter.use('/orders', orderRouter)
marketplaceRouter.use('/returns', returnRouter)
