import pool from '@/lib/db'

export const runtime = 'nodejs'

const isValidUUID = (id) => {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)
}

// GET: Mengambil daftar produk
export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url)

    const search = searchParams.get('search')?.trim() || ''
    const categoryId = searchParams.get('category_id')
    const page = Math.max(1, Number(searchParams.get('page')) || 1)
    const limit = Math.min(
      100,
      Math.max(1, Number(searchParams.get('limit')) || 10)
    )
    const offset = (page - 1) * limit

    if (categoryId && !isValidUUID(categoryId)) {
      return Response.json(
        { success: false, message: 'ID kategori tidak valid' },
        { status: 400 }
      )
    }

    const conditions = ['p.is_active = TRUE']
    const values = []

    if (search) {
      values.push(`%${search}%`)
      conditions.push(
        `(p.name ILIKE $${values.length} OR p.sku ILIKE $${values.length})`
      )
    }

    if (categoryId) {
      values.push(categoryId)
      conditions.push(`p.category_id = $${values.length}`)
    }

    const whereClause = conditions.join(' AND ')

    const countResult = await pool.query(
      `SELECT COUNT(*)::int AS total
       FROM products p
       WHERE ${whereClause}`,
      values
    )

    const total = countResult.rows[0].total

    const dataValues = [...values, limit, offset]

    const result = await pool.query(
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
       INNER JOIN categories c ON p.category_id = c.id
       WHERE ${whereClause}
       ORDER BY p.created_at DESC
       LIMIT $${dataValues.length - 1}
       OFFSET $${dataValues.length}`,
      dataValues
    )

    return Response.json({
      success: true,
      data: result.rows,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    })
  } catch (error) {
    console.error('GET products:', error)

    return Response.json(
      { success: false, message: 'Gagal mengambil data produk' },
      { status: 500 }
    )
  }
}

// POST: Menambahkan produk
export async function POST(request) {
  try {
    const body = await request.json()

    const sku = typeof body.sku === 'string' ? body.sku.trim() : ''
    const name = typeof body.name === 'string' ? body.name.trim() : ''
    const categoryId = body.category_id
    const unit = typeof body.unit === 'string' ? body.unit.trim() : ''

    const purchasePrice = body.purchase_price ?? 0
    const sellingPrice = body.selling_price
    const stockQuantity = body.stock_quantity ?? 0
    const minimumStock = body.minimum_stock ?? 0

    if (!sku || !name || !categoryId || !unit) {
      return Response.json(
        {
          success: false,
          message: 'SKU, nama, kategori, dan satuan wajib diisi',
        },
        { status: 400 }
      )
    }

    if (
      sku.length > 50 ||
      name.length > 150 ||
      unit.length > 30
    ) {
      return Response.json(
        { success: false, message: 'Panjang data melebihi batas kolom' },
        { status: 400 }
      )
    }

    if (!isValidUUID(categoryId)) {
      return Response.json(
        { success: false, message: 'ID kategori tidak valid' },
        { status: 400 }
      )
    }

    if (
      ![purchasePrice, sellingPrice].every(
        (value) =>
          typeof value === 'number' &&
          Number.isFinite(value) &&
          value >= 0
      ) ||
      !Number.isInteger(stockQuantity) ||
      !Number.isInteger(minimumStock) ||
      stockQuantity < 0 ||
      minimumStock < 0
    ) {
      return Response.json(
        {
          success: false,
          message: 'Harga dan stok harus berupa angka yang valid dan tidak negatif',
        },
        { status: 400 }
      )
    }

    const categoryResult = await pool.query(
      `SELECT id FROM categories
       WHERE id = $1 AND is_active = TRUE`,
      [categoryId]
    )

    if (categoryResult.rowCount === 0) {
      return Response.json(
        { success: false, message: 'Kategori tidak ditemukan atau tidak aktif' },
        { status: 400 }
      )
    }

    const result = await pool.query(
      `INSERT INTO products (
        sku, name, category_id, purchase_price,
        selling_price, stock_quantity, minimum_stock, unit
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
      RETURNING *`,
      [
        sku,
        name,
        categoryId,
        purchasePrice,
        sellingPrice,
        stockQuantity,
        minimumStock,
        unit,
      ]
    )

    return Response.json(
      {
        success: true,
        message: 'Produk berhasil ditambahkan',
        data: result.rows[0],
      },
      { status: 201 }
    )
  } catch (error) {
    if (error.code === '23505') {
      return Response.json(
        { success: false, message: 'SKU produk sudah digunakan' },
        { status: 409 }
      )
    }

    console.error('POST products:', error)

    return Response.json(
      { success: false, message: 'Gagal menambahkan produk' },
      { status: 500 }
    )
  }
}