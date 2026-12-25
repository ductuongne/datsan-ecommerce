import { Request, Response } from 'express'
import { BadRequestError, UnauthorizedError } from '@/common/errors'
import { generateBookingTicketPdf } from '@/common/helpers/pdf.helper'
import {
  sendPaginated,
  sendSuccess,
} from '@/middlewares/interceptors/transform.interceptor'
import * as bookingService from './booking.service'
import type {
  CancelBookingBodyInput,
  CheckinBodyInput,
  CreateBookingBodyInput,
  ListAdminBookingsQueryInput,
  ListMyBookingsQueryInput,
  ListVenueBookingsQueryInput,
} from './booking.schema'

export async function create(req: Request, res: Response) {
  if (!req.user) {
    throw new UnauthorizedError()
  }
  const data = await bookingService.createBooking(
    req.user.userId,
    req.body as CreateBookingBodyInput,
    req,
  )
  return sendSuccess(res, data, 201)
}

export async function listMine(req: Request, res: Response) {
  if (!req.user) {
    throw new UnauthorizedError()
  }
  const result = await bookingService.getMyBookings(
    req.user.userId,
    req.query as unknown as ListMyBookingsQueryInput,
  )
  return sendPaginated(res, result.items, result.pagination)
}

export async function getDetail(req: Request, res: Response) {
  if (!req.user) {
    throw new UnauthorizedError()
  }
  const data = await bookingService.getBookingDetail(
    Number(req.params.id),
    { userId: req.user.userId, role: req.user.role },
    req,
  )
  return sendSuccess(res, data)
}

export async function cancel(req: Request, res: Response) {
  if (!req.user) {
    throw new UnauthorizedError()
  }
  const data = await bookingService.cancelBooking(
    Number(req.params.id),
    req.user.userId,
    req.body as CancelBookingBodyInput,
    req,
  )
  return sendSuccess(res, data)
}

export async function checkIn(req: Request, res: Response) {
  if (!req.user) {
    throw new UnauthorizedError()
  }
  const data = await bookingService.checkInBooking(
    req.body as CheckinBodyInput,
    { userId: req.user.userId, role: req.user.role },
    req,
  )
  return sendSuccess(res, data)
}

export async function complete(req: Request, res: Response) {
  if (!req.user) {
    throw new UnauthorizedError()
  }
  const data = await bookingService.completeBooking(
    Number(req.params.id),
    { userId: req.user.userId, role: req.user.role },
    req,
  )
  return sendSuccess(res, data)
}

export async function listByVenue(req: Request, res: Response) {
  const result = await bookingService.listVenueBookings(
    Number(req.params.venueId),
    req.query as unknown as ListVenueBookingsQueryInput,
    req.user ? { userId: req.user.userId, role: req.user.role } : undefined,
  )
  return sendPaginated(res, result.items, result.pagination)
}

export async function downloadTicketPdf(req: Request, res: Response) {
  if (!req.user) {
    throw new UnauthorizedError()
  }
  const booking = await bookingService.getBookingDetail(
    Number(req.params.id),
    { userId: req.user.userId, role: req.user.role },
    req,
  )
  const ticketObj =
    booking.ticketInfo && typeof booking.ticketInfo === 'object' && !Array.isArray(booking.ticketInfo)
      ? (booking.ticketInfo as Record<string, unknown>)
      : null
  const qrToken = typeof ticketObj?.qrToken === 'string' ? ticketObj.qrToken : ''
  if (!qrToken) {
    throw new BadRequestError('Lịch đặt sân chưa được phát hành vé QR (cần thanh toán trước)')
  }

  const venue = booking.court.venue
  const { buffer, signature, filename, issuedAt } = await generateBookingTicketPdf({
    bookingCode: booking.bookingCode,
    venueName: venue.name,
    venueAddress: venue.fullAddress || venue.district,
    courtName: booking.court.name,
    sportType: booking.sportType,
    customerName: booking.user?.fullName ?? `User #${booking.userId}`,
    bookingDate: booking.bookingDate,
    startTime: booking.startTime,
    endTime: booking.endTime,
    courtPrice: booking.courtPrice,
    voucherDiscount: booking.voucherDiscount,
    finalAmount: booking.finalAmount,
    paymentStatus: booking.paymentStatus,
    status: booking.status,
    qrToken,
    issuedAt: new Date(),
  })

  res.setHeader('Content-Type', 'application/pdf')
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`)
  res.setHeader('X-Document-Signature', signature)
  res.setHeader('X-Document-Issued-At', issuedAt)
  return res.status(200).send(buffer)
}

export async function listAllForAdmin(req: Request, res: Response) {
  const result = await bookingService.listAllBookingsForAdmin(
    req.query as unknown as ListAdminBookingsQueryInput,
  )
  return sendPaginated(res, result.items, result.pagination)
}
