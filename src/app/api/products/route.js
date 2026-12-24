
import { NextResponse } from 'next/server'
import pool from '@/lib/db'
import { requireAuth, requireAdmin } from '@/lib/auth'
import { parsePagination } from '@/lib/validation'
import { writeAuditLog } from '@/lib/audit-logs'

export const runtime = 'nodejs'

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

const ALLOWED_STATUSES = ['active', 'inactive', 'all']

function parseNumber(value, defaultValue = null) {
  if (value === undefined || value === null || value === '') {
    return defaultValue
  }

  const number = Number(value)
  return Number.isFinite(number) ? number : null
}

// GET: Mengambil daftar produk
export async function GET(request) {
  try {
    const auth = await requireAuth()
    if (auth.error) return auth.error

    const { searchParams } = new URL(request.url)

    // Pagination
    const pagination = parsePagination(searchParams)

    if (pagination.error) {
      return NextResponse.json(
        { success: false, message: pagination.error },
        { status: 400 }
      )
    }

    const { page, limit, offset } = pagination

    // Parameter pencarian
    const search = searchParams.get('search')?.trim() || ''
    const categoryId = searchParams.get('category_id')
    const status = searchParams.get('status') || 'active'

    // Validasi pencarian
    if (search.length > 100) {
      return NextResponse.json(
        {
          success: false,
          message: 'Pencarian maksimal 100 karakter',
        },
        { status: 400 }
      )
    }

    // Validasi kategori
    if (categoryId && !UUID_REGEX.test(categoryId)) {
      return NextResponse.json(
        {
          success: false,
          message: 'ID kategori tidak valid',
        },
        { status: 400 }
      )
    }

    // Validasi status
    if (!ALLOWED_STATUSES.includes(status)) {
      return NextResponse.json(
        {
          success: false,
          message: 'Status filter tidak valid',
        },
        { status: 400 }
      )
    }

    const conditions = []
    const values = []

    // Filter status produk
    if (status === 'active') {
      conditions.push('p.is_active = TRUE')
    } else if (status === 'inactive') {
      conditions.push('p.is_active = FALSE')
    }

    // Jika status all, tidak menambahkan kondisi is_active.
    // Dengan demikian produk aktif dan nonaktif ditampilkan.

    // Filter pencarian
    if (search) {
      values.push(`%${search}%`)

      conditions.push(`(
        p.sku ILIKE $${values.length}
        OR p.name ILIKE $${values.length}
        OR p.unit ILIKE $${values.length}
      )`)
    }

    // Filter kategori
    if (categoryId) {
      values.push(categoryId)
      conditions.push(`p.category_id = $${values.length}`)
    }

    const whereClause = conditions.length > 0
      ? `WHERE ${conditions.join(' AND ')}`
      : ''

    // Menghitung total produk sesuai filter
    const countResult = await pool.query(
      `SELECT COUNT(*)::int AS total
       FROM products p
       ${whereClause}`,
      values
    )

    // Mengambil data produk
    const dataResult = await pool.query(
      `SELECT
          p.id,
          p.sku,
          p.name,
          p.category_id,
          c.name AS category_name,
          p.purchase_price,
          p.selling_price,
          p.stock_quantity,
          p.minimum_stock,
          p.unit,
          p.is_active,
          p.created_at,
          p.updated_at
       FROM products p
       JOIN categories c ON c.id = p.category_id
       ${whereClause}
       ORDER BY p.created_at DESC, p.id DESC
       LIMIT $${values.length + 1}
       OFFSET $${values.length + 2}`,
      [...values, limit, offset]
    )

    const total = countResult.rows[0].total

    return NextResponse.json({
      success: true,
      data: dataResult.rows,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    })
  } catch (error) {
    console.error('GET products:', error)

    return NextResponse.json(
      {
        success: false,
        message: 'Gagal mengambil data produk',
      },
      { status: 500 }
    )
  }
}

