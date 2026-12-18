
import { NextResponse } from "next/server";
import pool from "@/lib/db";
import { requireAdmin } from "@/lib/auth";
import { parsePagination, validateDateRange } from '@/lib/validation'

export async function GET(request) {
  try {
    const auth = await requireAdmin();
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

    const validStatuses = [
      "DRAFT",
      "ORDERED",
      "PARTIALLY_RECEIVED",
      "RECEIVED",
      "CANCELLED",
    ];

    if (status && !validStatuses.includes(status)) {
      return NextResponse.json(
        { message: "Invalid purchase status" },
        { status: 400 }
      );
    }

    const result = await pool.query(
      `
      SELECT
        p.id,
        p.purchase_number,
        p.purchase_date,
        p.status,
        p.subtotal,
        p.discount,
        p.tax,
        p.total,
        p.notes,

        s.id AS supplier_id,
        s.name AS supplier_name,

        u.name AS created_by_name,

        COUNT(pi.id)::int AS total_items,
        COALESCE(SUM(pi.quantity), 0)::int AS total_quantity,

        COUNT(*) OVER()::int AS total_count

      FROM purchases p
      JOIN suppliers s ON s.id = p.supplier_id
      LEFT JOIN users u ON u.id = p.created_by
      LEFT JOIN purchase_items pi ON pi.purchase_id = p.id

      WHERE ($1::date IS NULL OR p.purchase_date >= $1)
        AND ($2::date IS NULL OR p.purchase_date <= $2)
        AND ($3::text IS NULL OR
          p.purchase_number ILIKE '%' || $3 || '%' OR
          s.name ILIKE '%' || $3 || '%')
        AND ($4::text IS NULL OR p.status = $4)

      GROUP BY p.id, s.id, s.name, u.name
      ORDER BY p.purchase_date DESC, p.created_at DESC
      LIMIT $5 OFFSET $6
      `,
      [startDate, endDate, search, status, limit, offset]
    );

    const total = result.rows[0]?.total_count || 0;

    return NextResponse.json({
      message: "Purchase report retrieved successfully",
      data: result.rows.map(({ total_count, ...item }) => item),
      pagination: {
        page,
        limit,
        total,
        total_pages: Math.ceil(total / limit),
      },
    });
  } catch (error) {
    console.error("PURCHASE REPORT ERROR:", error);

    return NextResponse.json(
      { message: "Internal server error" },
      { status: 500 }
    );
  }
}
