
import { NextResponse } from 'next/server'
import { randomUUID } from 'crypto'
import pool from '@/lib/db'
import { requireAuth, requireAdmin } from '@/lib/auth'
import { parsePagination, validateDateRange, isValidUUID } from '@/lib/validation'

// Menampilkan daftar pembelian
export async function GET(request) {
  try {
    const auth = await requireAuth()
    if (auth.error) return auth.error

    const { searchParams } = new URL(request.url)

    const search = searchParams.get('search') || ''
    const status = searchParams.get('status')
    const supplierId = searchParams.get('supplier_id')
    if (supplierId && !isValidUUID(supplierId)) return NextResponse.json({ success: false, message: 'ID supplier tidak valid' }, { status: 400 })

    const pagination = parsePagination(searchParams);
    if (pagination.error) return NextResponse.json({ success: false, message: pagination.error }, { status: 400 });
    const { page, limit, offset } = pagination;

    const conditions = []
    const values = []

    if (search) {
      values.push(`%${search}%`)
      conditions.push(
        `(p.purchase_number ILIKE $${values.length}
          OR s.name ILIKE $${values.length})`
      )
    }

    if (status) {
      values.push(status)
      conditions.push(`p.status = $${values.length}`)
    }

    if (supplierId) {
      values.push(supplierId)
      conditions.push(`p.supplier_id = $${values.length}`)
    }

    const whereClause = conditions.length
      ? `WHERE ${conditions.join(' AND ')}`
      : ''

    const countResult = await pool.query(
      `SELECT COUNT(*) AS total
       FROM purchases p
       JOIN suppliers s ON s.id = p.supplier_id
       ${whereClause}`,
      values
    )

    const dataResult = await pool.query(
      `SELECT
          p.id,
          p.purchase_number,
          p.purchase_date,
          p.status,
          p.subtotal,
          p.discount,
          p.tax,
          p.total,
          p.notes,
          p.created_at,
          s.id AS supplier_id,
          s.name AS supplier_name,
          u.id AS created_by,
          u.name AS created_by_name
       FROM purchases p
       JOIN suppliers s ON s.id = p.supplier_id
       JOIN users u ON u.id = p.created_by
       ${whereClause}
       ORDER BY p.created_at DESC
       LIMIT $${values.length + 1}
       OFFSET $${values.length + 2}`,
      [...values, limit, offset]
    )

    return NextResponse.json({
      success: true,
      data: dataResult.rows,
      pagination: {
        page,
        limit,
        total: Number(countResult.rows[0].total),
        totalPages: Math.ceil(
          Number(countResult.rows[0].total) / limit
        )
      }
    })
  } catch (error) {
    console.error('GET purchases error:', error)

    return NextResponse.json(
      { success: false, message: 'Gagal mengambil data pembelian' },
      { status: 500 }
    )
  }
}

