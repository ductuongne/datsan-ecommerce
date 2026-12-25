import { Request, Response } from 'express'
import { UnauthorizedError } from '@/common/errors'
import {
  sendPaginated,
  sendSuccess,
} from '@/middlewares/interceptors/transform.interceptor'
import * as bookingService from './booking.service'
import type {
  CancelBookingBodyInput,
  CheckinBodyInput,
  CreateBookingBodyInput,
  ForceCancelBookingBodyInput,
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
  const { buffer, signature, filename, issuedAt } =
    await bookingService.getBookingTicketPdf(
      Number(req.params.id),
      { userId: req.user.userId, role: req.user.role },
      req,
    )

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

export async function forceCancel(req: Request, res: Response) {
  if (!req.user) {
    throw new UnauthorizedError()
  }
  const data = await bookingService.forceCancelBooking(
    Number(req.params.id),
    { userId: req.user.userId, role: req.user.role },
    req.body as ForceCancelBookingBodyInput,
    req,
  )
  return sendSuccess(res, data)
}
