import { NextResponse } from 'next/server'
import pool from '@/lib/db'
import { requireAdmin } from '@/lib/auth'
import { writeAuditLog } from '@/lib/audit-logs'

export const runtime = 'nodejs'

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

function parseNumber(value, defaultValue = null) {
  if (value === undefined || value === null || value === '') {
    return defaultValue
  }

  const number = Number(value)
  return Number.isFinite(number) ? number : null
}

// PATCH: Memperbarui informasi produk
export async function PATCH(request, { params }) {
  const auth = await requireAdmin()
  if (auth.error) return auth.error

  let client
  let transactionStarted = false

  try {
    const { id } = await params

    if (!UUID_REGEX.test(id)) {
      return NextResponse.json(
        { success: false, message: 'ID produk tidak valid' },
        { status: 400 }
      )
    }

    const body = await request.json()

    if (Object.hasOwn(body, 'stock_quantity')) {
      return NextResponse.json(
        {
          success: false,
          message: 'Stok tidak dapat diubah melalui produk. Gunakan modul pengelolaan stok.',
        },
        { status: 400 }
      )
    }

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

    if (Object.keys(body).length === 0) {
      return NextResponse.json(
        { success: false, message: 'Tidak ada data yang diperbarui' },
        { status: 400 }
      )
    }

    client = await pool.connect()
    await client.query('BEGIN')
    transactionStarted = true

    const oldResult = await client.query(
      `SELECT *
       FROM products
       WHERE id = $1 AND is_active = TRUE
       FOR UPDATE`,
      [id]
    )

    if (oldResult.rowCount === 0) {
      await client.query('ROLLBACK')
      transactionStarted = false

      return NextResponse.json(
        { success: false, message: 'Produk tidak ditemukan' },
        { status: 404 }
      )
    }

    const oldProduct = oldResult.rows[0]

    const sku = Object.hasOwn(body, 'sku')
      ? typeof body.sku === 'string'
        ? body.sku.trim().toUpperCase()
        : ''
      : oldProduct.sku

    const name = Object.hasOwn(body, 'name')
      ? typeof body.name === 'string'
        ? body.name.trim()
        : ''
      : oldProduct.name

    const categoryId = body.category_id ?? oldProduct.category_id

    const unit = Object.hasOwn(body, 'unit')
      ? typeof body.unit === 'string'
        ? body.unit.trim().toUpperCase()
        : ''
      : oldProduct.unit

    const purchasePrice = Object.hasOwn(body, 'purchase_price')
      ? parseNumber(body.purchase_price)
      : Number(oldProduct.purchase_price)

    const sellingPrice = Object.hasOwn(body, 'selling_price')
      ? parseNumber(body.selling_price)
      : Number(oldProduct.selling_price)

    const minimumStock = Object.hasOwn(body, 'minimum_stock')
      ? parseNumber(body.minimum_stock)
      : Number(oldProduct.minimum_stock)

    if (!sku || !name || !categoryId || !unit) {
      await client.query('ROLLBACK')
      transactionStarted = false

      return NextResponse.json(
        {
          success: false,
          message: 'SKU, nama, kategori, dan satuan wajib diisi',
        },
        { status: 400 }
      )
    }

    if (
      sku.length > 80 ||
      name.length > 180 ||
      unit.length > 30
    ) {
      await client.query('ROLLBACK')
      transactionStarted = false

      return NextResponse.json(
        { success: false, message: 'Panjang data melebihi batas kolom' },
        { status: 400 }
      )
    }

    if (!UUID_REGEX.test(categoryId)) {
      await client.query('ROLLBACK')
      transactionStarted = false

      return NextResponse.json(
        { success: false, message: 'ID kategori tidak valid' },
        { status: 400 }
      )
    }

    if (
      purchasePrice === null ||
      sellingPrice === null ||
      minimumStock === null ||
      purchasePrice < 0 ||
      sellingPrice < 0 ||
      !Number.isSafeInteger(minimumStock) ||
      minimumStock < 0
    ) {
      await client.query('ROLLBACK')
      transactionStarted = false

      return NextResponse.json(
        {
          success: false,
          message: 'Harga dan minimum stok harus berupa angka valid dan tidak negatif',
        },
        { status: 400 }
      )
    }

    const categoryResult = await client.query(
      `SELECT id
       FROM categories
       WHERE id = $1 AND is_active = TRUE
       FOR SHARE`,
      [categoryId]
    )

    if (categoryResult.rowCount === 0) {
      await client.query('ROLLBACK')
      transactionStarted = false

      return NextResponse.json(
        {
          success: false,
          message: 'Kategori tidak ditemukan atau tidak aktif',
        },
        { status: 400 }
      )
    }

    const result = await client.query(
      `UPDATE products
       SET sku = $1,
           name = $2,
           category_id = $3,
           purchase_price = $4,
           selling_price = $5,
           minimum_stock = $6,
           unit = $7,
           updated_at = CURRENT_TIMESTAMP
       WHERE id = $8 AND is_active = TRUE
       RETURNING *`,
      [
        sku,
        name,
        categoryId,
        purchasePrice,
        sellingPrice,
        minimumStock,
        unit,
        id,
      ]
    )

    const newProduct = result.rows[0]

    await writeAuditLog(client, {
      userId: auth.session.id,
      action: 'UPDATE',
      tableName: 'products',
      recordId: id,
      oldData: oldProduct,
      newData: newProduct,
      request,
    })

    await client.query('COMMIT')
    transactionStarted = false

    return NextResponse.json({
      success: true,
      message: 'Produk berhasil diperbarui',
      data: newProduct,
    })
  } catch (error) {
    if (transactionStarted) {
      await client.query('ROLLBACK').catch(() => {})
    }

    if (error.code === '23505') {
      return NextResponse.json(
        { success: false, message: 'SKU produk sudah digunakan' },
        { status: 409 }
      )
    }

    console.error('PATCH products:', error)

    return NextResponse.json(
      { success: false, message: 'Gagal memperbarui produk' },
      { status: 500 }
    )
  } finally {
    client?.release()
  }
}

