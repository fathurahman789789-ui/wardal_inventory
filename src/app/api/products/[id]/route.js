import pool from '@/lib/db'
import { requireAuth, requireAdmin } from '@/lib/auth'

export const runtime = 'nodejs'

const isValidUUID = (id) => {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)
}

export async function PATCH(request, { params }) {
  try {
    const auth = await requireAdmin();
    if (auth.error) return auth.error;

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
      return Response.json({ success: false, message: 'Stok tidak dapat diubah melalui produk. Gunakan penerimaan, pengeluaran, atau stock opname.' }, { status: 400 })
    }
    const minimumStock = body.minimum_stock

    if (!sku || !name || !categoryId || !unit) {
      return Response.json(
        { success: false, message: 'SKU, nama, kategori, dan satuan wajib diisi' },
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
        { success: false, message: 'Harga dan stok harus berupa angka yang valid dan tidak negatif' },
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

    if (result.rowCount === 0) {
      return Response.json(
        { success: false, message: 'Produk tidak ditemukan' },
        { status: 404 }
      )
    }

    return Response.json({
      success: true,
      message: 'Produk berhasil diperbarui',
      data: result.rows[0],
    })
  } catch (error) {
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
  }
}

export async function DELETE(request, { params }) {
  try {
    const auth = await requireAdmin();
    if (auth.error) return auth.error;

    const { id } = await params

    if (!isValidUUID(id)) {
      return Response.json(
        { success: false, message: 'ID produk tidak valid' },
        { status: 400 }
      )
    }

    const result = await pool.query(
      `UPDATE products
       SET is_active = FALSE,
           updated_at = CURRENT_TIMESTAMP
       WHERE id = $1 AND is_active = TRUE
       RETURNING id`,
      [id]
    )

    if (result.rowCount === 0) {
      return Response.json(
        { success: false, message: 'Produk tidak ditemukan' },
        { status: 404 }
      )
    }

    return Response.json({
      success: true,
      message: 'Produk berhasil dinonaktifkan',
    })
  } catch (error) {
    console.error('DELETE products:', error)

    return Response.json(
      { success: false, message: 'Gagal menonaktifkan produk' },
      { status: 500 }
    )
  }
}
