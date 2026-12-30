import fs from 'node:fs'
import path from 'node:path'
import { PrismaClient } from '@/generated/prisma/client'
import { PrismaPg } from '@prisma/adapter-pg'
import { Pool, type PoolConfig } from 'pg'
import { envConfig } from '@/config/env.config'

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined
  pgPool: Pool | undefined
}

function buildPgPoolConfig(rawConnectionString: string): PoolConfig {
  const baseConfig: PoolConfig = {
    connectionString: rawConnectionString,
    max: 15,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 10_000,
  }

  let parsedUrl: URL
  try {
    parsedUrl = new URL(rawConnectionString)
  } catch {
    return baseConfig
  }

  const isLocalHost = ['localhost', '127.0.0.1', '::1'].includes(
    parsedUrl.hostname.toLowerCase(),
  )
  if (isLocalHost) {
    return baseConfig
  }

  const caCandidates = [
    path.resolve(process.cwd(), 'certs/prod-ca-2021.crt'),
    path.resolve(__dirname, '../../certs/prod-ca-2021.crt'),
  ]
  const caPath = caCandidates.find((candidate) => fs.existsSync(candidate))
  if (!caPath) {
    return baseConfig
  }

  parsedUrl.searchParams.delete('sslmode')
  parsedUrl.searchParams.delete('uselibpqcompat')

  return {
    ...baseConfig,
    connectionString: parsedUrl.toString(),
    ssl: {
      ca: fs.readFileSync(caPath, 'utf8'),
      rejectUnauthorized: true,
    },
  }
}

export const pgPool =
  globalForPrisma.pgPool ?? new Pool(buildPgPoolConfig(envConfig.DATABASE_URL))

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