import { Request, Response, NextFunction } from 'express'
import { createLogger } from '@/common/logger'

const logger = createLogger('HTTP')

export const requestLogger = (req: Request, res: Response, next: NextFunction) => {
  const startTime = Date.now()

  res.on('finish', () => {
    const durationMs = Date.now() - startTime
    logger.info(
      {
        method: req.method,
        url: req.originalUrl,
        statusCode: res.statusCode,
        durationMs,
        userId: req.user?.userId,
      },
      'HTTP Request completed',
    )
  })

  next()
}