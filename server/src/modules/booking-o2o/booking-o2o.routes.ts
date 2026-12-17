import { Router } from 'express'
import { courtRouter, venueCourtRouter } from './court/court.routes'
import { venueRouter } from './venue/venue.routes'
import { bookingRouter, venueBookingRouter } from './booking/booking.routes'

export const bookingO2oRouter = Router()

bookingO2oRouter.use('/courts', courtRouter)
bookingO2oRouter.use('/bookings', bookingRouter)
bookingO2oRouter.use('/venues', venueCourtRouter)
bookingO2oRouter.use('/venues', venueBookingRouter)
bookingO2oRouter.use('/venues', venueRouter)
