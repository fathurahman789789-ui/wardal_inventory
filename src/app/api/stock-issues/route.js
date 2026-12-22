import { NextResponse } from "next/server";
import { randomUUID } from "crypto";
import pool from "@/lib/db";
import { requireAuth } from "@/lib/auth";
import {
  parsePagination,
  isValidDate,
  isValidUUID,
  validateDateRange,
} from "@/lib/validation";
import { writeAuditLog } from "@/lib/audit-logs";

// Mengambil data pengeluaran beserta item untuk audit log.
async function getStockIssueSnapshot(db, issueId) {
  const issueResult = await db.query(
    `SELECT
       id, issue_number, issue_date, purpose, notes,
       issued_by, created_at
     FROM stock_issues
     WHERE id = $1`,
    [issueId]
  );

  if (issueResult.rowCount === 0) return null;

  const itemsResult = await db.query(
    `SELECT
       sii.id,
       sii.product_id,
       p.sku,
       p.name AS product_name,
       sii.quantity,
       sii.stock_before,
       sii.stock_after
     FROM stock_issue_items sii
     JOIN products p ON p.id = sii.product_id
     WHERE sii.issue_id = $1
     ORDER BY p.name ASC`,
    [issueId]
  );

  return {
    ...issueResult.rows[0],
    items: itemsResult.rows,
  };
}

// GET: Daftar pengeluaran barang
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

    const startDate = searchParams.get("start_date");
    const endDate = searchParams.get("end_date");
    const dateError = validateDateRange(startDate, endDate);

    if (dateError) {
      return NextResponse.json(
        { success: false, message: dateError },
        { status: 400 }
      );
    }

    const search = searchParams.get("search");

    if (search && search.length > 100) {
      return NextResponse.json(
        {
          success: false,
          message: "Parameter search maksimal 100 karakter.",
        },
        { status: 400 }
      );
    }

    if (
      (startDate && !isValidDate(startDate)) ||
      (endDate && !isValidDate(endDate))
    ) {
      return NextResponse.json(
        { success: false, message: "Format tanggal harus YYYY-MM-DD." },
        { status: 400 }
      );
    }

    if (startDate && endDate && startDate > endDate) {
      return NextResponse.json(
        { success: false, message: "Tanggal awal melebihi tanggal akhir." },
        { status: 400 }
      );
    }

    const conditions = [];
    const values = [];

    if (startDate) {
      values.push(startDate);
      conditions.push(`si.issue_date >= $${values.length}::date`);
    }

    if (endDate) {
      values.push(endDate);
      conditions.push(`si.issue_date <= $${values.length}::date`);
    }

    if (search) {
      values.push(`%${search}%`);
      conditions.push(`(
        si.issue_number ILIKE $${values.length}
        OR si.purpose ILIKE $${values.length}
        OR si.notes ILIKE $${values.length}
      )`);
    }

    const whereClause = conditions.length
      ? `WHERE ${conditions.join(" AND ")}`
      : "";

    const countResult = await pool.query(
      `SELECT COUNT(*)::int AS total
       FROM stock_issues si
       ${whereClause}`,
      values
    );

    const dataResult = await pool.query(
      `SELECT
        si.id,
        si.issue_number,
        si.issue_date,
        si.purpose,
        si.notes,
        u.name AS issued_by_name,
        COUNT(sii.id)::int AS total_products,
        COALESCE(SUM(sii.quantity), 0)::int AS total_quantity,
        si.created_at
       FROM stock_issues si
       JOIN users u ON u.id = si.issued_by
       LEFT JOIN stock_issue_items sii ON sii.issue_id = si.id
       ${whereClause}
       GROUP BY si.id, u.name
       ORDER BY si.created_at DESC, si.id DESC
       LIMIT $${values.length + 1}
       OFFSET $${values.length + 2}`,
      [...values, limit, offset]
    );

    return NextResponse.json({
      success: true,
      data: dataResult.rows,
      pagination: {
        page,
        limit,
        total: countResult.rows[0].total,
        totalPages: Math.ceil(countResult.rows[0].total / limit),
      },
    });
  } catch (error) {
    console.error("GET stock issues error:", error);

    return NextResponse.json(
      { success: false, message: "Gagal mengambil data pengeluaran." },
      { status: 500 }
    );
  }
}

