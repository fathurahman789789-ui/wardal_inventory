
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
        gr.id,
        gr.receipt_number,
        gr.received_date,
        gr.notes,

        p.id AS purchase_id,
        p.purchase_number,

        s.name AS supplier_name,
        u.name AS received_by_name,

        COUNT(gri.id)::int AS total_items,
        COALESCE(SUM(gri.quantity_received), 0)::int
          AS total_quantity,

        COALESCE(
          SUM(gri.quantity_received * gri.unit_cost), 0
        )::numeric AS total_value,

        COUNT(*) OVER()::int AS total_count

      FROM goods_receipts gr
      JOIN purchases p ON p.id = gr.purchase_id
      JOIN suppliers s ON s.id = p.supplier_id
      LEFT JOIN users u ON u.id = gr.received_by
      LEFT JOIN goods_receipt_items gri ON gri.receipt_id = gr.id

      WHERE ($1::date IS NULL OR gr.received_date >= $1)
        AND ($2::date IS NULL OR gr.received_date <= $2)
        AND ($3::text IS NULL OR
          gr.receipt_number ILIKE '%' || $3 || '%' OR
          p.purchase_number ILIKE '%' || $3 || '%' OR
          s.name ILIKE '%' || $3 || '%')

      GROUP BY
        gr.id,
        p.id,
        p.purchase_number,
        s.name,
        u.name

      ORDER BY gr.received_date DESC, gr.created_at DESC
      LIMIT $4 OFFSET $5
      `,
      [startDate, endDate, search, limit, offset]
    );

    const total = result.rows[0]?.total_count || 0;

    return NextResponse.json({
      message: "Goods receipts report retrieved successfully",
      data: result.rows.map(({ total_count, ...item }) => item),
      pagination: {
        page,
        limit,
        total,
        total_pages: Math.ceil(total / limit),
      },
    });
  } catch (error) {
    console.error("GOODS RECEIPTS REPORT ERROR:", error);

    return NextResponse.json(
      { message: "Internal server error" },
      { status: 500 }
    );
  }
}
