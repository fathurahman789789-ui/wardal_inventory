import { cookies } from 'next/headers'
import { SignJWT, jwtVerify } from 'jose'
import { NextResponse } from 'next/server'
import pool from '@/lib/db'

const COOKIE_NAME = 'wardal_session'

function getSecretKey() {
  const secret = process.env.AUTH_SECRET || process.env.JWT_SECRET

  if (!secret) {
    throw new Error(
      'AUTH_SECRET atau JWT_SECRET wajib diisi di environment variable'
    )
  }

  return new TextEncoder().encode(secret)
}

// Membuat JWT
export async function createToken(payload, expiresIn = '7d') {
  const secretKey = getSecretKey()

  return await new SignJWT(payload)
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime(expiresIn)
    .sign(secretKey)
}

// Memeriksa keaslian dan masa berlaku JWT
export async function verifyToken(token) {
  try {
    const secretKey = getSecretKey()
    const { payload } = await jwtVerify(token, secretKey)

    return payload
  } catch {
    return null
  }
}

// Mengambil sesi sekaligus memeriksa pengguna di database
export async function getSession() {
  const cookieStore = await cookies()
  const token = cookieStore.get(COOKIE_NAME)?.value

  if (!token) {
    return null
  }

  const payload = await verifyToken(token)

  if (!payload || typeof payload.id !== 'string') {
    return null
  }

  // Ambil data terbaru dari PostgreSQL
  const result = await pool.query(
    `SELECT id, name, email, role, is_active, token_version
     FROM users
     WHERE id = $1
     LIMIT 1`,
    [payload.id]
  )

  const user = result.rows[0]

  // kembalikan null jika user tidak aktif atau tidak ditemukan
  if (!user || !user.is_active || Number(payload.token_version) !== Number(user.token_version)) {
    return null
  }

  // Gunakan data terbaru dari database, bukan dari JWT
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
  }
}

// Memeriksa apakah pengguna sudah login
export async function requireAuth() {
  try {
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
  } catch (error) {
    console.error('requireAuth:', error)

    return {
      error: NextResponse.json(
        {
          success: false,
          message: 'Gagal memeriksa autentikasi',
        },
        { status: 500 }
      ),
    }
  }
}

// Memeriksa apakah pengguna memiliki role ADMIN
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