// POST: Mencatat pengeluaran barang dan mengurangi stok.
export async function POST(request) {
  const auth = await requireAuth();
  if (auth.error) return auth.error;

  let body;

  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { success: false, message: "Format JSON tidak valid." },
      { status: 400 }
    );
  }

  const { issue_date, purpose, notes, items } = body;

  if (
    typeof purpose !== "string" ||
    !purpose.trim() ||
    purpose.trim().length > 150
  ) {
    return NextResponse.json(
      {
        success: false,
        message: "Tujuan pengeluaran wajib diisi, maksimal 150 karakter.",
      },
      { status: 400 }
    );
  }

  if (!Array.isArray(items) || items.length === 0 || items.length > 100) {
    return NextResponse.json(
      {
        success: false,
        message: "Masukkan minimal 1 dan maksimal 100 produk.",
      },
      { status: 400 }
    );
  }

  if (issue_date && !isValidDate(issue_date)) {
    return NextResponse.json(
      { success: false, message: "Format tanggal harus YYYY-MM-DD." },
      { status: 400 }
    );
  }

  if (notes !== undefined && notes !== null && typeof notes !== "string") {
    return NextResponse.json(
      { success: false, message: "Notes harus berupa teks." },
      { status: 400 }
    );
  }

  const seenProducts = new Set();

  for (const item of items) {
    if (
      !isValidUUID(item.product_id) ||
      !Number.isSafeInteger(Number(item.quantity)) ||
      Number(item.quantity) <= 0
    ) {
      return NextResponse.json(
        {
          success: false,
          message:
            "Setiap item harus memiliki product_id dan quantity berupa bilangan bulat positif.",
        },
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

  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    // Kunci produk berdasarkan urutan ID untuk mengurangi risiko deadlock.
    const sortedItems = [...items].sort((a, b) =>
      a.product_id.localeCompare(b.product_id)
    );

    const lockedProducts = new Map();

    for (const item of sortedItems) {
      const productResult = await client.query(
        `SELECT id, sku, name, stock_quantity, is_active
         FROM products
         WHERE id = $1
         FOR UPDATE`,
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
          new Error(`Produk ${product.name} sudah tidak aktif.`),
          { statusCode: 400 }
        );
      }

      lockedProducts.set(product.id, product);
    }

    // Periksa seluruh stok sebelum membuat transaksi.
    for (const item of items) {
      const product = lockedProducts.get(item.product_id);
      const quantity = Number(item.quantity);

      if (quantity > Number(product.stock_quantity)) {
        throw Object.assign(
          new Error(
            `Stok ${product.name} tidak mencukupi. Stok tersedia: ${product.stock_quantity}.`
          ),
          { statusCode: 400 }
        );
      }
    }

    const issueNumber =
      `ISS-${Date.now()}-${randomUUID().slice(0, 6).toUpperCase()}`;

    const issueResult = await client.query(
      `INSERT INTO stock_issues (
        issue_number,
        issue_date,
        purpose,
        notes,
        issued_by
      )
      VALUES ($1, COALESCE($2::date, CURRENT_DATE), $3, $4, $5)
      RETURNING *`,
      [
        issueNumber,
        issue_date || null,
        purpose.trim(),
        notes?.trim() || null,
        auth.session.id,
      ]
    );

    const issue = issueResult.rows[0];
    const createdItems = [];

    for (const item of items) {
      const product = lockedProducts.get(item.product_id);
      const quantity = Number(item.quantity);
      const stockBefore = Number(product.stock_quantity);
      const stockAfter = stockBefore - quantity;

      const itemResult = await client.query(
        `INSERT INTO stock_issue_items (
          issue_id,
          product_id,
          quantity,
          stock_before,
          stock_after
        )
        VALUES ($1, $2, $3, $4, $5)
        RETURNING *`,
        [issue.id, product.id, quantity, stockBefore, stockAfter]
      );

      await client.query(
        `UPDATE products
         SET stock_quantity = $1,
             updated_at = CURRENT_TIMESTAMP
         WHERE id = $2`,
        [stockAfter, product.id]
      );

      await client.query(
        `INSERT INTO stock_movements (
          product_id,
          movement_type,
          quantity_change,
          stock_before,
          stock_after,
          reference_type,
          reference_id,
          notes,
          created_by
        )
        VALUES (
          $1,
          'STOCK_ISSUE',
          $2,
          $3,
          $4,
          'STOCK_ISSUE',
          $5,
          $6,
          $7
        )`,
        [
          product.id,
          -quantity,
          stockBefore,
          stockAfter,
          issue.id,
          `Pengeluaran ${issueNumber}: ${purpose.trim()}`,
          auth.session.id,
        ]
      );

      createdItems.push({
        ...itemResult.rows[0],
        product_name: product.name,
        sku: product.sku,
      });
    }

    // Ambil snapshot lengkap setelah seluruh perubahan selesai.
    const newData = await getStockIssueSnapshot(client, issue.id);

    // Audit berada dalam transaksi yang sama dengan perubahan stok.
    await writeAuditLog(client, {
      userId: auth.session.id,
      action: "CREATE",
      tableName: "stock_issues",
      recordId: issue.id,
      newData,
      request,
    });

    await client.query("COMMIT");

    return NextResponse.json(
      {
        success: true,
        message: "Pengeluaran barang berhasil dicatat.",
        data: {
          ...issue,
          items: createdItems,
        },
      },
      { status: 201 }
    );
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    console.error("POST stock issue error:", error);

    return NextResponse.json(
      {
        success: false,
        message: error.statusCode
          ? error.message
          : "Gagal mencatat pengeluaran barang.",
      },
      { status: error.statusCode || 500 }
    );
  } finally {
    client.release();
  }
}
