import { cookies } from 'next/headers'
import { SignJWT, jwtVerify } from 'jose'

const COOKIE_NAME = 'wardal_session'

function getSecretKey() {
  const secret = process.env.AUTH_SECRET || process.env.JWT_SECRET
  if (!secret) {
    throw new Error('AUTH_SECRET wajib diisi di environment variable')
  }
  return new TextEncoder().encode(secret)
}

export async function createToken(payload, expiresIn = '7d') {
  const secretKey = getSecretKey()

  return await new SignJWT(payload)
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime(expiresIn)
    .sign(secretKey)
}

export async function verifyToken(token) {
  try {
    const secretKey = getSecretKey()
    const { payload } = await jwtVerify(token, secretKey)
    return payload
  } catch {
    return null
  }
}

export async function getSession() {
  const cookieStore = await cookies()
  const token = cookieStore.get(COOKIE_NAME)?.value
  if (!token) return null

  return await verifyToken(token)
}

export async function requireAdmin() {
  const session = await getSession()

  if (!session) {
    return {
      error: Response.json(
        { success: false, message: 'Unauthorized' },
        { status: 401 }
      ),
    }
  }

  if (session.role !== 'ADMIN') {
    return {
      error: Response.json(
        { success: false, message: 'Forbidden: khusus ADMIN' },
        { status: 403 }
      ),
    }
  }

  return { session }
}