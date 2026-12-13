import { Response } from 'express'

export interface PaginationMeta {
  page: number
  limit: number
  totalItems: number
  totalPages: number
}

export function sendSuccess<T>(res: Response, data: T, statusCode = 200) {
  return res.status(statusCode).json({ data })
}

export function sendPaginated<T>(
  res: Response,
  items: T[],
  pagination: { page: number; limit: number; totalItems: number },
) {
  const meta: PaginationMeta = {
    page: pagination.page,
    limit: pagination.limit,
    totalItems: pagination.totalItems,
    totalPages: Math.ceil(pagination.totalItems / pagination.limit) || 1,
  }
  return res.status(200).json({ data: items, meta })
}
