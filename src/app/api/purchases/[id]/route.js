
import { NextResponse } from 'next/server'
import pool from '@/lib/db'
import { requireAuth, requireAdmin } from '@/lib/auth'
import { isValidUUID, isValidDate } from '@/lib/validation'

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

// Detail pembelian
export async function GET(request, { params }) {
  try {
    const auth = await requireAuth()
    if (auth.error) return auth.error

    const { id } = await params

    if (!UUID_REGEX.test(id)) {
      return NextResponse.json(
        { success: false, message: 'ID pembelian tidak valid' },
        { status: 400 }
      )
    }

    const purchaseResult = await pool.query(
      `SELECT
          p.*,
          s.name AS supplier_name,
          s.phone AS supplier_phone,
          s.email AS supplier_email,
          u.name AS created_by_name
       FROM purchases p
       JOIN suppliers s ON s.id = p.supplier_id
       JOIN users u ON u.id = p.created_by
       WHERE p.id = $1`,
      [id]
    )

    if (purchaseResult.rowCount === 0) {
      return NextResponse.json(
        { success: false, message: 'Pembelian tidak ditemukan' },
        { status: 404 }
      )
    }

    const itemsResult = await pool.query(
      `SELECT
          pi.id,
          pi.product_id,
          pr.sku,
          pr.name AS product_name,
          pi.quantity,
          pi.unit_cost,
          pi.subtotal
       FROM purchase_items pi
       JOIN products pr ON pr.id = pi.product_id
       WHERE pi.purchase_id = $1
       ORDER BY pi.created_at ASC`,
      [id]
    )

    return NextResponse.json({
      success: true,
      data: {
        ...purchaseResult.rows[0],
        items: itemsResult.rows
      }
    })
  } catch (error) {
    console.error('GET purchase detail error:', error)

    return NextResponse.json(
      { success: false, message: 'Gagal mengambil detail pembelian' },
      { status: 500 }
    )
  }
}

