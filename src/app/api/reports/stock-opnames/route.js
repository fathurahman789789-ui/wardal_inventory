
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
    const status = searchParams.get("status") || null;

    const pagination = parsePagination(searchParams);
    if (pagination.error) return NextResponse.json({ success: false, message: pagination.error }, { status: 400 });
    const { page, limit, offset } = pagination;

    if (status && !["DRAFT", "COMPLETED"].includes(status)) {
      return NextResponse.json(
        { message: "Invalid opname status" },
        { status: 400 }
      );
    }

    const result = await pool.query(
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

        COALESCE(SUM(soi.system_stock), 0)::int
          AS total_system_stock,

        COALESCE(SUM(soi.physical_stock), 0)::int
          AS total_physical_stock,

        COALESCE(SUM(soi.difference), 0)::int
          AS total_difference,

        COUNT(*) FILTER (
          WHERE soi.difference != 0
        )::int AS products_with_difference,

        COUNT(*) OVER()::int AS total_count

      FROM stock_opnames so
      LEFT JOIN users creator ON creator.id = so.created_by
      LEFT JOIN users completer ON completer.id = so.completed_by
      LEFT JOIN stock_opname_items soi ON soi.opname_id = so.id

      WHERE ($1::date IS NULL OR so.opname_date >= $1)
        AND ($2::date IS NULL OR so.opname_date <= $2)
        AND ($3::text IS NULL OR
          so.opname_number ILIKE '%' || $3 || '%')
        AND ($4::text IS NULL OR so.status = $4)

      GROUP BY so.id, creator.name, completer.name
      ORDER BY so.opname_date DESC, so.created_at DESC
      LIMIT $5 OFFSET $6
      `,
      [startDate, endDate, search, status, limit, offset]
    );

    const total = result.rows[0]?.total_count || 0;

    return NextResponse.json({
      message: "Stock opnames report retrieved successfully",
      data: result.rows.map(({ total_count, ...item }) => item),
      pagination: {
        page,
        limit,
        total,
        total_pages: Math.ceil(total / limit),
      },
    });
  } catch (error) {
    console.error("STOCK OPNAMES REPORT ERROR:", error);

    return NextResponse.json(
      { message: "Internal server error" },
      { status: 500 }
    );
  }
}
