
import { NextResponse } from "next/server";
import pool from "@/lib/db";
import { requireAuth } from "@/lib/auth";
import { parsePagination, validateDateRange } from '@/lib/validation'

export async function GET(request) {
  try {
    const auth = await requireAuth();
    if (auth.error) return auth.error;

    const { searchParams } = new URL(request.url);

    const startDate = searchParams.get("start_date") || null;
    const endDate = searchParams.get("end_date") || null;
    const dateError = validateDateRange(startDate, endDate);
    if (dateError) return NextResponse.json({ success: false, message: dateError }, { status: 400 });
    const search = searchParams.get("search") || null;
    const movementType = searchParams.get("movement_type") || null;

    const pagination = parsePagination(searchParams);
    if (pagination.error) return NextResponse.json({ success: false, message: pagination.error }, { status: 400 });
    const { page, limit, offset } = pagination;

    const validTypes = [
      "PURCHASE_RECEIPT",
      "STOCK_ISSUE",
      "STOCK_ADJUSTMENT",
    ];

    if (movementType && !validTypes.includes(movementType)) {
      return NextResponse.json(
        { message: "Invalid movement_type" },
        { status: 400 }
      );
    }

    const result = await pool.query(
      `
      SELECT
        sm.id,
        sm.movement_type,
        sm.quantity_change,
        sm.stock_before,
        sm.stock_after,
        sm.reference_type,
        sm.reference_id,
        sm.notes,
        sm.created_at,

        p.id AS product_id,
        p.sku,
        p.name AS product_name,
        p.unit,

        u.name AS created_by_name,

        COUNT(*) OVER()::int AS total_count

      FROM stock_movements sm
      JOIN products p ON p.id = sm.product_id
      LEFT JOIN users u ON u.id = sm.created_by

      WHERE ($1::date IS NULL OR sm.created_at::date >= $1)
        AND ($2::date IS NULL OR sm.created_at::date <= $2)
        AND ($3::text IS NULL OR
          p.name ILIKE '%' || $3 || '%' OR
          p.sku ILIKE '%' || $3 || '%' OR
          sm.reference_type ILIKE '%' || $3 || '%')
        AND ($4::text IS NULL OR sm.movement_type = $4)

      ORDER BY sm.created_at DESC
      LIMIT $5 OFFSET $6
      `,
      [startDate, endDate, search, movementType, limit, offset]
    );

    const total = result.rows[0]?.total_count || 0;

    return NextResponse.json({
      message: "Stock movements report retrieved successfully",
      data: result.rows.map(({ total_count, ...item }) => item),
      pagination: {
        page,
        limit,
        total,
        total_pages: Math.ceil(total / limit),
      },
    });
  } catch (error) {
    console.error("STOCK MOVEMENTS REPORT ERROR:", error);

    return NextResponse.json(
      { message: "Internal server error" },
      { status: 500 }
    );
  }
}
