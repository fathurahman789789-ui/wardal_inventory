import pool from '@/lib/db'
import { requireAuth, requireAdmin } from '@/lib/auth'

export const runtime = 'nodejs'

// Validasi format UUID
const isValidUUID = (id) => {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)
}

// Memperbarui supplier
export async function PATCH(request, { params }) {
  try {
    const auth = await requireAdmin()
    if (auth.error) return auth.error

    const { id } = await params

    if (!isValidUUID(id)) {
      return Response.json(
        { success: false, message: 'ID supplier tidak valid' },
        { status: 400 }
      )
    }

    const body = await request.json()

    const name =
      typeof body.name === 'string' ? body.name.trim() : ''

    const phone =
      typeof body.phone === 'string' ? body.phone.trim() || null : null

    const email =
      typeof body.email === 'string' ? body.email.trim() || null : null

    const address =
      typeof body.address === 'string' ? body.address.trim() || null : null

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

    if (phone && phone.length > 20) {
      return Response.json(
        { success: false, message: 'Nomor telepon maksimal 20 karakter' },
        { status: 400 }
      )
    }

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
      `UPDATE suppliers
       SET name = $1,
           phone = $2,
           email = $3,
           address = $4
       WHERE id = $5 AND is_active = TRUE
       RETURNING *`,
      [name, phone, email, address, id]
    )

    if (result.rowCount === 0) {
      return Response.json(
        { success: false, message: 'Supplier tidak ditemukan' },
        { status: 404 }
      )
    }

    return Response.json({
      success: true,
      message: 'Supplier berhasil diperbarui',
      data: result.rows[0],
    })
  } catch (error) {
    console.error('PATCH suppliers:', error)

    return Response.json(
      {
        success: false,
        message: 'Gagal memperbarui supplier',
      },
      { status: 500 }
    )
  }
}

// Menonaktifkan supplier
export async function DELETE(request, { params }) {
  try {
    const auth = await requireAdmin()
    if (auth.error) return auth.error
    
    const { id } = await params

    if (!isValidUUID(id)) {
      return Response.json(
        { success: false, message: 'ID supplier tidak valid' },
        { status: 400 }
      )
    }

    const result = await pool.query(
      `UPDATE suppliers
       SET is_active = FALSE
       WHERE id = $1 AND is_active = TRUE
       RETURNING id`,
      [id]
    )

    if (result.rowCount === 0) {
      return Response.json(
        { success: false, message: 'Supplier tidak ditemukan' },
        { status: 404 }
      )
    }

    return Response.json({
      success: true,
      message: 'Supplier berhasil dinonaktifkan',
    })
  } catch (error) {
    console.error('DELETE suppliers:', error)

    return Response.json(
      {
        success: false,
        message: 'Gagal menonaktifkan supplier',
      },
      { status: 500 }
    )
  }
}