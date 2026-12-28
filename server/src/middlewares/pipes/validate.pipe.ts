import { Request, Response, NextFunction } from 'express'
import { ZodType, ZodError, z } from 'zod'

interface RequestValidators {
  params?: ZodType
  query?: ZodType
  body?: ZodType
}

export const validateRequest = (validators: RequestValidators) => {
  return async (req: Request, res: Response, next: NextFunction) => {
    try {
      if (validators.params) {
        const parsedParams = await validators.params.parseAsync(req.params)
        req.params = parsedParams as Request['params']
      }
      if (validators.query) {
        const parsedQuery = await validators.query.parseAsync(req.query)
        Object.defineProperty(req, 'query', {
          value: parsedQuery,
          writable: true,
          enumerable: true,
          configurable: true,
        })
      }
      if (validators.body) {
        const parsedBody = await validators.body.parseAsync(req.body)
        req.body = parsedBody
      }
      return next()
    } catch (error) {
      if (error instanceof ZodError) {
        const flattened = z.flattenError(error)
        const rootMessage = flattened.formErrors[0]
        const details: Record<string, string[] | undefined> = {
          ...flattened.fieldErrors,
          ...(flattened.formErrors.length > 0
            ? { _form: flattened.formErrors }
            : {}),
        }
        return res.status(422).json({
          error: {
            code: 'VALIDATION_ERROR',
            message: rootMessage || 'Dữ liệu đầu vào không hợp lệ',
            details,
          },
        })
      }
      return next(error)
    }
  }
}
