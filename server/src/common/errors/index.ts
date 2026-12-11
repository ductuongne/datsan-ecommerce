import { Prisma } from '@/generated/prisma/client'

export const isUniqueConstraintPrismaError = (
  error: unknown,
): error is Prisma.PrismaClientKnownRequestError => {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002'
}

export const isNotFoundPrismaError = (
  error: unknown,
): error is Prisma.PrismaClientKnownRequestError => {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025'
}

export const isForeignKeyPrismaError = (
  error: unknown,
): error is Prisma.PrismaClientKnownRequestError => {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2003'
}

export class AppError extends Error {
  public readonly statusCode: number
  public readonly isOperational: boolean

  constructor(message: string, statusCode = 500, isOperational = true) {
    super(message)
    this.statusCode = statusCode
    this.isOperational = isOperational
    Error.captureStackTrace(this, this.constructor)
  }
}

export class BadRequestError extends AppError {
  constructor(message = 'Dữ liệu yêu cầu không hợp lệ') {
    super(message, 400)
  }
}

export class UnauthorizedError extends AppError {
  constructor(message = 'Chưa xác thực danh tính') {
    super(message, 401)
  }
}

export class ForbiddenError extends AppError {
  constructor(message = 'Bạn không có quyền thực hiện thao tác này') {
    super(message, 403)
  }
}

export class NotFoundError extends AppError {
  constructor(message = 'Không tìm thấy tài nguyên yêu cầu') {
    super(message, 404)
  }
}

export class ConflictError extends AppError {
  constructor(message = 'Dữ liệu bị xung đột hoặc đã tồn tại') {
    super(message, 409)
  }
}

export class UnprocessableEntityError extends AppError {
  constructor(message = 'Không thể xử lý dữ liệu thực thể') {
    super(message, 422)
  }
}