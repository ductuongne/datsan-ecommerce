import { Request, Response, NextFunction } from 'express'
import { ZodError, z } from 'zod'
import { Prisma } from '@/generated/prisma/client'
import { AppError } from '@/common/errors'
import { createLogger } from '@/common/logger'

const logger = createLogger('ErrorFilter')

interface BodyParserErrorLike {
  type?: string
  status?: number
  statusCode?: number
}

interface PostgresErrorLike {
  code?: string
  message?: string
  meta?: {
    target?: string | string[]
    code?: string
    driverAdapterError?: {
      cause?: {
        originalCode?: string
        originalMessage?: string
        constraint?: {
          fields?: string[]
        }
      }
    }
  }
}

function extractUniqueTarget(err: Prisma.PrismaClientKnownRequestError): string | undefined {
  const meta = err.meta as PostgresErrorLike['meta']
  const rawTarget = meta?.target
  if (Array.isArray(rawTarget)) {
    const joined = rawTarget.filter((item): item is string => typeof item === 'string').join(', ')
    return joined || undefined
  }
  if (typeof rawTarget === 'string' && rawTarget.trim().length > 0) {
    return rawTarget.trim()
  }
  const fields = meta?.driverAdapterError?.cause?.constraint?.fields
  if (Array.isArray(fields)) {
    const joined = fields.filter((item): item is string => typeof item === 'string').join(', ')
    return joined || undefined
  }
  return undefined
}

function extractPgError(err: unknown): { pgCode?: string; pgMessage: string } {
  if (!err || typeof err !== 'object') {
    return { pgMessage: '' }
  }
  const candidate = err as PostgresErrorLike
  const cause = candidate.meta?.driverAdapterError?.cause
  return {
    pgCode: cause?.originalCode ?? candidate.meta?.code ?? candidate.code,
    pgMessage: cause?.originalMessage ?? candidate.message ?? '',
  }
}

