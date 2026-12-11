import pino from 'pino'
import { envConfig } from '@/config/env.config'

const rootLogger = pino({
  level: envConfig.NODE_ENV === 'production' ? 'info' : 'debug',
  transport:
    envConfig.NODE_ENV === 'development'
      ? {
          target: 'pino-pretty',
          options: {
            colorize: true,
            translateTime: 'SYS:standard',
          },
        }
      : undefined,
  serializers: pino.stdSerializers,
  base: {
    pid: process.pid,
    env: envConfig.NODE_ENV,
  },
})

export function createLogger(module: string) {
  return rootLogger.child({ module })
}

export { rootLogger as logger }