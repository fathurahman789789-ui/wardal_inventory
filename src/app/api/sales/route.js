import { NextResponse } from "next/server";
import { randomUUID } from "crypto";
import pool from "@/lib/db";
import { requireAuth } from "@/lib/auth";
import {
  parsePagination,
  isValidDate,
  validateDateRange,
} from "@/lib/validation";
import { writeAuditLog } from "@/lib/audit-logs";

// Mengambil snapshot penjualan beserta itemnya untuk audit log.
async function getSaleSnapshot(db, saleId) {
  const saleResult = await db.query(
    `SELECT
       id, sale_number, sale_date, customer_name, customer_phone,
       subtotal, discount, tax, total, status, notes,
       created_by, completed_by, completed_at, created_at, updated_at
     FROM sales
     WHERE id = $1`,
    [saleId]
  );

  if (saleResult.rowCount === 0) return null;

  const itemsResult = await db.query(
    `SELECT
       si.id, si.product_id, p.sku, p.name AS product_name,
       si.quantity, si.unit_price, si.unit_cost, si.subtotal
     FROM sale_items si
     JOIN products p ON p.id = si.product_id
     WHERE si.sale_id = $1
     ORDER BY si.created_at ASC`,
    [saleId]
  );

  return {
    ...saleResult.rows[0],
    items: itemsResult.rows,
  };
}

// GET: Daftar penjualan
export async function GET(request) {
  try {
    const auth = await requireAuth();
    if (auth.error) return auth.error;

    const { searchParams } = new URL(request.url);
    const pagination = parsePagination(searchParams);

    if (pagination.error) {
      return NextResponse.json(
        { success: false, message: pagination.error },
        { status: 400 }
      );
    }

    const { page, limit, offset } = pagination;
    const search = searchParams.get("search")?.trim() || "";
    const status = searchParams.get("status");
    const startDate = searchParams.get("start_date");
    const endDate = searchParams.get("end_date");

    const dateError = validateDateRange(startDate, endDate);
    if (dateError) {
      return NextResponse.json(
        { success: false, message: dateError },
        { status: 400 }
      );
    }

    const allowedStatuses = ["DRAFT", "COMPLETED", "CANCELLED"];
    if (status && !allowedStatuses.includes(status)) {
      return NextResponse.json(
        { success: false, message: "Status penjualan tidak valid." },
        { status: 400 }
      );
    }

    const conditions = [];
    const values = [];

    if (search) {
      values.push(`%${search}%`);
      conditions.push(`(
        s.sale_number ILIKE $${values.length}
        OR s.customer_name ILIKE $${values.length}
        OR s.customer_phone ILIKE $${values.length}
      )`);
    }

    if (status) {
      values.push(status);
      conditions.push(`s.status = $${values.length}`);
    }

    if (startDate) {
      values.push(startDate);
      conditions.push(`s.sale_date >= $${values.length}::date`);
    }

    if (endDate) {
      values.push(endDate);
      conditions.push(`s.sale_date <= $${values.length}::date`);
    }

    const whereClause = conditions.length
      ? `WHERE ${conditions.join(" AND ")}`
      : "";

    const countResult = await pool.query(
      `SELECT COUNT(*)::int AS total
       FROM sales s
       ${whereClause}`,
      values
    );

    const result = await pool.query(
      `SELECT
          s.id,
          s.sale_number,
          s.sale_date,
          s.customer_name,
          s.customer_phone,
          s.subtotal,
          s.discount,
          s.tax,
          s.total,
          s.status,
          s.notes,
          s.created_at,
          s.completed_at,
          u.name AS created_by_name,
          COUNT(si.id)::int AS total_items,
          COALESCE(SUM(si.quantity), 0)::int AS total_quantity
       FROM sales s
       LEFT JOIN sale_items si ON si.sale_id = s.id
       LEFT JOIN users u ON u.id = s.created_by
       ${whereClause}
       GROUP BY s.id, u.name
       ORDER BY s.sale_date DESC, s.created_at DESC
       LIMIT $${values.length + 1}
       OFFSET $${values.length + 2}`,
      [...values, limit, offset]
    );

    return NextResponse.json({
      success: true,
      data: result.rows,
      pagination: {
        page,
        limit,
        total: countResult.rows[0].total,
        totalPages: Math.ceil(countResult.rows[0].total / limit),
      },
    });
  } catch (error) {
    console.error("GET sales error:", error);
    return NextResponse.json(
      { success: false, message: "Gagal mengambil data penjualan." },
      { status: 500 }
    );
  }
}