// Edit draft atau konfirmasi pembelian
export async function PATCH(request, { params }) {
  let client

  try {
    const auth = await requireAdmin()
    if (auth.error) return auth.error
    client = await pool.connect()

    const { id } = await params

    if (!UUID_REGEX.test(id)) {
      return NextResponse.json(
        { success: false, message: 'ID pembelian tidak valid' },
        { status: 400 }
      )
    }

    const body = await request.json()

    await client.query('BEGIN')

    const currentResult = await client.query(
      `SELECT *
       FROM purchases
       WHERE id = $1
       FOR UPDATE`,
      [id]
    )

    if (currentResult.rowCount === 0) {
      if (client) await client.query('ROLLBACK').catch(() => {})

      return NextResponse.json(
        { success: false, message: 'Pembelian tidak ditemukan' },
        { status: 404 }
      )
    }

    const current = currentResult.rows[0]

    if (current.status !== 'DRAFT') {
      if (client) await client.query('ROLLBACK').catch(() => {})

      return NextResponse.json(
        {
          success: false,
          message: 'Hanya pembelian berstatus DRAFT yang dapat diubah'
        },
        { status: 409 }
      )
    }

    const allowedFields = [
      'supplier_id',
      'purchase_date',
      'discount',
      'tax',
      'notes',
      'items',
      'status'
    ]

    const unknownFields = Object.keys(body).filter(
      key => !allowedFields.includes(key)
    )

    if (unknownFields.length > 0) {
      if (client) await client.query('ROLLBACK').catch(() => {})

      return NextResponse.json(
        {
          success: false,
          message: `Field tidak dikenali: ${unknownFields.join(', ')}`
        },
        { status: 400 }
      )
    }

    const supplierId = body.supplier_id ?? current.supplier_id
    if (!isValidUUID(supplierId)) { await client.query('ROLLBACK'); return NextResponse.json({ success: false, message: 'ID supplier tidak valid' }, { status: 400 }); }
    const purchaseDate = body.purchase_date ?? current.purchase_date
    const discount = Number(body.discount ?? current.discount)
    const tax = Number(body.tax ?? current.tax)
    const notes = Object.hasOwn(body, 'notes')
      ? body.notes
      : current.notes

    if (
      !Number.isFinite(discount) ||
      !Number.isFinite(tax) ||
      discount < 0 ||
      tax < 0
    ) {
      if (client) await client.query('ROLLBACK').catch(() => {})

      return NextResponse.json(
        { success: false, message: 'Diskon atau pajak tidak valid' },
        { status: 400 }
      )
    }

    if (
      body.purchase_date &&
      !isValidDate(body.purchase_date)
    ) {
      if (client) await client.query('ROLLBACK').catch(() => {})

      return NextResponse.json(
        { success: false, message: 'Format tanggal harus YYYY-MM-DD' },
        { status: 400 }
      )
    }

    const supplierResult = await client.query(
      `SELECT id
       FROM suppliers
       WHERE id = $1 AND is_active = TRUE
       FOR SHARE`,
      [supplierId]
    )

    if (supplierResult.rowCount === 0) {
      if (client) await client.query('ROLLBACK').catch(() => {})

      return NextResponse.json(
        { success: false, message: 'Supplier tidak ditemukan atau tidak aktif' },
        { status: 404 }
      )
    }

    // Jika items dikirim, ganti seluruh detail item
    if (Object.hasOwn(body, 'items')) {
      if (!Array.isArray(body.items) || body.items.length === 0) {
        if (client) await client.query('ROLLBACK').catch(() => {})

        return NextResponse.json(
          { success: false, message: 'Minimal satu produk harus diisi' },
          { status: 400 }
        )
      }

      if (body.items.length > 100) {
        if (client) await client.query('ROLLBACK').catch(() => {})

        return NextResponse.json(
          { success: false, message: 'Maksimal 100 produk per pembelian' },
          { status: 400 }
        )
      }

      const productIds = body.items.map(item => item.product_id)

      if (productIds.some(productId => !isValidUUID(productId))) {
        if (client) await client.query('ROLLBACK').catch(() => {})
        return NextResponse.json({ success: false, message: 'ID produk tidak valid' }, { status: 400 })
      }

      if (
        productIds.some(id => !id) ||
        new Set(productIds).size !== productIds.length
      ) {
        if (client) await client.query('ROLLBACK').catch(() => {})

        return NextResponse.json(
          { success: false, message: 'Produk tidak valid atau duplikat' },
          { status: 400 }
        )
      }

      for (const item of body.items) {
        const quantity = Number(item.quantity)
        const unitCost = Number(item.unit_cost)

        if (
          !Number.isInteger(quantity) ||
          quantity <= 0 ||
          !Number.isFinite(unitCost) ||
          unitCost < 0
        ) {
          if (client) await client.query('ROLLBACK').catch(() => {})

          return NextResponse.json(
            { success: false, message: 'Jumlah atau harga beli tidak valid' },
            { status: 400 }
          )
        }
      }

      const productsResult = await client.query(
        `SELECT id
         FROM products
         WHERE id = ANY($1::uuid[])
           AND is_active = TRUE
         FOR SHARE`,
        [productIds]
      )

      if (productsResult.rowCount !== productIds.length) {
        if (client) await client.query('ROLLBACK').catch(() => {})

        return NextResponse.json(
          { success: false, message: 'Ada produk yang tidak ditemukan atau tidak aktif' },
          { status: 400 }
        )
      }

      await client.query(
        'DELETE FROM purchase_items WHERE purchase_id = $1',
        [id]
      )

      for (const item of body.items) {
        await client.query(
          `INSERT INTO purchase_items (
              purchase_id,
              product_id,
              quantity,
              unit_cost,
              subtotal
           )
           VALUES ($1, $2, $3::INTEGER, $4::NUMERIC, $3::INTEGER * $4::NUMERIC)`,
          [
            id,
            item.product_id,
            Number(item.quantity),
            Number(item.unit_cost)
          ]
        )
      }
    }

    const newStatus = body.status ?? current.status

    if (!['DRAFT', 'ORDERED', 'CANCELLED'].includes(newStatus)) {
      if (client) await client.query('ROLLBACK').catch(() => {})

      return NextResponse.json(
        { success: false, message: 'Status pembelian tidak valid' },
        { status: 400 }
      )
    }

    await client.query(
      `UPDATE purchases
       SET
          supplier_id = $2,
          purchase_date = $3,
          discount = $4,
          tax = $5,
          notes = $6,
          status = $7,
          subtotal = (
            SELECT COALESCE(SUM(subtotal), 0)
            FROM purchase_items
            WHERE purchase_id = $1
          ),
          total = (
            SELECT COALESCE(SUM(subtotal), 0)
            FROM purchase_items
            WHERE purchase_id = $1
          ) - $4 + $5,
          updated_at = CURRENT_TIMESTAMP
       WHERE id = $1`,
      [id, supplierId, purchaseDate, discount, tax, notes, newStatus]
    )

    await client.query('COMMIT')

    const result = await pool.query(
      'SELECT * FROM purchases WHERE id = $1',
      [id]
    )

    return NextResponse.json({
      success: true,
      message: 'Pembelian berhasil diperbarui',
      data: result.rows[0]
    })
  } catch (error) {
    if (client) await client.query('ROLLBACK').catch(() => {})
    console.error('Error PATCH purchase:', error);

    if (error.code === '22P02') {
      return NextResponse.json(
        { success: false, message: 'Format ID tidak valid' },
        { status: 400 }
      )
    }

    return NextResponse.json(
      { success: false, message: 'Gagal memperbarui pembelian' },
      { status: 500 }
    )
  } finally {
    client?.release()
  }
}

// Membatalkan draft pembelian
export async function DELETE(request, { params }) {
  try {
    const auth = await requireAdmin()
    if (auth.error) return auth.error

    const { id } = await params

    if (!UUID_REGEX.test(id)) {
      return NextResponse.json(
        { success: false, message: 'ID pembelian tidak valid' },
        { status: 400 }
      )
    }

    const result = await pool.query(
      `UPDATE purchases
       SET
          status = 'CANCELLED',
          updated_at = CURRENT_TIMESTAMP
       WHERE id = $1
         AND status = 'DRAFT'
       RETURNING id, purchase_number, status`,
      [id]
    )

    if (result.rowCount === 0) {
      return NextResponse.json(
        {
          success: false,
          message: 'Pembelian tidak ditemukan atau bukan berstatus DRAFT'
        },
        { status: 404 }
      )
    }

    return NextResponse.json({
      success: true,
      message: 'Pembelian berhasil dibatalkan',
      data: result.rows[0]
    })
  } catch (error) {
    console.error('DELETE purchase error:', error)

    return NextResponse.json(
      { success: false, message: 'Gagal membatalkan pembelian' },
      { status: 500 }
    )
  }
}
