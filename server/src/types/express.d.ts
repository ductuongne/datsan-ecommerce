import type { UserRole } from '@/generated/prisma/client'

export interface AccessTokenPayload {
  userId: number
  role: UserRole
  tokenVersion: number
  email?: string
  sid?: string
}

declare global {
  namespace Express {
    interface Request {
      user?: AccessTokenPayload
      rawBody?: Buffer
    }
  }
}

export {}
