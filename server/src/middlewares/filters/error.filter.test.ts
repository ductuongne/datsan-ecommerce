import { describe, it, expect, vi } from 'vitest'
import type { Request, Response, NextFunction } from 'express'
import { z } from 'zod'
import { Prisma } from '@/generated/prisma/client'
import { errorFilter } from './error.filter'

function makeRes() {
  const json = vi.fn()
  const status = vi.fn(() => ({ json }))
  return {
    res: { status } as unknown as Response,
    status,
    json,
  }
}

function makeP2002Error(meta?: Record<string, unknown>) {
  return new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
    code: 'P2002',
    clientVersion: '7.10.1',
    meta,
  })
}

describe('error.filter - P2002 unique constraint', () => {
  const req = { method: 'POST', originalUrl: '/api/v1/test' } as Request
  const next = vi.fn() as NextFunction

  it('xử lý err.meta.target dạng mảng string[]', () => {
    const { res, status, json } = makeRes()
    errorFilter(makeP2002Error({ target: ['email'] }), req, res, next)

    expect(status).toHaveBeenCalledWith(409)
    expect(json).toHaveBeenCalledWith({
      error: {
        code: 'CONFLICT',
        message: 'Dữ liệu bị trùng lặp trên trường: email',
      },
    })
  })

  it('không crash khi err.meta.target là string (driver adapter)', () => {
    const { res, status, json } = makeRes()
    errorFilter(makeP2002Error({ target: 'User_email_key' }), req, res, next)

    expect(status).toHaveBeenCalledWith(409)
    expect(json).toHaveBeenCalledWith({
      error: {
        code: 'CONFLICT',
        message: 'Dữ liệu bị trùng lặp trên trường: User_email_key',
      },
    })
  })

  it('fallback sang driverAdapterError.cause.constraint.fields hoặc thông báo mặc định khi target undefined', () => {
    const { res: res1, status: status1, json: json1 } = makeRes()
    errorFilter(
      makeP2002Error({
        driverAdapterError: {
          cause: {
            constraint: { fields: ['phoneNumber'] },
          },
        },
      }),
      req,
      res1,
      next,
    )
    expect(status1).toHaveBeenCalledWith(409)
    expect(json1).toHaveBeenCalledWith({
      error: {
        code: 'CONFLICT',
        message: 'Dữ liệu bị trùng lặp trên trường: phoneNumber',
      },
    })

    const { res: res2, status: status2, json: json2 } = makeRes()
    errorFilter(makeP2002Error(undefined), req, res2, next)
    expect(status2).toHaveBeenCalledWith(409)
    expect(json2).toHaveBeenCalledWith({
      error: {
        code: 'CONFLICT',
        message: 'Dữ liệu đã tồn tại',
      },
    })
  })

  it('ánh xạ mã Postgres 23P01 (BOOKING_OVERLAP) sang 409 và 23514 (CHECK) sang 400', () => {
    const { res: r1, status: s1, json: j1 } = makeRes()
    errorFilter({ code: '23P01', message: 'BOOKING_OVERLAP: court 1' }, req, r1, next)
    expect(s1).toHaveBeenCalledWith(409)
    expect(j1).toHaveBeenCalledWith({
      error: {
        code: 'BOOKING_OVERLAP',
        message: 'Khung giờ vừa có người đặt, vui lòng chọn giờ khác',
      },
    })

    const { res: r2, status: s2, json: j2 } = makeRes()
    errorFilter({ code: '23514', message: 'violates check constraint' }, req, r2, next)
    expect(s2).toHaveBeenCalledWith(400)
    expect(j2).toHaveBeenCalledWith({
      error: {
        code: 'CONSTRAINT_VIOLATION',
        message: 'Dữ liệu không thỏa mãn ràng buộc nghiệp vụ',
      },
    })

    const { res: r3, status: s3, json: j3 } = makeRes()
    errorFilter({ code: '23514', message: 'RETURN_QTY_EXCEEDED: too many' }, req, r3, next)
    expect(s3).toHaveBeenCalledWith(400)
    expect(j3).toHaveBeenCalledWith({
      error: {
        code: 'CONSTRAINT_VIOLATION',
        message: 'Tổng số lượng trả hàng vượt quá số lượng sản phẩm đã mua',
      },
    })

    const { res: r4, status: s4, json: j4 } = makeRes()
    errorFilter({ code: '23514', message: 'RETURN_INVALID_TYPE: rental' }, req, r4, next)
    expect(s4).toHaveBeenCalledWith(400)
    expect(j4).toHaveBeenCalledWith({
      error: {
        code: 'CONSTRAINT_VIOLATION',
        message: 'Chỉ hỗ trợ trả hàng cho sản phẩm mua (SALE), không áp dụng cho đồ thuê',
      },
    })

    const { res: r5, status: s5, json: j5 } = makeRes()
    errorFilter({ code: '23514', message: 'RETURN_ORDER_NOT_DELIVERED: not delivered' }, req, r5, next)
    expect(s5).toHaveBeenCalledWith(400)
    expect(j5).toHaveBeenCalledWith({
      error: {
        code: 'CONSTRAINT_VIOLATION',
        message: 'Đơn hàng phải ở trạng thái đã giao (DELIVERED) để tạo yêu cầu trả hàng',
      },
    })
  })

  it('trả về message gốc và details._form khi ZodError có formErrors', () => {
    const schema = z
      .object({ a: z.number(), b: z.number() })
      .refine((v) => v.a < v.b, { message: 'a phải nhỏ hơn b' })
    const parsed = schema.safeParse({ a: 10, b: 5 })
    expect(parsed.success).toBe(false)
    if (parsed.success) return

    const { res, status, json } = makeRes()
    errorFilter(parsed.error, req, res, next)

    expect(status).toHaveBeenCalledWith(422)
    expect(json).toHaveBeenCalledWith({
      error: {
        code: 'VALIDATION_ERROR',
        message: 'a phải nhỏ hơn b',
        details: {
          _form: ['a phải nhỏ hơn b'],
        },
      },
    })
  })
})
