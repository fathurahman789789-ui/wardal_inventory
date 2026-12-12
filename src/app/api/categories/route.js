
import pool from '@/lib/db'

export async function GET() {
  try {
    const result = await pool.query(`
      SELECT id, name, description, is_active, created_at
      FROM categories
      WHERE is_active = TRUE
      ORDER BY created_at DESC
    `)

    return Response.json({
      success: true,
      data: result.rows,
    })
  } catch (error) {
    console.error('GET categories:', error)

    return Response.json(
      { success: false, message: 'Gagal mengambil kategori' },
      { status: 500 }
    )
  }
}

export async function POST(request) {
  try {
    const body = await request.json()

    const name = body.name?.trim()
    const description = body.description?.trim() || null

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
      `INSERT INTO categories (name, description)
       VALUES ($1, $2)
       RETURNING *`,
      [name, description]
    )

    return Response.json(
      {
        success: true,
        message: 'Kategori berhasil ditambahkan',
        data: result.rows[0],
      },
      { status: 201 }
    )
  } catch (error) {
    if (error.code === '23505') {
      return Response.json(
        { success: false, message: 'Nama kategori sudah digunakan' },
        { status: 409 }
      )
    }

    console.error('POST categories:', error)

    return Response.json(
      { success: false, message: 'Gagal menambahkan kategori' },
      { status: 500 }
    )
  }
}
