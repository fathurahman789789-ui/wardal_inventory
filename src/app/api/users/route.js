
import pool from '@/lib/db'
import bcrypt from 'bcryptjs'
import { requireAdmin } from '@/lib/auth'

export const runtime = 'nodejs'

// GET: Menampilkan daftar pengguna
export async function GET(request) {
  const auth = await requireAdmin()
  if (auth.error) return auth.error

  try {
    const { searchParams } = new URL(request.url)
    const search = searchParams.get('search')?.trim() || ''
    if (search.length > 100) return Response.json({ success: false, message: 'Pencarian maksimal 100 karakter' }, { status: 400 })

    const values = []
    let whereClause = ''

    if (search) {
      values.push(`%${search}%`)
      whereClause = `
        WHERE name ILIKE $1
        OR email ILIKE $1
      `
    }

    const result = await pool.query(
      `SELECT id, name, email, role, is_active, created_at, updated_at
       FROM users
       ${whereClause}
       ORDER BY created_at DESC`,
      values
    )

    return Response.json({
      success: true,
      data: result.rows,
      total: result.rowCount,
    })
  } catch (error) {
    console.error('GET users:', error)

    return Response.json(
      { success: false, message: 'Gagal mengambil data pengguna' },
      { status: 500 }
    )
  }
}

// POST: Membuat pengguna baru
export async function POST(request) {
  const auth = await requireAdmin()
  if (auth.error) return auth.error

  try {
    const body = await request.json()

    const name =
      typeof body.name === 'string' ? body.name.trim() : ''

    const email =
      typeof body.email === 'string'
        ? body.email.trim().toLowerCase()
        : ''

    const password =
      typeof body.password === 'string' ? body.password : ''

    const role = body.role

    if (!name || !email || !password || !role) {
      return Response.json(
        { success: false, message: 'Semua field wajib diisi' },
        { status: 400 }
      )
    }

    if (name.length > 100 || email.length > 150) {
      return Response.json(
        { success: false, message: 'Panjang nama atau email melebihi batas' },
        { status: 400 }
      )
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return Response.json(
        { success: false, message: 'Format email tidak valid' },
        { status: 400 }
      )
    }

    if (password.length < 12) {
      return Response.json(
        { success: false, message: 'Password minimal 12 karakter' },
        { status: 400 }
      )
    }

    if (!['ADMIN', 'STAFF'].includes(role)) {
      return Response.json(
        { success: false, message: 'Role harus ADMIN atau STAFF' },
        { status: 400 }
      )
    }

    const passwordHash = await bcrypt.hash(password, 12)

    const result = await pool.query(
      `INSERT INTO users (name, email, password_hash, role)
       VALUES ($1, $2, $3, $4)
       RETURNING id, name, email, role, is_active, created_at`,
      [name, email, passwordHash, role]
    )

    return Response.json(
      {
        success: true,
        message: 'Pengguna berhasil ditambahkan',
        data: result.rows[0],
      },
      { status: 201 }
    )
  } catch (error) {
    if (error.code === '23505') {
      return Response.json(
        { success: false, message: 'Email sudah digunakan' },
        { status: 409 }
      )
    }

    console.error('POST users:', error)

    return Response.json(
      { success: false, message: 'Gagal menambahkan pengguna' },
      { status: 500 }
    )
  }
}
