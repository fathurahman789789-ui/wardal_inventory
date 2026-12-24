import { NextResponse } from 'next/server'
import bcrypt from 'bcryptjs'
import pool from '@/lib/db'
import { createToken } from '@/lib/auth'
import { checkRateLimit, recordFailure, clearFailures } from '@/lib/rate-limit'

export const runtime = 'nodejs'

const GENERIC_ERROR = 'Email atau password salah'

const DUMMY_HASH = bcrypt.hashSync('dummy-password-untuk-pembanding', 12)

function clientIp(request) {
  return (
    request.headers.get('x-forwarded-for')?.split(',')[0].trim() ||
    request.headers.get('x-real-ip') ||
    'unknown'
  )
}

function jsonError(message, status, headers) {
  return NextResponse.json({ success: false, message }, { status, headers })
}

export async function POST(request) {
  try {
    const body = await request.json().catch(() => null)

    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return jsonError('Body permintaan tidak valid', 400)
    }

    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : ''
    const password = typeof body.password === 'string' ? body.password : ''

    if (!email || !password) {
      return jsonError('Email dan password wajib diisi', 400)
    }

    if (email.length > 255 || password.length > 1024) {
      return jsonError(GENERIC_ERROR, 401)
    }

    // Batasi percobaan per kombinasi IP + email.
    const rateKey = `${clientIp(request)}:${email}`
    const limit = checkRateLimit(rateKey)

    if (!limit.allowed) {
      return jsonError(
        'Terlalu banyak percobaan login. Coba lagi beberapa menit lagi.',
        429,
        { 'Retry-After': String(limit.retryAfterSeconds) }
      )
    }

    const result = await pool.query(
      `SELECT id, name, email, password_hash, role, is_active, token_version
       FROM users
       WHERE LOWER(email) = $1
       LIMIT 1`,
      [email]
    )

    const dbUser = result.rows[0]

    // Selalu jalankan bcrypt.compare, juga saat akun tidak ada atau nonaktif.
    const isPasswordValid = await bcrypt.compare(
      password,
      dbUser?.password_hash ?? DUMMY_HASH
    )

    if (!dbUser || !dbUser.is_active || !isPasswordValid) {
      recordFailure(rateKey)
      return jsonError(GENERIC_ERROR, 401)
    }

    clearFailures(rateKey)

    const userData = {
      id: dbUser.id,
      name: dbUser.name,
      email: dbUser.email,
      role: dbUser.role,
    }

    const token = await createToken({
      id: userData.id,
      token_version: dbUser.token_version,
    })

    const response = NextResponse.json({
      success: true,
      message: 'Login berhasil',
      data: userData,
    })

    response.cookies.set('wardal_session', token, {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      path: '/',
      maxAge: 60 * 60 * 24 * 7, // 7 hari
    })

    return response
  } catch (error) {
    console.error('POST /api/auth/login:', error)
    // Pesan error internal (misalnya konfigurasi atau database) tidak dikirim ke klien.
    return jsonError('Gagal login. Silakan coba lagi.', 500)
  }
}