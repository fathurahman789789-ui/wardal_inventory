import pool from '@/lib/db'
import { requireAuth, requireAdmin } from '@/lib/auth'

export const runtime = 'nodejs'

export async function GET() {
  try {
    const auth = await requireAuth()
    if (auth.error) return auth.error

    const result = await pool.query(`
      SELECT id, name, phone, email, address, is_active, created_at
      FROM suppliers
      WHERE is_active = TRUE
      ORDER BY created_at DESC
    `)

    return Response.json({
      success: true,
      data: result.rows,
    })
  } catch (error) {
    console.error('GET suppliers:', error)

    return Response.json(
      {
        success: false,
        message: 'Gagal mengambil data supplier',
      },
      { status: 500 }
    )
  }
}

export async function POST(request) {
  try {
    const auth = await requireAdmin()
    if (auth.error) return auth.error
    
    const body = await request.json()

    const name =
      typeof body.name === 'string' ? body.name.trim() : ''

    const phone =
      typeof body.phone === 'string' ? body.phone.trim() || null : null

    const email =
      typeof body.email === 'string' ? body.email.trim() || null : null

    const address =
      typeof body.address === 'string' ? body.address.trim() || null : null

    // Validasi nama
    if (!name) {
      return Response.json(
        { success: false, message: 'Nama supplier wajib diisi' },
        { status: 400 }
      )
    }

    if (name.length > 150) {
      return Response.json(
        { success: false, message: 'Nama supplier maksimal 150 karakter' },
        { status: 400 }
      )
    }

    // Validasi nomor telepon
    if (phone && phone.length > 20) {
      return Response.json(
        { success: false, message: 'Nomor telepon maksimal 20 karakter' },
        { status: 400 }
      )
    }

    // Validasi email
    if (email && email.length > 150) {
      return Response.json(
        { success: false, message: 'Email maksimal 150 karakter' },
        { status: 400 }
      )
    }

    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return Response.json(
        { success: false, message: 'Format email tidak valid' },
        { status: 400 }
      )
    }

    const result = await pool.query(
      `INSERT INTO suppliers (name, phone, email, address)
       VALUES ($1, $2, $3, $4)
       RETURNING *`,
      [name, phone, email, address]
    )

    return Response.json(
      {
        success: true,
        message: 'Supplier berhasil ditambahkan',
        data: result.rows[0],
      },
      { status: 201 }
    )
  } catch (error) {
    console.error('POST suppliers:', error)

    return Response.json(
      {
        success: false,
        message: 'Gagal menambahkan supplier',
      },
      { status: 500 }
    )
  }
}