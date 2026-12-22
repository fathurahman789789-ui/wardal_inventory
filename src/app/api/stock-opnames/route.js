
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

// Snapshot opname dan seluruh item untuk kebutuhan audit.
async function getOpnameSnapshot(db, opnameId) {
  const opnameResult = await db.query(
    `SELECT *
     FROM stock_opnames
     WHERE id = $1`,
    [opnameId]
  );

  if (opnameResult.rowCount === 0) return null;

  const itemsResult = await db.query(
    `SELECT
       soi.id,
       soi.product_id,
       p.sku,
       p.name AS product_name,
       soi.system_stock,
       soi.physical_stock,
       soi.difference
     FROM stock_opname_items soi
     JOIN products p ON p.id = soi.product_id
     WHERE soi.opname_id = $1
     ORDER BY p.name ASC`,
    [opnameId]
  );

  return {
    ...opnameResult.rows[0],
    items: itemsResult.rows,
  };
}

// GET: Daftar stock opname.
export async function GET(request) {
  const auth = await requireAuth();
  if (auth.error) return auth.error;

  try {
    const { searchParams } = new URL(request.url);

    const pagination = parsePagination(searchParams);
    if (pagination.error) {
      return NextResponse.json(
        { success: false, message: pagination.error },
        { status: 400 }
      );
    }

    const { page, limit, offset } = pagination;
    const status = searchParams.get("status");
    const startDate = searchParams.get("start_date");
    const endDate = searchParams.get("end_date");
    const search = searchParams.get("search");

    const dateError = validateDateRange(startDate, endDate);
    if (dateError) {
      return NextResponse.json(
        { success: false, message: dateError },
        { status: 400 }
      );
    }

    if (status && !["DRAFT", "COMPLETED"].includes(status)) {
      return NextResponse.json(
        { success: false, message: "Status opname tidak valid." },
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

    if (search && search.length > 100) {
      return NextResponse.json(
        {
          success: false,
          message: "Parameter search maksimal 100 karakter.",
        },
        { status: 400 }
      );
    }

    const conditions = [];
    const values = [];

    if (status) {
      values.push(status);
      conditions.push(`so.status = $${values.length}`);
    }

    if (startDate) {
      values.push(startDate);
      conditions.push(`so.opname_date >= $${values.length}::date`);
    }

    if (endDate) {
      values.push(endDate);
      conditions.push(`so.opname_date <= $${values.length}::date`);
    }

    if (search) {
      values.push(`%${search}%`);
      conditions.push(`(
        so.opname_number ILIKE $${values.length}
        OR so.notes ILIKE $${values.length}
      )`);
    }

    const whereClause = conditions.length
      ? `WHERE ${conditions.join(" AND ")}`
      : "";

    const countResult = await pool.query(
      `SELECT COUNT(*)::int AS total
       FROM stock_opnames so
       ${whereClause}`,
      values
    );

    const dataResult = await pool.query(
      `SELECT
         so.id,
         so.opname_number,
         so.opname_date,
         so.status,
         so.notes,
         creator.name AS created_by_name,
         completer.name AS completed_by_name,
         COUNT(soi.id)::int AS total_products,
         COALESCE(SUM(soi.difference), 0)::int AS total_difference,
         so.completed_at,
         so.created_at
       FROM stock_opnames so
       JOIN users creator ON creator.id = so.created_by
       LEFT JOIN users completer ON completer.id = so.completed_by
       LEFT JOIN stock_opname_items soi ON soi.opname_id = so.id
       ${whereClause}
       GROUP BY so.id, creator.name, completer.name
       ORDER BY so.created_at DESC, so.id DESC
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
    console.error("GET stock opnames error:", error);

    return NextResponse.json(
      {
        success: false,
        message: "Gagal mengambil data stock opname.",
      },
      { status: 500 }
    );
  }
}

// POST: Membuat draft stock opname.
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

  const { opname_date, notes, items } = body;

  if (!Array.isArray(items) || items.length === 0 || items.length > 500) {
    return NextResponse.json(
      {
        success: false,
        message: "Masukkan minimal 1 dan maksimal 500 produk.",
      },
      { status: 400 }
    );
  }

  if (opname_date && !isValidDate(opname_date)) {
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
      !item ||
      !isValidUUID(item.product_id) ||
      !Number.isSafeInteger(Number(item.physical_stock)) ||
      Number(item.physical_stock) < 0
    ) {
      return NextResponse.json(
        {
          success: false,
          message:
            "Setiap item harus memiliki product_id dan physical_stock berupa bilangan bulat minimal 0.",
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

    // Kunci produk berdasarkan urutan ID untuk menghindari deadlock.
    const sortedItems = [...items].sort((a, b) =>
      a.product_id.localeCompare(b.product_id)
    );

    const lockedProducts = new Map();

    for (const item of sortedItems) {
      const productResult = await client.query(
        `SELECT id, sku, name, stock_quantity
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

      lockedProducts.set(item.product_id, productResult.rows[0]);
    }

    const opnameNumber =
      `OPN-${Date.now()}-${randomUUID().slice(0, 6).toUpperCase()}`;

    const opnameResult = await client.query(
      `INSERT INTO stock_opnames (
        opname_number,
        opname_date,
        notes,
        created_by
      )
      VALUES ($1, COALESCE($2::date, CURRENT_DATE), $3, $4)
      RETURNING *`,
      [
        opnameNumber,
        opname_date || null,
        notes?.trim() || null,
        auth.session.id,
      ]
    );

    const opname = opnameResult.rows[0];

    for (const item of items) {
      const product = lockedProducts.get(item.product_id);

      await client.query(
        `INSERT INTO stock_opname_items (
          opname_id,
          product_id,
          system_stock,
          physical_stock
        )
        VALUES ($1, $2, $3, $4)`,
        [
          opname.id,
          product.id,
          Number(product.stock_quantity),
          Number(item.physical_stock),
        ]
      );
    }

    const newData = await getOpnameSnapshot(client, opname.id);

    await writeAuditLog(client, {
      userId: auth.session.id,
      action: "CREATE",
      tableName: "stock_opnames",
      recordId: opname.id,
      newData,
      request,
    });

    await client.query("COMMIT");

    return NextResponse.json(
      {
        success: true,
        message: "Draft stock opname berhasil dibuat.",
        data: newData,
      },
      { status: 201 }
    );
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    console.error("POST stock opname error:", error);

    return NextResponse.json(
      {
        success: false,
        message: error.statusCode
          ? error.message
          : "Gagal membuat stock opname.",
      },
      { status: error.statusCode || 500 }
    );
  } finally {
    client.release();
  }
}
