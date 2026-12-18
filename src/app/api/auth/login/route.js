import { NextResponse } from 'next/server'
import bcrypt from 'bcryptjs'
import pool from '@/lib/db'
import { createToken } from '@/lib/auth'

export const runtime = 'nodejs'

export async function POST(request) {
  try {
    const body = await request.json()
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : ''
    const password = typeof body.password === 'string' ? body.password : ''

    if (!email || !password) {
      return NextResponse.json(
        { success: false, message: 'Email dan password wajib diisi' },
        { status: 400 }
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

    if (!dbUser || !dbUser.is_active) {
      return NextResponse.json(
        { success: false, message: 'Email atau password salah' },
        { status: 401 }
      )
    }

    const isPasswordValid = await bcrypt.compare(password, dbUser.password_hash)

    if (!isPasswordValid) {
      return NextResponse.json(
        { success: false, message: 'Email atau password salah' },
        { status: 401 }
      )
    }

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
    return NextResponse.json(
      { success: false, message: error.message || 'Gagal login' },
      { status: 500 }
    )
  }
}