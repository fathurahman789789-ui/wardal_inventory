import pool from '@/lib/db'
import bcrypt from 'bcryptjs'
import { requireAdmin } from '@/lib/auth'
import { isValidUUID } from '@/lib/validation'

export const runtime = 'nodejs'

export async function PATCH(request, { params }) {
  const auth = await requireAdmin()
  if (auth.error) return auth.error
  let client
  try {
    const { id } = await params
    if (!isValidUUID(id)) return Response.json({ success: false, message: 'ID pengguna tidak valid' }, { status: 400 })
    const body = await request.json()
    const name = typeof body.name === 'string' ? body.name.trim() : ''
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : ''
    const role = body.role
    const password = body.password
    if (!name || !email || !role) return Response.json({ success: false, message: 'Nama, email, dan role wajib diisi' }, { status: 400 })
    if (name.length > 100 || email.length > 150) return Response.json({ success: false, message: 'Panjang nama atau email melebihi batas' }, { status: 400 })
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return Response.json({ success: false, message: 'Format email tidak valid' }, { status: 400 })
    if (!['ADMIN', 'STAFF'].includes(role)) return Response.json({ success: false, message: 'Role harus ADMIN atau STAFF' }, { status: 400 })
    if (password !== undefined && (typeof password !== 'string' || password.length < 12)) return Response.json({ success: false, message: 'Password baru minimal 12 karakter' }, { status: 400 })
    if (id === auth.session.id) {
      const current = await pool.query('SELECT role FROM users WHERE id = $1', [id])
      if (current.rows[0]?.role !== role) return Response.json({ success: false, message: 'Kamu tidak dapat mengubah role akun sendiri' }, { status: 403 })
    }
    const passwordHash = password !== undefined ? await bcrypt.hash(password, 12) : null
    client = await pool.connect()
    await client.query('BEGIN')
    // Advisory lock membuat pemeriksaan admin terakhir aman terhadap request bersamaan.
    await client.query('SELECT pg_advisory_xact_lock($1)', [7142026])
    const target = await client.query('SELECT id, role, is_active FROM users WHERE id = $1 FOR UPDATE', [id])
    if (!target.rowCount || !target.rows[0].is_active) {
      await client.query('ROLLBACK')
      return Response.json({ success: false, message: 'Pengguna tidak ditemukan' }, { status: 404 })
    }
    if (target.rows[0].role === 'ADMIN' && role !== 'ADMIN') {
      const count = await client.query("SELECT COUNT(*)::int AS total FROM users WHERE role = 'ADMIN' AND is_active = TRUE")
      if (count.rows[0].total <= 1) {
        await client.query('ROLLBACK')
        return Response.json({ success: false, message: 'Role admin terakhir tidak dapat diubah. Aktifkan admin lain terlebih dahulu.' }, { status: 409 })
      }
    }
    const result = await client.query(
      `UPDATE users SET name = $1, email = $2, role = $3, password_hash = COALESCE($4, password_hash), token_version = token_version + CASE WHEN $4::text IS NOT NULL THEN 1 ELSE 0 END, updated_at = CURRENT_TIMESTAMP WHERE id = $5 AND is_active = TRUE RETURNING id, name, email, role, is_active, updated_at`,
      [name, email, role, passwordHash, id]
    )
    await client.query('COMMIT')
    return Response.json({ success: true, message: 'Pengguna berhasil diperbarui', data: result.rows[0] })
  } catch (error) {
    if (client) await client.query('ROLLBACK').catch(() => {})
    if (error.code === '23505') return Response.json({ success: false, message: 'Email sudah digunakan' }, { status: 409 })
    console.error('PATCH users:', error)
    return Response.json({ success: false, message: 'Gagal memperbarui pengguna' }, { status: 500 })
  } finally { client?.release() }
}

export async function DELETE(request, { params }) {
  const auth = await requireAdmin()
  if (auth.error) return auth.error
  let client
  try {
    const { id } = await params
    if (!isValidUUID(id)) return Response.json({ success: false, message: 'ID pengguna tidak valid' }, { status: 400 })
    if (id === auth.session.id) return Response.json({ success: false, message: 'Kamu tidak dapat menonaktifkan akun sendiri' }, { status: 403 })
    client = await pool.connect()
    await client.query('BEGIN')
    await client.query('SELECT pg_advisory_xact_lock($1)', [7142026])
    const target = await client.query('SELECT id, role, is_active FROM users WHERE id = $1 FOR UPDATE', [id])
    if (!target.rowCount || !target.rows[0].is_active) {
      await client.query('ROLLBACK')
      return Response.json({ success: false, message: 'Pengguna tidak ditemukan' }, { status: 404 })
    }
    if (target.rows[0].role === 'ADMIN') {
      const count = await client.query("SELECT COUNT(*)::int AS total FROM users WHERE role = 'ADMIN' AND is_active = TRUE")
      if (count.rows[0].total <= 1) {
        await client.query('ROLLBACK')
        return Response.json({ success: false, message: 'Admin terakhir tidak dapat dinonaktifkan. Aktifkan admin lain terlebih dahulu.' }, { status: 409 })
      }
    }
    const result = await client.query('UPDATE users SET is_active = FALSE, updated_at = CURRENT_TIMESTAMP WHERE id = $1 AND is_active = TRUE RETURNING id, name, email, role', [id])
    await client.query('COMMIT')
    return Response.json({ success: true, message: 'Pengguna berhasil dinonaktifkan', data: result.rows[0] })
  } catch (error) {
    if (client) await client.query('ROLLBACK').catch(() => {})
    console.error('DELETE users:', error)
    return Response.json({ success: false, message: 'Gagal menonaktifkan pengguna' }, { status: 500 })
  } finally { client?.release() }
}
