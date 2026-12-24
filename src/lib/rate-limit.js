// Simpan sebagai: src/lib/rate-limit.js
// Pembatas percobaan login di memori proses.
// Catatan: bila aplikasi berjalan di banyak instance/serverless, hitungan tidak dibagi
// antar instance. Untuk skala itu, pindahkan penyimpanan ke Redis atau tabel database.

const MAX_FAILURES = 5
const WINDOW_MS = 15 * 60 * 1000
const MAX_TRACKED_KEYS = 10_000

const attempts = globalThis.__loginAttempts ?? new Map()
globalThis.__loginAttempts = attempts

function prune(now) {
  for (const [key, entry] of attempts) {
    if (entry.resetAt <= now) attempts.delete(key)
  }
}

export function checkRateLimit(key) {
  const now = Date.now()
  const entry = attempts.get(key)

  if (!entry || entry.resetAt <= now) return { allowed: true }
  if (entry.count < MAX_FAILURES) return { allowed: true }

  return { allowed: false, retryAfterSeconds: Math.ceil((entry.resetAt - now) / 1000) }
}

export function recordFailure(key) {
  const now = Date.now()
  if (attempts.size >= MAX_TRACKED_KEYS) prune(now)

  const entry = attempts.get(key)

  if (!entry || entry.resetAt <= now) {
    attempts.set(key, { count: 1, resetAt: now + WINDOW_MS })
  } else {
    entry.count += 1
  }
}

export function clearFailures(key) {
  attempts.delete(key)
}
