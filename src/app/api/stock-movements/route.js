
import { NextResponse } from "next/server";
import pool from "@/lib/db";
import { requireAuth } from "@/lib/auth";
import { parsePagination, isValidDate, isValidUUID, validateDateRange } from '@/lib/validation'

const allowedTypes = [
  "PURCHASE_RECEIPT",
  "STOCK_ISSUE",
  "STOCK_ADJUSTMENT",
  "SALE"
];

export async function GET(request) {
  const auth = await requireAuth();
  if (auth.error) return auth.error;

  try {
    const { searchParams } = new URL(request.url);

    const pagination = parsePagination(searchParams);
    if (pagination.error) return NextResponse.json({ success: false, message: pagination.error }, { status: 400 });
    const { page, limit, offset } = pagination;

    const productId = searchParams.get("product_id");
    const movementType = searchParams.get("movement_type");
    const referenceType = searchParams.get("reference_type");
    const startDate = searchParams.get("start_date");
    const endDate = searchParams.get("end_date");
    const dateError = validateDateRange(startDate, endDate);
    if (dateError) return NextResponse.json({ success: false, message: dateError }, { status: 400 });
    const search = searchParams.get("search");

    if (productId && !isValidUUID(productId)) return NextResponse.json({ success: false, message: "ID produk tidak valid." }, { status: 400 });
    if (search && search.length > 100) return NextResponse.json({ success: false, message: "Parameter search maksimal 100 karakter." }, { status: 400 });

    if (movementType && !allowedTypes.includes(movementType)) {
      return NextResponse.json(
        {
          success: false,
          message: "Jenis pergerakan stok tidak valid.",
        },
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

    if (startDate && endDate && startDate > endDate) {
      return NextResponse.json(
        {
          success: false,
          message: "Tanggal awal tidak boleh melebihi tanggal akhir.",
        },
        { status: 400 }
      );
    }

    const conditions = [];
    const values = [];

    if (productId) {
      values.push(productId);
      conditions.push(`sm.product_id = $${values.length}`);
    }

    if (movementType) {
      values.push(movementType);
      conditions.push(`sm.movement_type = $${values.length}`);
    }

    if (referenceType) {
      values.push(referenceType);
      conditions.push(`sm.reference_type = $${values.length}`);
    }

    if (startDate) {
      values.push(startDate);
      conditions.push(`sm.created_at >= $${values.length}::date`);
    }

    if (endDate) {
      values.push(endDate);
      conditions.push(
        `sm.created_at < ($${values.length}::date + INTERVAL '1 day')`
      );
    }

    if (search) {
      values.push(`%${search}%`);
      conditions.push(`(
        p.name ILIKE $${values.length}
        OR p.sku ILIKE $${values.length}
        OR sm.notes ILIKE $${values.length}
      )`);
    }

    const whereClause = conditions.length
      ? `WHERE ${conditions.join(" AND ")}`
      : "";

    const countResult = await pool.query(
      `
      SELECT COUNT(*)::int AS total
      FROM stock_movements sm
      JOIN products p ON p.id = sm.product_id
      ${whereClause}
      `,
      values
    );

    const dataResult = await pool.query(
      `
      SELECT
        sm.id,
        sm.product_id,
        p.sku,
        p.name AS product_name,
        sm.movement_type,
        sm.quantity_change,
        sm.stock_before,
        sm.stock_after,
        sm.reference_type,
        sm.reference_id,
        sm.notes,
        u.name AS created_by_name,
        sm.created_at
      FROM stock_movements sm
      JOIN products p ON p.id = sm.product_id
      JOIN users u ON u.id = sm.created_by
      ${whereClause}
      ORDER BY sm.created_at DESC, sm.id DESC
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
    console.error("GET stock movements error:", error);

    return NextResponse.json(
      {
        success: false,
        message: "Gagal mengambil riwayat pergerakan stok.",
      },
      { status: 500 }
    );
  }
}
