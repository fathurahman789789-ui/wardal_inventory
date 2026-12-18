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
const receiptResult = await pool.query(
      `
      SELECT
        gr.id,
        gr.receipt_number,
        gr.purchase_id,
        p.purchase_number,
        p.status AS purchase_status,
        s.name AS supplier_name,
        gr.received_date,
        gr.notes,
        u.name AS received_by_name,
        gr.created_at
      FROM goods_receipts gr
      JOIN purchases p ON p.id = gr.purchase_id
      JOIN suppliers s ON s.id = p.supplier_id
      JOIN users u ON u.id = gr.received_by
      WHERE gr.id = $1
      `,
      [id]
    );

    if (receiptResult.rowCount === 0) {
      return NextResponse.json(
        {
          success: false,
          message: "Data penerimaan tidak ditemukan.",
        },
        { status: 404 }
      );
    }

    const itemsResult = await pool.query(
      `
      SELECT
        gri.id,
        gri.purchase_item_id,
        gri.product_id,
        pr.sku,
        pr.name AS product_name,
        gri.quantity_received,
        gri.unit_cost,
        (gri.quantity_received * gri.unit_cost) AS subtotal
      FROM goods_receipt_items gri
      JOIN products pr ON pr.id = gri.product_id
      WHERE gri.receipt_id = $1
      ORDER BY pr.name ASC
      `,
      [id]
    );

    return NextResponse.json({
      success: true,
      data: {
        ...receiptResult.rows[0],
        items: itemsResult.rows,
      },
    });
  } catch (error) {
    console.error("GET goods receipt detail error:", error);

    return NextResponse.json(
      {
        success: false,
        message: "Gagal mengambil detail penerimaan barang.",
      },
      { status: 500 }
    );
  }
}
