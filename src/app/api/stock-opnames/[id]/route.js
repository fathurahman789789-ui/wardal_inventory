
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
const opnameResult = await pool.query(
      `
      SELECT
        so.id,
        so.opname_number,
        so.opname_date,
        so.status,
        so.notes,
        creator.name AS created_by_name,
        completer.name AS completed_by_name,
        so.completed_at,
        so.created_at
      FROM stock_opnames so
      JOIN users creator ON creator.id = so.created_by
      LEFT JOIN users completer ON completer.id = so.completed_by
      WHERE so.id = $1
      `,
      [id]
    );

    if (opnameResult.rowCount === 0) {
      return NextResponse.json(
        { success: false, message: "Stock opname tidak ditemukan." },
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

    const totalDifference = itemsResult.rows.reduce(
      (total, item) => total + Number(item.difference),
      0
    );

    return NextResponse.json({
      success: true,
      data: {
        ...opnameResult.rows[0],
        total_products: itemsResult.rowCount,
        total_difference: totalDifference,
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

export async function PATCH(request, { params }) {
  const auth = await requireAuth();
  if (auth.error) return auth.error;

  const { id } = await params;
  
    if (!isValidUUID(id)) return NextResponse.json({ success: false, message: 'ID tidak valid' }, { status: 400 });
const client = await pool.connect();

  try {
    const body = await request.json();

    if (body.status !== "COMPLETED") {
      return NextResponse.json(
        {
          success: false,
          message: "Status yang diperbolehkan hanya COMPLETED.",
        },
        { status: 400 }
      );
    }

    await client.query("BEGIN");

    // Kunci sesi opname agar tidak dikonfirmasi dua kali.
    const opnameResult = await client.query(
      `
      SELECT id, opname_number, status
      FROM stock_opnames
      WHERE id = $1
      FOR UPDATE
      `,
      [id]
    );

    if (opnameResult.rowCount === 0) {
      throw Object.assign(new Error("Stock opname tidak ditemukan."), {
        statusCode: 404,
      });
    }

    const opname = opnameResult.rows[0];

    if (opname.status !== "DRAFT") {
      throw Object.assign(
        new Error("Stock opname sudah selesai atau tidak dapat dikonfirmasi."),
        { statusCode: 409 }
      );
    }

    const itemsResult = await client.query(
      `
      SELECT
        soi.id,
        soi.product_id,
        soi.system_stock,
        soi.physical_stock,
        soi.difference,
        p.name AS product_name
      FROM stock_opname_items soi
      JOIN products p ON p.id = soi.product_id
      WHERE soi.opname_id = $1
      ORDER BY soi.product_id
      `,
      [id]
    );

    if (itemsResult.rowCount === 0) {
      throw Object.assign(
        new Error("Stock opname tidak memiliki item."),
        { statusCode: 400 }
      );
    }

    // Kunci semua produk sebelum melakukan pemeriksaan stok.
    const currentProducts = new Map();

    for (const item of itemsResult.rows) {
      const productResult = await client.query(
        `
        SELECT id, stock_quantity
        FROM products
        WHERE id = $1
        FOR UPDATE
        `,
        [item.product_id]
      );

      if (productResult.rowCount === 0) {
        throw Object.assign(
          new Error(`Produk ${item.product_name} tidak ditemukan.`),
          { statusCode: 404 }
        );
      }

      currentProducts.set(
        item.product_id,
        Number(productResult.rows[0].stock_quantity)
      );
    }

    // Pastikan stok belum berubah sejak draft dibuat.
    for (const item of itemsResult.rows) {
      const currentStock = currentProducts.get(item.product_id);

      if (currentStock !== Number(item.system_stock)) {
        throw Object.assign(
          new Error(
            `Stok ${item.product_name} sudah berubah sejak opname dibuat. Stok saat ini: ${currentStock}, stok saat penghitungan: ${item.system_stock}. Buat ulang opname dengan hasil hitung terbaru.`
          ),
          { statusCode: 409 }
        );
      }
    }

    // Terapkan stok fisik dan catat selisihnya.
    for (const item of itemsResult.rows) {
      const stockBefore = currentProducts.get(item.product_id);
      const physicalStock = Number(item.physical_stock);
      const difference = physicalStock - stockBefore;

      await client.query(
        `
        UPDATE products
        SET stock_quantity = $1,
            updated_at = CURRENT_TIMESTAMP
        WHERE id = $2
        `,
        [physicalStock, item.product_id]
      );

      // Catat movement hanya jika terdapat selisih.
      if (difference !== 0) {
        await client.query(
          `
          INSERT INTO stock_movements (
            product_id,
            movement_type,
            quantity_change,
            stock_before,
            stock_after,
            reference_type,
            reference_id,
            notes,
            created_by
          )
          VALUES (
            $1,
            'STOCK_ADJUSTMENT',
            $2,
            $3,
            $4,
            'STOCK_OPNAME',
            $5,
            $6,
            $7
          )
          `,
          [
            item.product_id,
            difference,
            stockBefore,
            physicalStock,
            id,
            `Penyesuaian dari opname ${opname.opname_number}`,
            auth.session.id,
          ]
        );
      }
    }

    const completedResult = await client.query(
      `
      UPDATE stock_opnames
      SET status = 'COMPLETED',
          completed_by = $1,
          completed_at = CURRENT_TIMESTAMP,
          updated_at = CURRENT_TIMESTAMP
      WHERE id = $2
      RETURNING *
      `,
      [auth.session.id, id]
    );

    await client.query("COMMIT");

    return NextResponse.json({
      success: true,
      message: "Stock opname berhasil dikonfirmasi dan stok telah diperbarui.",
      data: completedResult.rows[0],
    });
  } catch (error) {
    await client.query("ROLLBACK");
    console.error("PATCH stock opname error:", error);

    return NextResponse.json(
      {
        success: false,
        message: error.statusCode
          ? error.message
          : "Gagal mengonfirmasi stock opname.",
      },
      { status: error.statusCode || 500 }
    );
  } finally {
    client.release();
  }
}


export async function DELETE(request, { params }) {
  const auth = await requireAuth();
  if (auth.error) return auth.error;

  try {
    const { id } = await params;

    
    if (!isValidUUID(id)) return NextResponse.json({ success: false, message: 'ID tidak valid' }, { status: 400 });
const result = await pool.query(
      `
      DELETE FROM stock_opnames
      WHERE id = $1
        AND status = 'DRAFT'
      RETURNING id, opname_number
      `,
      [id]
    );

    if (result.rowCount === 0) {
      const check = await pool.query(
        `
        SELECT status
        FROM stock_opnames
        WHERE id = $1
        `,
        [id]
      );

      if (check.rowCount === 0) {
        return NextResponse.json(
          { success: false, message: "Stock opname tidak ditemukan." },
          { status: 404 }
        );
      }

      return NextResponse.json(
        {
          success: false,
          message: "Stock opname yang sudah COMPLETED tidak dapat dihapus.",
        },
        { status: 409 }
      );
    }

    return NextResponse.json({
      success: true,
      message: "Draft stock opname berhasil dihapus.",
      data: result.rows[0],
    });
  } catch (error) {
    console.error("DELETE stock opname error:", error);

    return NextResponse.json(
      { success: false, message: "Gagal menghapus draft stock opname." },
      { status: 500 }
    );
  }
}
