import { cookies } from 'next/headers'
import { SignJWT, jwtVerify } from 'jose'
import { NextResponse } from 'next/server'

const COOKIE_NAME = 'wardal_session'

function getSecretKey() {
  const secret = process.env.AUTH_SECRET || process.env.JWT_SECRET
  if (!secret) {
    throw new Error('AUTH_SECRET atau JWT_SECRET wajib diisi di environment variable')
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

  const payload = await verifyToken(token)
  if (!payload) return null

  return {
    id: payload.id,
    name: payload.name,
    email: payload.email,
    role: payload.role,
  }
}

export async function requireAuth() {
  const session = await getSession()

  if (!session) {
    return {
      error: NextResponse.json(
        {
          success: false,
          message: 'Unauthorized. Silakan login terlebih dahulu.',
        },
        { status: 401 }
      ),
    }
  }

  return { session }
}

export async function requireAdmin() {
  const auth = await requireAuth()

  if (auth.error) {
    return auth
  }

  if (auth.session.role !== 'ADMIN') {
    return {
      error: NextResponse.json(
        {
          success: false,
          message: 'Forbidden: khusus ADMIN',
        },
        { status: 403 }
      ),
    }
  }

  return { session: auth.session }
}