// Membuat transaksi pembelian
export async function POST(request) {
  let client

  try {
    const auth = await requireAdmin()
    if (auth.error) return auth.error
    client = await pool.connect()

    const body = await request.json()

    const {
      supplier_id,
      purchase_date,
      discount = 0,
      tax = 0,
      notes = null,
      items
    } = body

    if (!isValidUUID(supplier_id) || !Array.isArray(items) || items.length === 0) {
      return NextResponse.json(
        {
          success: false,
          message: 'Supplier dan minimal satu produk wajib diisi'
        },
        { status: 400 }
      )
    }

    if (items.length > 100) {
      return NextResponse.json(
        { success: false, message: 'Maksimal 100 produk per pembelian' },
        { status: 400 }
      )
    }

    const discountValue = Number(discount)
    const taxValue = Number(tax)

    if (
      !Number.isFinite(discountValue) ||
      !Number.isFinite(taxValue) ||
      discountValue < 0 ||
      taxValue < 0
    ) {
      return NextResponse.json(
        { success: false, message: 'Diskon atau pajak tidak valid' },
        { status: 400 }
      )
    }

    const productIds = items.map(item => item.product_id)

    if (productIds.some(id => !isValidUUID(id))) {
      return NextResponse.json({ success: false, message: 'ID produk tidak valid' }, { status: 400 })
    }

    if (
      productIds.some(id => !id) ||
      new Set(productIds).size !== productIds.length
    ) {
      return NextResponse.json(
        {
          success: false,
          message: 'Produk tidak valid atau terdapat produk duplikat'
        },
        { status: 400 }
      )
    }

    for (const item of items) {
      const quantity = Number(item.quantity)
      const unitCost = Number(item.unit_cost)

      if (
        !Number.isInteger(quantity) ||
        quantity <= 0 ||
        !Number.isFinite(unitCost) ||
        unitCost < 0
      ) {
        return NextResponse.json(
          {
            success: false,
            message: 'Jumlah dan harga beli produk tidak valid'
          },
          { status: 400 }
        )
      }
    }

    if (
      purchase_date &&
      !isValidDate(purchase_date)
    ) {
      return NextResponse.json(
        { success: false, message: 'Format tanggal harus YYYY-MM-DD' },
        { status: 400 }
      )
    }

    await client.query('BEGIN')

    // Periksa supplier
    const supplierResult = await client.query(
      `SELECT id
       FROM suppliers
       WHERE id = $1 AND is_active = TRUE
       FOR SHARE`,
      [supplier_id]
    )

    if (supplierResult.rowCount === 0) {
      if (client) await client.query('ROLLBACK').catch(() => {})

      return NextResponse.json(
        { success: false, message: 'Supplier tidak ditemukan atau tidak aktif' },
        { status: 404 }
      )
    }

    const productResult = await client.query(
      `SELECT id
       FROM products
       WHERE id = ANY($1::uuid[])
         AND is_active = TRUE
       FOR SHARE`,
      [productIds]
    )

    if (productResult.rowCount !== productIds.length) {
      if (client) await client.query('ROLLBACK').catch(() => {})

      return NextResponse.json(
        { success: false, message: 'Ada produk yang tidak ditemukan atau tidak aktif' },
        { status: 400 }
      )
    }

    const purchaseNumber =
      `PUR-${Date.now()}-${randomUUID().slice(0, 6).toUpperCase()}`

    const purchaseResult = await client.query(
      `INSERT INTO purchases (
          purchase_number,
          supplier_id,
          purchase_date,
          status,
          discount,
          tax,
          notes,
          created_by
       )
       VALUES (
          $1, $2, COALESCE($3::date, CURRENT_DATE),
          'DRAFT', $4, $5, $6, $7
       )
       RETURNING id, purchase_number`,
      [
        purchaseNumber,
        supplier_id,
        purchase_date || null,
        discountValue,
        taxValue,
        notes,
        auth.session.id
      ]
    )

    const purchase = purchaseResult.rows[0]

    for (const item of items) {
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
          purchase.id,
          item.product_id,
          Number(item.quantity),
          Number(item.unit_cost)
        ]
      )
    }

    const totalResult = await client.query(
      `UPDATE purchases
       SET
          subtotal = (
            SELECT COALESCE(SUM(subtotal), 0)
            FROM purchase_items
            WHERE purchase_id = $1
          ),
          total = (
            SELECT COALESCE(SUM(subtotal), 0)
            FROM purchase_items
            WHERE purchase_id = $1
          ) - discount + tax,
          updated_at = CURRENT_TIMESTAMP
       WHERE id = $1
       RETURNING *`,
      [purchase.id]
    )

    await client.query('COMMIT')

    return NextResponse.json(
      {
        success: true,
        message: 'Pembelian berhasil dibuat',
        data: totalResult.rows[0]
      },
      { status: 201 }
    )
  } catch (error) {
    if (client) await client.query('ROLLBACK').catch(() => {})
    console.error('POST purchases error:', error)

    if (error.code === '23505') {
      return NextResponse.json(
        { success: false, message: 'Nomor pembelian sudah digunakan' },
        { status: 409 }
      )
    }

    if (error.code === '22P02') {
      return NextResponse.json(
        { success: false, message: 'Format ID tidak valid' },
        { status: 400 }
      )
    }

      console.error("Gagal membuat pembelian:", {
      message: error.message,
      code: error.code,
      detail: error.detail,
      constraint: error.constraint,
      table: error.table,
      column: error.column,
    });

    return NextResponse.json(
      { success: false, message: 'Gagal membuat pembelian' },
      { status: 500 }
    )
  } finally {
    client?.release()
  }
}