// POST: Menambahkan atau mengaktifkan kembali produk
export async function POST(request) {
  const auth = await requireAdmin()
  if (auth.error) return auth.error

  let client

  try {
    const body = await request.json()

    // Stok tidak boleh diatur melalui CRUD produk.
    if (Object.hasOwn(body, 'stock_quantity')) {
      return NextResponse.json(
        {
          success: false,
          message:
            'Stok tidak dapat diatur melalui produk. Gunakan modul pengelolaan stok.',
        },
        { status: 400 }
      )
    }

    // Field yang diperbolehkan
    const allowedFields = [
      'sku',
      'name',
      'category_id',
      'purchase_price',
      'selling_price',
      'minimum_stock',
      'unit',
    ]

    const unknownFields = Object.keys(body).filter(
      key => !allowedFields.includes(key)
    )

    if (unknownFields.length > 0) {
      return NextResponse.json(
        {
          success: false,
          message: `Field tidak dikenali: ${unknownFields.join(', ')}`,
        },
        { status: 400 }
      )
    }

    // Normalisasi data
    const sku =
      typeof body.sku === 'string'
        ? body.sku.trim().toUpperCase()
        : ''

    const name =
      typeof body.name === 'string'
        ? body.name.trim()
        : ''

    const categoryId = body.category_id

    const unit =
      typeof body.unit === 'string'
        ? body.unit.trim().toUpperCase()
        : ''

    const purchasePrice = parseNumber(body.purchase_price, 0)
    const sellingPrice = parseNumber(body.selling_price)
    const minimumStock = parseNumber(body.minimum_stock, 0)

    // Validasi field wajib
    if (!sku || !name || !categoryId || !unit) {
      return NextResponse.json(
        {
          success: false,
          message: 'SKU, nama, kategori, dan satuan wajib diisi',
        },
        { status: 400 }
      )
    }

    // Validasi panjang data
    if (
      sku.length > 80 ||
      name.length > 180 ||
      unit.length > 30
    ) {
      return NextResponse.json(
        {
          success: false,
          message: 'Panjang data melebihi batas kolom',
        },
        { status: 400 }
      )
    }

    // Validasi UUID kategori
    if (
      typeof categoryId !== 'string' ||
      !UUID_REGEX.test(categoryId)
    ) {
      return NextResponse.json(
        {
          success: false,
          message: 'ID kategori tidak valid',
        },
        { status: 400 }
      )
    }

    // Validasi harga dan minimum stok
    if (
      purchasePrice === null ||
      sellingPrice === null ||
      minimumStock === null ||
      purchasePrice < 0 ||
      sellingPrice < 0 ||
      !Number.isSafeInteger(minimumStock) ||
      minimumStock < 0
    ) {
      return NextResponse.json(
        {
          success: false,
          message:
            'Harga dan minimum stok harus berupa angka valid dan tidak negatif',
        },
        { status: 400 }
      )
    }

    client = await pool.connect()
    await client.query('BEGIN')

    // Memastikan kategori masih aktif
    const categoryResult = await client.query(
      `SELECT id
       FROM categories
       WHERE id = $1 AND is_active = TRUE
       FOR SHARE`,
      [categoryId]
    )

    if (categoryResult.rowCount === 0) {
      await client.query('ROLLBACK')

      return NextResponse.json(
        {
          success: false,
          message: 'Kategori tidak ditemukan atau tidak aktif',
        },
        { status: 400 }
      )
    }

    // Mencari SKU tanpa membedakan huruf besar/kecil
    // FOR UPDATE mencegah perubahan bersamaan pada produk yang ditemukan.
    const existingResult = await client.query(
      `SELECT *
       FROM products
       WHERE LOWER(sku) = LOWER($1)
       FOR UPDATE`,
      [sku]
    )

    // SKU sudah ditemukan
    if (existingResult.rowCount > 0) {
      const existingProduct = existingResult.rows[0]

      // SKU milik produk yang masih aktif
      if (existingProduct.is_active) {
        await client.query('ROLLBACK')

        return NextResponse.json(
          {
            success: false,
            message: 'SKU produk sudah digunakan oleh produk aktif',
          },
          { status: 409 }
        )
      }

      // SKU milik produk nonaktif: aktifkan kembali.
      // stock_quantity sengaja tidak dimasukkan ke dalam UPDATE.
      const reactivatedResult = await client.query(
        `UPDATE products
         SET
           sku = $1,
           name = $2,
           category_id = $3,
           purchase_price = $4,
           selling_price = $5,
           minimum_stock = $6,
           unit = $7,
           is_active = TRUE,
           updated_at = NOW()
         WHERE id = $8
         RETURNING *`,
        [
          sku,
          name,
          categoryId,
          purchasePrice,
          sellingPrice,
          minimumStock,
          unit,
          existingProduct.id,
        ]
      )

      const reactivatedProduct = reactivatedResult.rows[0]

      // Audit log reaktivasi
      await writeAuditLog(client, {
        userId: auth.session.id,
        action: 'REACTIVATE',
        tableName: 'products',
        recordId: reactivatedProduct.id,
        oldData: existingProduct,
        newData: reactivatedProduct,
        request,
      })

      await client.query('COMMIT')

      return NextResponse.json(
        {
          success: true,
          message: 'Produk berhasil diaktifkan kembali',
          data: reactivatedProduct,
          reactivated: true,
        },
        { status: 200 }
      )
    }

    // SKU belum pernah digunakan: buat produk baru dengan stok 0.
    const result = await client.query(
      `INSERT INTO products (
          sku,
          name,
          category_id,
          purchase_price,
          selling_price,
          stock_quantity,
          minimum_stock,
          unit
       )
       VALUES ($1, $2, $3, $4, $5, 0, $6, $7)
       RETURNING *`,
      [
        sku,
        name,
        categoryId,
        purchasePrice,
        sellingPrice,
        minimumStock,
        unit,
      ]
    )

    const newProduct = result.rows[0]

    // Audit log produk baru
    await writeAuditLog(client, {
      userId: auth.session.id,
      action: 'CREATE',
      tableName: 'products',
      recordId: newProduct.id,
      oldData: null,
      newData: newProduct,
      request,
    })

    await client.query('COMMIT')

    return NextResponse.json(
      {
        success: true,
        message: 'Produk berhasil ditambahkan',
        data: newProduct,
        reactivated: false,
      },
      { status: 201 }
    )
  } catch (error) {
    if (client) {
      await client.query('ROLLBACK').catch(() => {})
    }

    if (error.code === '23505') {
      return NextResponse.json(
        {
          success: false,
          message: 'SKU produk sudah digunakan',
        },
        { status: 409 }
      )
    }

    console.error('POST products:', error)

    return NextResponse.json(
      {
        success: false,
        message: 'Gagal menambahkan atau mengaktifkan produk',
      },
      { status: 500 }
    )
  } finally {
    client?.release()
  }
}

