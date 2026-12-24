
import { NextResponse } from "next/server";
import pool from "@/lib/db";
import { requireAuth } from "@/lib/auth";
import { isValidUUID } from "@/lib/validation";

// Mengambil detail stock opname.
export async function GET(request, { params }) {
  try {
    const auth = await requireAuth();
    if (auth.error) return auth.error;

    const { id } = await params;

    if (!isValidUUID(id)) {
      return NextResponse.json(
        {
          success: false,
          message: "ID stock opname tidak valid.",
        },
        { status: 400 }
      );
    }

    const opnameResult = await pool.query(
      `
      SELECT
        so.*,
        creator.name AS created_by_name,
        completer.name AS completed_by_name
      FROM stock_opnames so
      JOIN users creator ON creator.id = so.created_by
      LEFT JOIN users completer ON completer.id = so.completed_by
      WHERE so.id = $1
        AND so.status = 'COMPLETED'
      `,
      [id]
    );

    if (opnameResult.rowCount === 0) {
      return NextResponse.json(
        {
          success: false,
          message: "Stock opname tidak ditemukan.",
        },
        { status: 404 }
      );
    }

    const itemsResult = await pool.query(
      `
      SELECT
        soi.id,
        soi.product_id,
        p.sku,
        p.name AS product_name,
        p.unit,
        soi.system_stock,
        soi.physical_stock,
        soi.difference
      FROM stock_opname_items soi
      JOIN products p ON p.id = soi.product_id
      WHERE soi.opname_id = $1
      ORDER BY p.name ASC
      `,
      [id]
    );

    return NextResponse.json({
      success: true,
      data: {
        ...opnameResult.rows[0],
        items: itemsResult.rows,
      },
    });
  } catch (error) {
    console.error("GET stock opname detail error:", error);

    return NextResponse.json(
      {
        success: false,
        message: "Gagal mengambil detail stock opname.",
      },
      { status: 500 }
    );
  }
}
