import pool from '@/lib/db'

export const runtime = 'nodejs'

export async function GET() {
  try {
    const result = await pool.query('SELECT NOW()')

    return Response.json({
      success: true,
      message: 'Database berhasil terhubung',
      time: result.rows[0].now,
    })
  } catch (error) {
    console.error('Database connection error:', error)

    return Response.json(
      {
        success: false,
        message: 'Koneksi database gagal',
      },
      { status: 500 }
    )
  }
}