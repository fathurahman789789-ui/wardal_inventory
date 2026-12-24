import { Pool } from 'pg'

const globalForPg = globalThis

if (!process.env.DATABASE_URL) {
  throw new Error('DATABASE_URL wajib diisi di environment variable')
}

const pool =
  globalForPg.pgPool ??
  new Pool({
    connectionString: process.env.DATABASE_URL,
    max: Number(process.env.PG_POOL_MAX) || 10,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 5_000,
    statement_timeout: 15_000,
    idle_in_transaction_session_timeout: 30_000,
  })

if (!globalForPg.pgPoolErrorHandlerAttached) {
  pool.on('error', (error) => {
    console.error('PostgreSQL pool error:', error.message)
  })
  globalForPg.pgPoolErrorHandlerAttached = true
}

globalForPg.pgPool = pool

export default pool