export const errorFilter = (
  err: unknown,
  req: Request,
  res: Response,
  _next: NextFunction,
) => {
  let statusCode = 500
  let code = 'INTERNAL_SERVER_ERROR'
  let message = 'Đã xảy ra lỗi hệ thống, vui lòng thử lại sau'
  let details: unknown = undefined

  if (err instanceof AppError) {
    statusCode = err.statusCode
    code = err.constructor.name.replace(/Error$/, '').toUpperCase() || 'APP_ERROR'
    message = err.message
  } else if (
    err &&
    typeof err === 'object' &&
    'type' in err &&
    ((err as BodyParserErrorLike).type === 'entity.parse.failed' ||
      (err as BodyParserErrorLike).type === 'entity.too.large')
  ) {
    const bpErr = err as BodyParserErrorLike
    if (bpErr.type === 'entity.too.large') {
      statusCode = 413
      code = 'PAYLOAD_TOO_LARGE'
      message = 'Kích thước dữ liệu gửi lên vượt quá giới hạn cho phép'
    } else {
      statusCode = 400
      code = 'INVALID_JSON'
      message = 'Dữ liệu JSON gửi lên không đúng định dạng'
    }
  } else if (err instanceof ZodError) {
    const flattened = z.flattenError(err)
    const rootMessage = flattened.formErrors[0]
    statusCode = 422
    code = 'VALIDATION_ERROR'
    message = rootMessage || 'Dữ liệu đầu vào không hợp lệ'
    details = {
      ...flattened.fieldErrors,
      ...(flattened.formErrors.length > 0
        ? { _form: flattened.formErrors }
        : {}),
    }
  } else if (err instanceof Prisma.PrismaClientKnownRequestError) {
    const { pgCode, pgMessage } = extractPgError(err)

    if (pgCode === '23P01' || pgMessage.includes('BOOKING_OVERLAP')) {
      statusCode = 409
      code = 'BOOKING_OVERLAP'
      message = 'Khung giờ vừa có người đặt, vui lòng chọn giờ khác'
    } else if (pgCode === '23514') {
      statusCode = 400
      code = 'CONSTRAINT_VIOLATION'
      if (pgMessage.includes('RETURN_QTY_EXCEEDED')) {
        message = 'Tổng số lượng trả hàng vượt quá số lượng sản phẩm đã mua'
      } else if (pgMessage.includes('RETURN_INVALID_TYPE')) {
        message = 'Chỉ hỗ trợ trả hàng cho sản phẩm mua (SALE), không áp dụng cho đồ thuê'
      } else if (pgMessage.includes('RETURN_ORDER_NOT_DELIVERED')) {
        message = 'Đơn hàng phải ở trạng thái đã giao (DELIVERED) để tạo yêu cầu trả hàng'
      } else {
        message = 'Dữ liệu không thỏa mãn ràng buộc nghiệp vụ'
      }
    } else if (err.code === 'P2002') {
      statusCode = 409
      code = 'CONFLICT'
      const target = extractUniqueTarget(err)
      message = target
        ? `Dữ liệu bị trùng lặp trên trường: ${target}`
        : 'Dữ liệu đã tồn tại'
    } else if (err.code === 'P2025') {
      statusCode = 404
      code = 'NOT_FOUND'
      message = 'Bản ghi không tồn tại hoặc đã bị xóa'
    } else if (err.code === 'P2003') {
      statusCode = 400
      code = 'FOREIGN_KEY_VIOLATION'
      message = 'Dữ liệu liên kết không tồn tại hoặc đang được sử dụng'
    } else if (err.code === 'P2000') {
      statusCode = 400
      code = 'VALUE_TOO_LONG'
      message = 'Giá trị vượt quá độ dài cho phép'
    } else if (err.code === 'P2023' || pgCode === '22003' || pgCode === '22P02') {
      statusCode = 400
      code = 'INVALID_PARAMETER'
      message = 'Tham số hoặc giá trị số vượt quá giới hạn hợp lệ'
    }
  } else if (err instanceof Prisma.PrismaClientValidationError) {
    statusCode = 400
    code = 'INVALID_QUERY'
    message = 'Dữ liệu truy vấn không hợp lệ'
  } else {
    const { pgCode, pgMessage } = extractPgError(err)
    if (pgCode === '23P01' || pgMessage.includes('BOOKING_OVERLAP')) {
      statusCode = 409
      code = 'BOOKING_OVERLAP'
      message = 'Khung giờ vừa có người đặt, vui lòng chọn giờ khác'
    } else if (pgCode === '23514') {
      statusCode = 400
      code = 'CONSTRAINT_VIOLATION'
      if (pgMessage.includes('RETURN_QTY_EXCEEDED')) {
        message = 'Tổng số lượng trả hàng vượt quá số lượng sản phẩm đã mua'
      } else if (pgMessage.includes('RETURN_INVALID_TYPE')) {
        message = 'Chỉ hỗ trợ trả hàng cho sản phẩm mua (SALE), không áp dụng cho đồ thuê'
      } else if (pgMessage.includes('RETURN_ORDER_NOT_DELIVERED')) {
        message = 'Đơn hàng phải ở trạng thái đã giao (DELIVERED) để tạo yêu cầu trả hàng'
      } else {
        message = 'Dữ liệu không thỏa mãn ràng buộc nghiệp vụ'
      }
    } else if (pgCode === '22003' || pgCode === '22P02') {
      statusCode = 400
      code = 'INVALID_PARAMETER'
      message = 'Tham số hoặc giá trị số vượt quá giới hạn hợp lệ'
    }
  }

  if (statusCode >= 500) {
    logger.error({ err, method: req.method, url: req.originalUrl }, 'Unhandled server error')
  }

  return res.status(statusCode).json({
    error: {
      code,
      message,
      ...(details ? { details } : {}),
    },
  })
}
