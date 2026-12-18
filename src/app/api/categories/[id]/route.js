import pool from '@/lib/db'
import { requireAuth, requireAdmin } from '@/lib/auth'

export const runtime = 'nodejs'

// Memvalidasi format UUID
const isValidUUID = (id) =>
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)

// UPDATE: Mengubah kategori
export async function PATCH(request, { params }) {
  try {
    const auth = await requireAdmin()
    if (auth.error) return auth.error

    const { id } = await params

    if (!isValidUUID(id)) {
      return Response.json(
        { success: false, message: 'ID kategori tidak valid' },
        { status: 400 }
      )
    }

    const body = await request.json()

    const name =
      typeof body.name === 'string' ? body.name.trim() : ''

    const description =
      typeof body.description === 'string'
        ? body.description.trim() || null
        : null

    if (!name) {
      return Response.json(
        { success: false, message: 'Nama kategori wajib diisi' },
        { status: 400 }
      )
    }

    if (name.length > 100) {
      return Response.json(
        { success: false, message: 'Nama maksimal 100 karakter' },
        { status: 400 }
      )
    }

    const result = await pool.query(
      `UPDATE categories
       SET name = $1, description = $2
       WHERE id = $3 AND is_active = TRUE
       RETURNING *`,
      [name, description, id]
    )

    if (result.rowCount === 0) {
      return Response.json(
        { success: false, message: 'Kategori tidak ditemukan' },
        { status: 404 }
      )
    }

    return Response.json({
      success: true,
      message: 'Kategori berhasil diperbarui',
      data: result.rows[0],
    })
  } catch (error) {
    if (error.code === '23505') {
      return Response.json(
        { success: false, message: 'Nama kategori sudah digunakan' },
        { status: 409 }
      )
    }

    console.error('PATCH categories:', error)

    return Response.json(
      { success: false, message: 'Gagal memperbarui kategori' },
      { status: 500 }
    )
  }
}

// DELETE: Menonaktifkan kategori
export async function DELETE(request, { params }) {

  try {
    const auth = await requireAdmin()
    if (auth.error) return auth.error
    
    const { id } = await params

    if (!isValidUUID(id)) {
      return Response.json(
        { success: false, message: 'ID kategori tidak valid' },
        { status: 400 }
      )
    }

    const result = await pool.query(
      `UPDATE categories
       SET is_active = FALSE
       WHERE id = $1 AND is_active = TRUE
       RETURNING id`,
      [id]
    )

    if (result.rowCount === 0) {
      return Response.json(
        { success: false, message: 'Kategori tidak ditemukan' },
        { status: 404 }
      )
    }

    return Response.json({
      success: true,
      message: 'Kategori berhasil dinonaktifkan',
    })
  } catch (error) {
    console.error('DELETE categories:', error)

    return Response.json(
      { success: false, message: 'Gagal menonaktifkan kategori' },
      { status: 500 }
    )
  }
}
