
import { NextResponse } from "next/server";
import pool from "@/lib/db";
import { requireAuth } from "@/lib/auth";
import { isValidUUID } from '@/lib/validation'

export async function GET(request, { params }) {
  const auth = await requireAuth();
  if (auth.error) return auth.error;

  try {
    const { id } = await params;

    
    if (!isValidUUID(id)) return NextResponse.json({ success: false, message: 'ID tidak valid' }, { status: 400 });
const result = await pool.query(
      `
      SELECT
        sm.id,
        sm.product_id,
        p.sku,
        p.name AS product_name,
        p.unit,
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
      WHERE sm.id = $1
      `,
      [id]
    );

    if (result.rowCount === 0) {
      return NextResponse.json(
        {
          success: false,
          message: "Riwayat pergerakan stok tidak ditemukan.",
        },
        { status: 404 }
      );
    }

    return NextResponse.json({
      success: true,
      data: result.rows[0],
    });
  } catch (error) {
    console.error("GET stock movement detail error:", error);

    return NextResponse.json(
      {
        success: false,
        message: "Gagal mengambil detail pergerakan stok.",
      },
      { status: 500 }
    );
  }
}
