
import { NextResponse } from "next/server";
import pool from "@/lib/db";
import { requireAuth } from "@/lib/auth";
import { isValidUUID } from '@/lib/validation'

export async function GET(request, { params }) {

  try {
    const auth = await requireAuth();
    if (auth.error) return auth.error;

    const { id } = await params;

    
    if (!isValidUUID(id)) return NextResponse.json({ success: false, message: 'ID tidak valid' }, { status: 400 });
const issueResult = await pool.query(
      `
      SELECT
        si.id,
        si.issue_number,
        si.issue_date,
        si.purpose,
        si.notes,
        u.name AS issued_by_name,
        si.created_at
      FROM stock_issues si
      JOIN users u ON u.id = si.issued_by
      WHERE si.id = $1
      `,
      [id]
    );

    if (issueResult.rowCount === 0) {
      return NextResponse.json(
        {
          success: false,
          message: "Data pengeluaran tidak ditemukan.",
        },
        { status: 404 }
      );
    }

    const itemsResult = await pool.query(
      `
      SELECT
        sii.id,
        sii.product_id,
        p.sku,
        p.name AS product_name,
        p.unit,
        sii.quantity,
        sii.stock_before,
        sii.stock_after,
        sii.created_at
      FROM stock_issue_items sii
      JOIN products p ON p.id = sii.product_id
      WHERE sii.issue_id = $1
      ORDER BY p.name ASC
      `,
      [id]
    );

    const totalQuantity = itemsResult.rows.reduce(
      (total, item) => total + Number(item.quantity),
      0
    );

    return NextResponse.json({
      success: true,
      data: {
        ...issueResult.rows[0],
        total_products: itemsResult.rowCount,
        total_quantity: totalQuantity,
        items: itemsResult.rows,
      },
    });
  } catch (error) {
    console.error("GET stock issue detail error:", error);

    return NextResponse.json(
      {
        success: false,
        message: "Gagal mengambil detail pengeluaran.",
      },
      { status: 500 }
    );
  }
}
