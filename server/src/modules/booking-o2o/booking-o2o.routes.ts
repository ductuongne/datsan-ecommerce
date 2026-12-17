import { Router } from 'express'
import { courtRouter, venueCourtRouter } from './court/court.routes'

export const bookingO2oRouter = Router()

bookingO2oRouter.use('/courts', courtRouter)
bookingO2oRouter.use('/venues', venueCourtRouter)
import { venueRouter } from './venue/venue.routes'

export const bookingO2oRouter = Router()

bookingO2oRouter.use('/venues', venueRouter)
