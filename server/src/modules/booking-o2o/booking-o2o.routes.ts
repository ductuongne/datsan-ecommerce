import { Router } from 'express'
import { venueRouter } from './venue/venue.routes'

export const bookingO2oRouter = Router()

bookingO2oRouter.use('/venues', venueRouter)
