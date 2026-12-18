import { describe, it, expect, vi } from 'vitest'
import type { Request, Response, NextFunction } from 'express'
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
})
