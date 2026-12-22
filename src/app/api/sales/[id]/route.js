import { NextResponse } from "next/server";
import pool from "@/lib/db";
import { requireAuth } from "@/lib/auth";
import { isValidUUID } from "@/lib/validation";
import { writeAuditLog } from "@/lib/audit-logs";

async function getSaleSnapshot(db, saleId) {
  const saleResult = await db.query(
    `SELECT
       id, sale_number, sale_date, customer_name, customer_phone,
       subtotal, discount, tax, total, status, notes,
       created_by, completed_by, completed_at, created_at, updated_at
     FROM sales
     WHERE id = $1`,
    [saleId]
  );

  if (saleResult.rowCount === 0) return null;

  const itemsResult = await db.query(
    `SELECT
       si.id, si.product_id, p.sku, p.name AS product_name,
       si.quantity, si.unit_price, si.unit_cost, si.subtotal
     FROM sale_items si
     JOIN products p ON p.id = si.product_id
     WHERE si.sale_id = $1
     ORDER BY si.created_at ASC`,
    [saleId]
  );

  return {
    ...saleResult.rows[0],
    items: itemsResult.rows,
  };
}

// GET: Detail penjualan
export async function GET(request, { params }) {
  const auth = await requireAuth();
  if (auth.error) return auth.error;

  try {
    const { id } = await params;

    if (!isValidUUID(id)) {
      return NextResponse.json(
        { success: false, message: "ID penjualan tidak valid." },
        { status: 400 }
      );
    }

    const saleResult = await pool.query(
      `SELECT
          s.*,
          u.name AS created_by_name,
          cu.name AS completed_by_name
       FROM sales s
       LEFT JOIN users u ON u.id = s.created_by
       LEFT JOIN users cu ON cu.id = s.completed_by
       WHERE s.id = $1`,
      [id]
    );

    if (saleResult.rowCount === 0) {
      return NextResponse.json(
        { success: false, message: "Penjualan tidak ditemukan." },
        { status: 404 }
      );
    }

    const itemsResult = await pool.query(
      `SELECT
          si.id,
          si.product_id,
          p.sku,
          p.name AS product_name,
          p.unit,
          si.quantity,
          si.unit_price,
          si.unit_cost,
          si.subtotal
       FROM sale_items si
       JOIN products p ON p.id = si.product_id
       WHERE si.sale_id = $1
       ORDER BY si.created_at ASC`,
      [id]
    );

    return NextResponse.json({
      success: true,
      data: {
        ...saleResult.rows[0],
        items: itemsResult.rows,
      },
    });
  } catch (error) {
    console.error("GET sale detail error:", error);
    return NextResponse.json(
      { success: false, message: "Gagal mengambil detail penjualan." },
      { status: 500 }
    );
  }
}

