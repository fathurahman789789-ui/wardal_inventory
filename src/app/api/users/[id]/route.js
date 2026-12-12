
import pool from '@/lib/db'
import bcrypt from 'bcryptjs'
import { requireAdmin } from '@/lib/auth'

export const runtime = 'nodejs'

const isValidUUID = (id) => {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)
}

// PATCH: Memperbarui pengguna
export async function PATCH(request, { params }) {
  const auth = await requireAdmin()
  if (auth.error) return auth.error

  try {
    const { id } = await params

    if (!isValidUUID(id)) {
      return Response.json(
        { success: false, message: 'ID pengguna tidak valid' },
        { status: 400 }
      )
    }

    const body = await request.json()

    const name =
      typeof body.name === 'string' ? body.name.trim() : ''

    const email =
      typeof body.email === 'string'
        ? body.email.trim().toLowerCase()
        : ''

    const role = body.role
    const password = body.password

    if (!name || !email || !role) {
      return Response.json(
        { success: false, message: 'Nama, email, dan role wajib diisi' },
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

    if (!['ADMIN', 'STAFF'].includes(role)) {
      return Response.json(
        { success: false, message: 'Role tidak valid' },
        { status: 400 }
      )
    }

    if (password !== undefined &&
        (typeof password !== 'string' || password.length < 12)) {
      return Response.json(
        { success: false, message: 'Password baru minimal 12 karakter' },
        { status: 400 }
      )
    }

    // Mencegah admin mengubah role akunnya sendiri
    if (id === auth.session.id) {
      const currentUser = await pool.query(
        'SELECT role FROM users WHERE id = $1',
        [id]
      )

      if (currentUser.rows[0]?.role !== role) {
        return Response.json(
          {
            success: false,
            message: 'Kamu tidak dapat mengubah role akun sendiri',
          },
          { status: 403 }
        )
      }
    }

    const passwordHash =
      password !== undefined
        ? await bcrypt.hash(password, 12)
        : null

    const result = await pool.query(
      `UPDATE users
       SET name = $1,
           email = $2,
           role = $3,
           password_hash = COALESCE($4, password_hash),
           updated_at = CURRENT_TIMESTAMP
       WHERE id = $5 AND is_active = TRUE
       RETURNING id, name, email, role, is_active, updated_at`,
      [name, email, role, passwordHash, id]
    )

    if (result.rowCount === 0) {
      return Response.json(
        { success: false, message: 'Pengguna tidak ditemukan' },
        { status: 404 }
      )
    }

    return Response.json({
      success: true,
      message: 'Pengguna berhasil diperbarui',
      data: result.rows[0],
    })
  } catch (error) {
    if (error.code === '23505') {
      return Response.json(
        { success: false, message: 'Email sudah digunakan' },
        { status: 409 }
      )
    }

    console.error('PATCH users:', error)

    return Response.json(
      { success: false, message: 'Gagal memperbarui pengguna' },
      { status: 500 }
    )
  }
}

// DELETE: Menonaktifkan pengguna
export async function DELETE(request, { params }) {
  const auth = await requireAdmin()
  if (auth.error) return auth.error

  try {
    const { id } = await params

    if (!isValidUUID(id)) {
      return Response.json(
        { success: false, message: 'ID pengguna tidak valid' },
        { status: 400 }
      )
    }

    if (id === auth.session.id) {
      return Response.json(
        {
          success: false,
          message: 'Kamu tidak dapat menonaktifkan akun sendiri',
        },
        { status: 403 }
      )
    }

    const result = await pool.query(
      `UPDATE users
       SET is_active = FALSE,
           updated_at = CURRENT_TIMESTAMP
       WHERE id = $1 AND is_active = TRUE
       RETURNING id, name, email, role`,
      [id]
    )

    if (result.rowCount === 0) {
      return Response.json(
        { success: false, message: 'Pengguna tidak ditemukan' },
        { status: 404 }
      )
    }

    return Response.json({
      success: true,
      message: 'Pengguna berhasil dinonaktifkan',
      data: result.rows[0],
    })
  } catch (error) {
    console.error('DELETE users:', error)

    return Response.json(
      { success: false, message: 'Gagal menonaktifkan pengguna' },
      { status: 500 }
    )
  }
}
