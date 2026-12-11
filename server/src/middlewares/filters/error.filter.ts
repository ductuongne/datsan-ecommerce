import { Request, Response, NextFunction } from 'express'
import { ZodError, z } from 'zod'
import { Prisma } from '@/generated/prisma/client'
import { envConfig } from '@/config/env.config'
import { createLogger } from '@/common/logger'

const logger = createLogger('ErrorFilter')

export const errorFilter = (
  err: any,
  req: Request,
  res: Response,
  _next: NextFunction,
) => {
  let statusCode = err?.statusCode || 500
  let message = err?.message || 'Internal Server Error'
  let errors: unknown = undefined

  // 1. Lỗi validation từ Zod 4
  if (err instanceof ZodError) {
    statusCode = 422
    message = 'Dữ liệu đầu vào không hợp lệ'
    errors = z.flattenError(err).fieldErrors
  }
  // 2. Lỗi đã biết từ Prisma ORM
  else if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === 'P2002') {
      statusCode = 409
      const target = (err.meta?.target as string[] | undefined)?.join(', ')
      message = target
        ? `Dữ liệu bị trùng lặp trên trường: ${target}`
        : 'Dữ liệu hoặc khung giờ đặt sân đã tồn tại'
    } else if (err.code === 'P2025') {
      statusCode = 404
      message = 'Bản ghi không tồn tại hoặc đã bị xóa'
    } else if (err.code === 'P2003') {
      statusCode = 400
      message = 'Dữ liệu liên kết (khóa ngoại) không tồn tại hoặc đang được sử dụng'
    }
  }
  // 3. Lỗi RAISE EXCEPTION từ PostgreSQL Trigger (VD: trg_check_review_eligibility)
  else if (err?.code === 'P0001') {
    statusCode = 400
    message = err.message
  }

  if (statusCode >= 500) {
    logger.error({ err, method: req.method, url: req.originalUrl }, 'Unhandled server error')
  }

  return res.status(statusCode).json({
    success: false,
    statusCode,
    message,
    ...(errors ? { errors } : {}),
    ...(envConfig.NODE_ENV === 'development' && statusCode >= 500 ? { stack: err?.stack } : {}),
  })
}