// POST: Membuat draft penjualan
export async function POST(request) {
  const auth = await requireAuth();
  if (auth.error) return auth.error;

  let client;

  try {
    const body = await request.json();
    const {
      sale_date,
      customer_name = null,
      customer_phone = null,
      discount = 0,
      tax = 0,
      notes = null,
      items,
    } = body;

    if (sale_date && !isValidDate(sale_date)) {
      return NextResponse.json(
        { success: false, message: "Tanggal penjualan tidak valid." },
        { status: 400 }
      );
    }

    if (
      customer_name !== null &&
      (typeof customer_name !== "string" || customer_name.length > 150)
    ) {
      return NextResponse.json(
        { success: false, message: "Nama pelanggan maksimal 150 karakter." },
        { status: 400 }
      );
    }

    if (
      customer_phone !== null &&
      (typeof customer_phone !== "string" || customer_phone.length > 30)
    ) {
      return NextResponse.json(
        { success: false, message: "Nomor telepon maksimal 30 karakter." },
        { status: 400 }
      );
    }

    if (
      !Number.isFinite(discount) ||
      !Number.isFinite(tax) ||
      discount < 0 ||
      tax < 0
    ) {
      return NextResponse.json(
        {
          success: false,
          message: "Diskon dan pajak harus berupa angka tidak negatif.",
        },
        { status: 400 }
      );
    }

    if (notes !== null && (typeof notes !== "string" || notes.length > 1000)) {
      return NextResponse.json(
        { success: false, message: "Catatan maksimal 1000 karakter." },
        { status: 400 }
      );
    }

    if (!Array.isArray(items) || items.length < 1 || items.length > 100) {
      return NextResponse.json(
        { success: false, message: "Masukkan 1 sampai 100 produk." },
        { status: 400 }
      );
    }

    const seenProducts = new Set();

    for (const item of items) {
      if (
        !item ||
        typeof item.product_id !== "string" ||
        !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(item.product_id) ||
        !Number.isSafeInteger(item.quantity) ||
        item.quantity <= 0
      ) {
        return NextResponse.json(
          { success: false, message: "Produk dan quantity harus valid." },
          { status: 400 }
        );
      }

      if (seenProducts.has(item.product_id)) {
        return NextResponse.json(
          {
            success: false,
            message: "Produk yang sama tidak boleh dimasukkan dua kali.",
          },
          { status: 400 }
        );
      }

      seenProducts.add(item.product_id);
    }

    client = await pool.connect();
    await client.query("BEGIN");

    const saleNumber =
      `SAL-${Date.now()}-${randomUUID().slice(0, 6).toUpperCase()}`;

    const products = [];

    for (const item of items) {
      const productResult = await client.query(
        `SELECT id, sku, name, purchase_price, selling_price, is_active
         FROM products
         WHERE id = $1
         FOR SHARE`,
        [item.product_id]
      );

      if (productResult.rowCount === 0) {
        throw Object.assign(new Error("Produk tidak ditemukan."), {
          statusCode: 404,
        });
      }

      const product = productResult.rows[0];

      if (!product.is_active) {
        throw Object.assign(
          new Error(`Produk ${product.name} tidak aktif.`),
          { statusCode: 400 }
        );
      }

      products.push({ ...product, quantity: item.quantity });
    }

    let subtotal = 0;
    for (const product of products) {
      subtotal += Number(product.selling_price) * product.quantity;
    }

    if (discount > subtotal) {
      throw Object.assign(
        new Error("Diskon tidak boleh melebihi subtotal."),
        { statusCode: 400 }
      );
    }

    const total = subtotal - discount + tax;

    const saleResult = await client.query(
      `INSERT INTO sales (
        sale_number, sale_date, customer_name, customer_phone,
        subtotal, discount, tax, total, status, notes, created_by
      )
      VALUES (
        $1, COALESCE($2::date, CURRENT_DATE), $3, $4,
        $5, $6, $7, $8, 'DRAFT', $9, $10
      )
      RETURNING *`,
      [
        saleNumber,
        sale_date || null,
        customer_name?.trim() || null,
        customer_phone?.trim() || null,
        subtotal,
        discount,
        tax,
        total,
        notes?.trim() || null,
        auth.session.id,
      ]
    );

    const sale = saleResult.rows[0];
    const createdItems = [];

    for (const product of products) {
      const itemSubtotal =
        Number(product.selling_price) * product.quantity;

      const itemResult = await client.query(
        `INSERT INTO sale_items (
          sale_id, product_id, quantity, unit_price, unit_cost, subtotal
        )
        VALUES ($1, $2, $3, $4, $5, $6)
        RETURNING *`,
        [
          sale.id,
          product.id,
          product.quantity,
          product.selling_price,
          product.purchase_price,
          itemSubtotal,
        ]
      );

      createdItems.push({
        ...itemResult.rows[0],
        product_name: product.name,
        sku: product.sku,
      });
    }

    await writeAuditLog(client, {
      userId: auth.session.id,
      action: "CREATE",
      tableName: "sales",
      recordId: sale.id,
      newData: {
        ...sale,
        items: createdItems,
      },
      request,
    });

    await client.query("COMMIT");

    return NextResponse.json(
      {
        success: true,
        message: "Draft penjualan berhasil dibuat.",
        data: { ...sale, items: createdItems },
      },
      { status: 201 }
    );
  } catch (error) {
    if (client) await client.query("ROLLBACK").catch(() => {});
    console.error("POST sales error:", error);

    return NextResponse.json(
      {
        success: false,
        message: error.statusCode
          ? error.message
          : "Gagal membuat penjualan.",
      },
      { status: error.statusCode || 500 }
    );
  } finally {
    client?.release();
  }
}
