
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

    const pagination = parsePagination(searchParams);
    if (pagination.error) return NextResponse.json({ success: false, message: pagination.error }, { status: 400 });
    const { page, limit, offset } = pagination;

    const result = await pool.query(
      `
      SELECT
        si.id,
        si.issue_number,
        si.issue_date,
        si.purpose,
        si.notes,

        u.name AS issued_by_name,

        COUNT(sii.id)::int AS total_items,
        COALESCE(SUM(sii.quantity), 0)::int AS total_quantity,

        COUNT(*) OVER()::int AS total_count

      FROM stock_issues si
      LEFT JOIN users u ON u.id = si.issued_by
      LEFT JOIN stock_issue_items sii ON sii.issue_id = si.id

      WHERE ($1::date IS NULL OR si.issue_date >= $1)
        AND ($2::date IS NULL OR si.issue_date <= $2)
        AND ($3::text IS NULL OR
          si.issue_number ILIKE '%' || $3 || '%' OR
          si.purpose ILIKE '%' || $3 || '%')

      GROUP BY si.id, u.name
      ORDER BY si.issue_date DESC, si.created_at DESC
      LIMIT $4 OFFSET $5
      `,
      [startDate, endDate, search, limit, offset]
    );

    const total = result.rows[0]?.total_count || 0;

    return NextResponse.json({
      message: "Stock issues report retrieved successfully",
      data: result.rows.map(({ total_count, ...item }) => item),
      pagination: {
        page,
        limit,
        total,
        total_pages: Math.ceil(total / limit),
      },
    });
  } catch (error) {
    console.error("STOCK ISSUES REPORT ERROR:", error);

    return NextResponse.json(
      { message: "Internal server error" },
      { status: 500 }
    );
  }
}