// PATCH: Menyelesaikan atau membatalkan draft penjualan
export async function PATCH(request, { params }) {
  const auth = await requireAuth();
  if (auth.error) return auth.error;

  let client;

  try {
    const { id } = await params;

    if (!isValidUUID(id)) {
      return NextResponse.json(
        { success: false, message: "ID penjualan tidak valid." },
        { status: 400 }
      );
    }

    const body = await request.json();
    const { status } = body;

    if (!["COMPLETED", "CANCELLED"].includes(status)) {
      return NextResponse.json(
        {
          success: false,
          message: "Status hanya boleh COMPLETED atau CANCELLED.",
        },
        { status: 400 }
      );
    }

    client = await pool.connect();
    await client.query("BEGIN");

    const saleResult = await client.query(
      `SELECT *
       FROM sales
       WHERE id = $1
       FOR UPDATE`,
      [id]
    );

    if (saleResult.rowCount === 0) {
      throw Object.assign(new Error("Penjualan tidak ditemukan."), {
        statusCode: 404,
      });
    }

    const sale = saleResult.rows[0];

    if (sale.status !== "DRAFT") {
      throw Object.assign(
        new Error("Hanya penjualan berstatus DRAFT yang dapat diubah."),
        { statusCode: 409 }
      );
    }

    const oldData = await getSaleSnapshot(client, id);
    const stockChanges = [];

    if (status === "COMPLETED") {
      const itemsResult = await client.query(
        `SELECT
            si.product_id,
            si.quantity,
            p.name,
            p.sku,
            p.stock_quantity,
            p.is_active
         FROM sale_items si
         JOIN products p ON p.id = si.product_id
         WHERE si.sale_id = $1
         ORDER BY si.product_id`,
        [id]
      );

      if (itemsResult.rowCount === 0) {
        throw Object.assign(
          new Error("Penjualan tidak memiliki produk."),
          { statusCode: 400 }
        );
      }

      const sortedItems = [...itemsResult.rows].sort((a, b) =>
        a.product_id.localeCompare(b.product_id)
      );

      const lockedProducts = new Map();

      for (const item of sortedItems) {
        const result = await client.query(
          `SELECT id, name, sku, stock_quantity, is_active
           FROM products
           WHERE id = $1
           FOR UPDATE`,
          [item.product_id]
        );

        if (result.rowCount === 0) {
          throw Object.assign(new Error("Produk tidak ditemukan."), {
            statusCode: 404,
          });
        }

        lockedProducts.set(item.product_id, result.rows[0]);
      }

      // Periksa semua stok sebelum ada stok yang dikurangi.
      for (const item of itemsResult.rows) {
        const product = lockedProducts.get(item.product_id);

        if (!product.is_active) {
          throw Object.assign(
            new Error(`Produk ${product.name} sudah tidak aktif.`),
            { statusCode: 400 }
          );
        }

        if (Number(item.quantity) > Number(product.stock_quantity)) {
          throw Object.assign(
            new Error(
              `Stok ${product.name} tidak mencukupi. Tersedia: ${product.stock_quantity}.`
            ),
            { statusCode: 400 }
          );
        }
      }

      // Kurangi stok dan simpan riwayat pergerakannya.
      for (const item of itemsResult.rows) {
        const product = lockedProducts.get(item.product_id);
        const quantity = Number(item.quantity);
        const stockBefore = Number(product.stock_quantity);
        const stockAfter = stockBefore - quantity;

        await client.query(
          `UPDATE products
           SET stock_quantity = $1,
               updated_at = CURRENT_TIMESTAMP
           WHERE id = $2`,
          [stockAfter, product.id]
        );

        await client.query(
          `INSERT INTO stock_movements (
            product_id, movement_type, quantity_change,
            stock_before, stock_after, reference_type,
            reference_id, notes, created_by
          )
          VALUES (
            $1, 'SALE', $2, $3, $4,
            'SALE', $5, $6, $7
          )`,
          [
            product.id,
            -quantity,
            stockBefore,
            stockAfter,
            sale.id,
            `Penjualan ${sale.sale_number}`,
            auth.session.id,
          ]
        );

        stockChanges.push({
          product_id: product.id,
          product_name: product.name,
          sku: product.sku,
          quantity_change: -quantity,
          stock_before: stockBefore,
          stock_after: stockAfter,
        });
      }
    }

    const updateResult = await client.query(
      `UPDATE sales
       SET status = $1::varchar,
           completed_by = CASE
             WHEN $1::varchar = 'COMPLETED' THEN $2::uuid
             ELSE completed_by
           END,
           completed_at = CASE
             WHEN $1::varchar = 'COMPLETED' THEN CURRENT_TIMESTAMP
             ELSE completed_at
           END,
           updated_at = NOW()
       WHERE id = $3::uuid
       RETURNING *`,
      [status, auth.session.id, id]
    );

    const newData = await getSaleSnapshot(client, id);

    await writeAuditLog(client, {
      userId: auth.session.id,
      action: status === "COMPLETED" ? "COMPLETE" : "CANCEL",
      tableName: "sales",
      recordId: id,
      oldData,
      newData: {
        ...newData,
        stock_changes: stockChanges,
      },
      request,
    });

    await client.query("COMMIT");

    return NextResponse.json({
      success: true,
      message:
        status === "COMPLETED"
          ? "Penjualan berhasil diselesaikan dan stok telah dikurangi."
          : "Draft penjualan berhasil dibatalkan.",
      data: updateResult.rows[0],
    });
  } catch (error) {
    if (client) await client.query("ROLLBACK").catch(() => {});
    console.error("PATCH sales error:", error);

    return NextResponse.json(
      {
        success: false,
        message: error.statusCode
          ? error.message
          : "Gagal memperbarui penjualan.",
      },
      { status: error.statusCode || 500 }
    );
  } finally {
    client?.release();
  }
}

// DELETE: Menghapus draft penjualan
export async function DELETE(request, { params }) {
  const auth = await requireAuth();
  if (auth.error) return auth.error;

  let client;

  try {
    const { id } = await params;

    if (!isValidUUID(id)) {
      return NextResponse.json(
        { success: false, message: "ID penjualan tidak valid." },
        { status: 400 }
      );
    }

    client = await pool.connect();
    await client.query("BEGIN");

    const saleResult = await client.query(
      `SELECT id, sale_number, status
       FROM sales
       WHERE id = $1
       FOR UPDATE`,
      [id]
    );

    if (saleResult.rowCount === 0 || saleResult.rows[0].status !== "DRAFT") {
      throw Object.assign(
        new Error(
          "Penjualan tidak ditemukan atau bukan berstatus DRAFT."
        ),
        { statusCode: 404 }
      );
    }

    const oldData = await getSaleSnapshot(client, id);

    const deleteResult = await client.query(
      `DELETE FROM sales
       WHERE id = $1 AND status = 'DRAFT'
       RETURNING id, sale_number`,
      [id]
    );

    if (deleteResult.rowCount === 0) {
      throw Object.assign(new Error("Draft penjualan gagal dihapus."), {
        statusCode: 409,
      });
    }

    await writeAuditLog(client, {
      userId: auth.session.id,
      action: "DELETE",
      tableName: "sales",
      recordId: id,
      oldData,
      request,
    });

    await client.query("COMMIT");

    return NextResponse.json({
      success: true,
      message: "Draft penjualan berhasil dihapus.",
      data: deleteResult.rows[0],
    });
  } catch (error) {
    if (client) await client.query("ROLLBACK").catch(() => {});
    console.error("DELETE sales error:", error);

    return NextResponse.json(
      {
        success: false,
        message: error.statusCode
          ? error.message
          : "Gagal menghapus draft penjualan.",
      },
      { status: error.statusCode || 500 }
    );
  } finally {
    client?.release();
  }
}
