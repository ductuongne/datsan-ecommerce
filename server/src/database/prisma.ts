import { PrismaClient } from '@/generated/prisma/client''
import { PrismaPg } from '@prisma/adapter-pg'
import { Pool } from 'pg'
import { envConfig } from '@/config/env.config'

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined
  pgPool: Pool | undefined
}

export const pgPool =
  globalForPrisma.pgPool ??
  new Pool({
    connectionString: envConfig.DATABASE_URL,
    max: 15,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 10_000,
  })

const adapter = new PrismaPg(pgPool)

export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    adapter,
    log: envConfig.NODE_ENV === 'development' ? ['warn', 'error'] : ['error'],
  })

if (envConfig.NODE_ENV !== 'production') {
  globalForPrisma.prisma = prisma
  globalForPrisma.pgPool = pgPool
}