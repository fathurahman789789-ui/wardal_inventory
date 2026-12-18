
import { NextResponse } from "next/server";
import pool from "@/lib/db";
import { requireAuth } from "@/lib/auth";
import { parsePagination, validateDateRange, isValidUUID } from '@/lib/validation'

export async function GET(request) {
  try {
    const auth = await requireAuth();
    if (auth.error) return auth.error;

    const { searchParams } = new URL(request.url);

    const search = searchParams.get("search") || null;
    const categoryId = searchParams.get("category_id") || null;
    const stockStatus = searchParams.get("stock_status") || null;

    const pagination = parsePagination(searchParams);
    if (pagination.error) return NextResponse.json({ success: false, message: pagination.error }, { status: 400 });
    const { page, limit, offset } = pagination;

    if (categoryId && !isValidUUID(categoryId)) return NextResponse.json({ success: false, message: "ID kategori tidak valid" }, { status: 400 });

    if (stockStatus && !["LOW", "OUT", "NORMAL"].includes(stockStatus)) {
      return NextResponse.json(
        { message: "Invalid stock_status" },
        { status: 400 }
      );
    }

    const values = [search, categoryId, stockStatus, limit, offset];

    const result = await pool.query(
      `
      SELECT
        p.id,
        p.sku,
        p.name,
        p.stock_quantity,
        p.minimum_stock,
        p.unit,
        p.purchase_price,
        p.selling_price,
        p.category_id,
        c.name AS category_name,

        (p.stock_quantity * p.purchase_price) AS inventory_value,

        CASE
          WHEN p.stock_quantity = 0 THEN 'OUT'
          WHEN p.stock_quantity <= p.minimum_stock THEN 'LOW'
          ELSE 'NORMAL'
        END AS stock_status,

        COUNT(*) OVER()::int AS total_count

      FROM products p
      LEFT JOIN categories c ON c.id = p.category_id

      WHERE p.is_active = TRUE
        AND ($1::text IS NULL OR
          p.name ILIKE '%' || $1 || '%' OR
          p.sku ILIKE '%' || $1 || '%')
        AND ($2::uuid IS NULL OR p.category_id = $2)
        AND (
          $3::text IS NULL
          OR ($3 = 'OUT' AND p.stock_quantity = 0)
          OR ($3 = 'LOW' AND p.stock_quantity > 0
              AND p.stock_quantity <= p.minimum_stock)
          OR ($3 = 'NORMAL' AND p.stock_quantity > p.minimum_stock)
        )

      ORDER BY p.name ASC
      LIMIT $4 OFFSET $5
      `,
      values
    );

    const total = result.rows[0]?.total_count || 0;

    return NextResponse.json({
      message: "Inventory report retrieved successfully",
      data: result.rows.map(({ total_count, ...item }) => item),
      pagination: {
        page,
        limit,
        total,
        total_pages: Math.ceil(total / limit),
      },
    });
  } catch (error) {
    console.error("INVENTORY REPORT ERROR:", error);

    return NextResponse.json(
      { message: "Internal server error" },
      { status: 500 }
    );
  }
}