// DELETE: Menonaktifkan produk (soft delete)
export async function DELETE(request, { params }) {
  const auth = await requireAdmin()
  if (auth.error) return auth.error

  let client
  let transactionStarted = false

  try {
    const { id } = await params

    if (!UUID_REGEX.test(id)) {
      return NextResponse.json(
        { success: false, message: 'ID produk tidak valid' },
        { status: 400 }
      )
    }

    client = await pool.connect()
    await client.query('BEGIN')
    transactionStarted = true

    const oldResult = await client.query(
      `SELECT *
       FROM products
       WHERE id = $1 AND is_active = TRUE
       FOR UPDATE`,
      [id]
    )

    if (oldResult.rowCount === 0) {
      await client.query('ROLLBACK')
      transactionStarted = false

      return NextResponse.json(
        { success: false, message: 'Produk tidak ditemukan' },
        { status: 404 }
      )
    }

    const oldProduct = oldResult.rows[0]

    const result = await client.query(
      `UPDATE products
       SET is_active = FALSE,
           updated_at = CURRENT_TIMESTAMP
       WHERE id = $1 AND is_active = TRUE
       RETURNING *`,
      [id]
    )

    const newProduct = result.rows[0]

    await writeAuditLog(client, {
      userId: auth.session.id,
      action: 'DEACTIVATE',
      tableName: 'products',
      recordId: id,
      oldData: oldProduct,
      newData: newProduct,
      request,
    })

    await client.query('COMMIT')
    transactionStarted = false

    return NextResponse.json({
      success: true,
      message: 'Produk berhasil dinonaktifkan',
    })
  } catch (error) {
    if (transactionStarted) {
      await client.query('ROLLBACK').catch(() => {})
    }

    console.error('DELETE products:', error)

    return NextResponse.json(
      { success: false, message: 'Gagal menonaktifkan produk' },
      { status: 500 }
    )
  } finally {
    client?.release()
  }
}
