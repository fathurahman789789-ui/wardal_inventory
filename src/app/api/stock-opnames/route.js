import { NextResponse } from "next/server";
import { randomUUID } from "crypto";
import pool from "@/lib/db";
import { requireAuth } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit-logs";
import {
  parsePagination,
  isValidDate,
  isValidUUID,
  validateDateRange,
} from "@/lib/validation";

// Mengambil daftar stock opname.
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
    const search = searchParams.get("search");

    const dateError = validateDateRange(startDate, endDate);

    if (dateError) {
      return NextResponse.json(
        { success: false, message: dateError },
        { status: 400 }
      );
    }

    if (
      (startDate && !isValidDate(startDate)) ||
      (endDate && !isValidDate(endDate))
    ) {
      return NextResponse.json(
        {
          success: false,
          message: "Format tanggal harus YYYY-MM-DD.",
        },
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

    const conditions = ["so.status = 'COMPLETED'"];
    const values = [];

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
        OR creator.name ILIKE $${values.length}
      )`);
    }

    const whereClause = `WHERE ${conditions.join(" AND ")}`;

    const countResult = await pool.query(
      `
      SELECT COUNT(*)::int AS total
      FROM stock_opnames so
      JOIN users creator ON creator.id = so.created_by
      ${whereClause}
      `,
      values
    );

    const dataResult = await pool.query(
      `
      SELECT
        so.id,
        so.opname_number,
        so.opname_date,
        so.status,
        so.notes,
        so.created_at,
        so.completed_at,
        creator.name AS created_by_name,
        completer.name AS completed_by_name,
        COUNT(soi.id)::int AS total_products,
        COALESCE(SUM(soi.difference), 0)::int AS total_difference
      FROM stock_opnames so
      JOIN users creator ON creator.id = so.created_by
      LEFT JOIN users completer ON completer.id = so.completed_by
      LEFT JOIN stock_opname_items soi ON soi.opname_id = so.id
      ${whereClause}
      GROUP BY so.id, creator.name, completer.name
      ORDER BY so.created_at DESC, so.id DESC
      LIMIT $${values.length + 1}
      OFFSET $${values.length + 2}
      `,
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

// Membuat stock opname dan langsung menyelesaikannya.
export async function POST(request) {
  const auth = await requireAuth();
  if (auth.error) return auth.error;

  let body;

  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      {
        success: false,
        message: "Format JSON tidak valid.",
      },
      { status: 400 }
    );
  }

  const { opname_date, notes, items } = body;

  // Validasi tanggal.
  if (opname_date && !isValidDate(opname_date)) {
    return NextResponse.json(
      {
        success: false,
        message: "Format tanggal harus YYYY-MM-DD.",
      },
      { status: 400 }
    );
  }

  // Validasi catatan.
  if (
    notes !== undefined &&
    notes !== null &&
    typeof notes !== "string"
  ) {
    return NextResponse.json(
      {
        success: false,
        message: "Catatan harus berupa teks.",
      },
      { status: 400 }
    );
  }

  // Validasi daftar produk.
  if (!Array.isArray(items) || items.length === 0 || items.length > 100) {
    return NextResponse.json(
      {
        success: false,
        message: "Masukkan minimal 1 dan maksimal 100 produk.",
      },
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
            "Setiap item harus memiliki product_id valid dan physical_stock berupa bilangan bulat minimal 0.",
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

  let client;

  try {
    client = await pool.connect();

    await client.query("BEGIN");

    // Kunci produk berdasarkan urutan ID untuk mengurangi risiko deadlock.
    const sortedItems = [...items].sort((a, b) =>
      a.product_id.localeCompare(b.product_id)
    );

    const lockedProducts = new Map();

    for (const item of sortedItems) {
      const productResult = await client.query(
        `
        SELECT
          id,
          sku,
          name,
          unit,
          stock_quantity,
          is_active
        FROM products
        WHERE id = $1
        FOR UPDATE
        `,
        [item.product_id]
      );

      if (productResult.rowCount === 0) {
        throw Object.assign(
          new Error("Produk tidak ditemukan."),
          { statusCode: 404 }
        );
      }

      const product = productResult.rows[0];

      if (!product.is_active) {
        throw Object.assign(
          new Error(`Produk ${product.name} sudah tidak aktif.`),
          { statusCode: 400 }
        );
      }

      lockedProducts.set(item.product_id, product);
    }

    // Nomor stock opname dibuat secara unik.
    const opnameNumber =
      `OPN-${Date.now()}-${randomUUID()
        .slice(0, 6)
        .toUpperCase()}`;

    // Backend selalu membuat status COMPLETED.
    // Status dari request tidak digunakan.
    const opnameResult = await client.query(
      `
      INSERT INTO stock_opnames (
        opname_number,
        opname_date,
        status,
        notes,
        created_by,
        completed_by,
        completed_at
      )
      VALUES (
        $1,
        COALESCE($2::date, CURRENT_DATE),
        'COMPLETED',
        $3,
        $4,
        $4,
        CURRENT_TIMESTAMP
      )
      RETURNING *
      `,
      [
        opnameNumber,
        opname_date || null,
        notes?.trim() || null,
        auth.session.id,
      ]
    );

    const opname = opnameResult.rows[0];
    const createdItems = [];

    for (const item of items) {
      const product = lockedProducts.get(item.product_id);

      const systemStock = Number(product.stock_quantity);
      const physicalStock = Number(item.physical_stock);
      const difference = physicalStock - systemStock;

      // Menyimpan rincian stok opname.
      const itemResult = await client.query(
        `
        INSERT INTO stock_opname_items (
          opname_id,
          product_id,
          system_stock,
          physical_stock
        )
        VALUES ($1, $2, $3, $4)
        RETURNING *
        `,
        [
          opname.id,
          product.id,
          systemStock,
          physicalStock,
        ]
      );

      // Menyesuaikan stok produk dengan stok fisik.
      await client.query(
        `
        UPDATE products
        SET
          stock_quantity = $1,
          updated_at = CURRENT_TIMESTAMP
        WHERE id = $2
        `,
        [physicalStock, product.id]
      );

      // Movement tidak boleh memiliki quantity_change = 0.
      // Karena itu, catat pergerakan hanya jika ada selisih.
      if (difference !== 0) {
        await client.query(
          `
          INSERT INTO stock_movements (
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
            'STOCK_ADJUSTMENT',
            $2,
            $3,
            $4,
            'STOCK_OPNAME',
            $5,
            $6,
            $7
          )
          `,
          [
            product.id,
            difference,
            systemStock,
            physicalStock,
            opname.id,
            `Penyesuaian stok melalui ${opnameNumber}`,
            auth.session.id,
          ]
        );
      }

      createdItems.push({
        ...itemResult.rows[0],
        product_name: product.name,
        sku: product.sku,
        unit: product.unit,
      });
    }

    // Audit berada dalam transaksi yang sama dengan penyesuaian stok.
    await writeAuditLog(client, {
      userId: auth.session.id,
      action: "CREATE",
      tableName: "stock_opnames",
      recordId: opname.id,
      newData: { ...opname, items: createdItems },
      request,
    });

    await client.query("COMMIT");

    return NextResponse.json(
      {
        success: true,
        message:
          "Stock opname berhasil disimpan dan stok produk telah disesuaikan.",
        data: {
          ...opname,
          items: createdItems,
        },
      },
      { status: 201 }
    );
  } catch (error) {
    if (client) {
      await client.query("ROLLBACK").catch(() => {});
    }

    console.error("POST stock opname error:", error);

    return NextResponse.json(
      {
        success: false,
        message:
          error.statusCode
            ? error.message
            : "Gagal menyimpan stock opname.",
      },
      { status: error.statusCode || 500 }
    );
  } finally {
    if (client) client.release();
  }
}
