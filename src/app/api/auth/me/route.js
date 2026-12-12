import { getSession } from '@/lib/auth'

export const runtime = 'nodejs'

export async function GET() {
  try {
    const user = await getSession()

    if (!user) {
      return Response.json(
        { success: false, message: 'Belum login' },
        { status: 401 }
      )
    }

    return Response.json({
      success: true,
      data: {
        id: user.id,
        email: user.email,
        role: user.role,
      },
    })
  } catch (error) {
    console.error('GET /api/auth/me:', error)
    return Response.json(
      { success: false, message: 'Gagal memeriksa sesi' },
      { status: 500 }
    )
  }
}