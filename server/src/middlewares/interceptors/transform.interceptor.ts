import { Response } from 'express'

export function sendSuccess<T>(
  res: Response,
  data: T,
  message = 'Thành công',
  statusCode = 200,
) {
  return res.status(statusCode).json({
    success: true,
    statusCode,
    message,
    data,
  })
}

export function sendPaginated<T>(
  res: Response,
  items: T[],
  pagination: { page: number; limit: number; totalItems: number },
  message = 'Thành công',
) {
  return res.status(200).json({
    success: true,
    statusCode: 200,
    message,
    data: items,
    pagination: {
      ...pagination,
      totalPages: Math.ceil(pagination.totalItems / pagination.limit) || 1,
    },
  })
}