import pool from '@/lib/db'
import { requireAdmin } from '@/lib/auth'
import { writeAuditLog } from '@/lib/audit-logs'

export const runtime = 'nodejs'

const isValidUUID = (id) => {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)
}

// PATCH: Memperbarui produk
export async function PATCH(request, { params }) {
  const auth = await requireAdmin()
  if (auth.error) return auth.error

  const client = await pool.connect()
  let transactionStarted = false

  try {
    const { id } = await params

    if (!isValidUUID(id)) {
      return Response.json(
        { success: false, message: 'ID produk tidak valid' },
        { status: 400 }
      )
    }

    const body = await request.json()

    const sku = typeof body.sku === 'string' ? body.sku.trim() : ''
    const name = typeof body.name === 'string' ? body.name.trim() : ''
    const categoryId = body.category_id
    const unit = typeof body.unit === 'string' ? body.unit.trim() : ''

    const purchasePrice = body.purchase_price
    const sellingPrice = body.selling_price

    if (Object.hasOwn(body, 'stock_quantity')) {
      return Response.json(
        {
          success: false,
          message: 'Stok tidak dapat diubah melalui produk. Gunakan penerimaan, pengeluaran, atau stock opname.',
        },
        { status: 400 }
      )
    }

    const minimumStock = body.minimum_stock

    if (!sku || !name || !categoryId || !unit) {
      return Response.json(
        {
          success: false,
          message: 'SKU, nama, kategori, dan satuan wajib diisi',
        },
        { status: 400 }
      )
    }

    if (sku.length > 50 || name.length > 150 || unit.length > 30) {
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
      !Number.isInteger(minimumStock) ||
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

    await client.query('BEGIN')
    transactionStarted = true

    // Ambil data lama dan kunci baris produk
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

      return Response.json(
        { success: false, message: 'Produk tidak ditemukan' },
        { status: 404 }
      )
    }

    const oldProduct = oldResult.rows[0]

    // Pastikan kategori tujuan masih aktif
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

      return Response.json(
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

    return Response.json({
      success: true,
      message: 'Produk berhasil diperbarui',
      data: newProduct,
    })
  } catch (error) {
    if (transactionStarted) {
      try {
        await client.query('ROLLBACK')
      } catch (rollbackError) {
        console.error('PATCH products rollback:', rollbackError)
      }
    }

    if (error.code === '23505') {
      return Response.json(
        { success: false, message: 'SKU produk sudah digunakan' },
        { status: 409 }
      )
    }

    console.error('PATCH products:', error)

    return Response.json(
      { success: false, message: 'Gagal memperbarui produk' },
      { status: 500 }
    )
  } finally {
    client.release()
  }
}

// DELETE: Menonaktifkan produk (soft delete)
export async function DELETE(request, { params }) {
  const auth = await requireAdmin()
  if (auth.error) return auth.error

  const client = await pool.connect()
  let transactionStarted = false

  try {
    const { id } = await params

    if (!isValidUUID(id)) {
      return Response.json(
        { success: false, message: 'ID produk tidak valid' },
        { status: 400 }
      )
    }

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

      return Response.json(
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

    return Response.json({
      success: true,
      message: 'Produk berhasil dinonaktifkan',
    })
  } catch (error) {
    if (transactionStarted) {
      try {
        await client.query('ROLLBACK')
      } catch (rollbackError) {
        console.error('DELETE products rollback:', rollbackError)
      }
    }

    console.error('DELETE products:', error)

    return Response.json(
      { success: false, message: 'Gagal menonaktifkan produk' },
      { status: 500 }
    )
  } finally {
    client.release()
  }
}
