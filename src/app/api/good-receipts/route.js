import { NextResponse } from "next/server";
import { randomUUID } from "crypto";
import pool from "@/lib/db";
import { requireAuth } from "@/lib/auth";
import { parsePagination, isValidDate, isValidUUID } from '@/lib/validation'

export async function GET(request) {

  try {
    const auth = await requireAuth();
    if (auth.error) return auth.error;

    const { searchParams } = new URL(request.url);

    const pagination = parsePagination(searchParams);
    if (pagination.error) return NextResponse.json({ success: false, message: pagination.error }, { status: 400 });
    const { page, limit, offset } = pagination;

    const purchaseId = searchParams.get("purchase_id");
    if (purchaseId && !isValidUUID(purchaseId)) return NextResponse.json({ success: false, message: "ID pembelian tidak valid." }, { status: 400 });
    const search = searchParams.get("search");
    if (search && search.length > 100) return NextResponse.json({ success: false, message: "Parameter search maksimal 100 karakter." }, { status: 400 });

    const conditions = [];
    const values = [];

    if (purchaseId) {
      values.push(purchaseId);
      conditions.push(`gr.purchase_id = $${values.length}`);
    }

    if (search) {
      values.push(`%${search}%`);
      conditions.push(`(
        gr.receipt_number ILIKE $${values.length}
        OR p.purchase_number ILIKE $${values.length}
        OR s.name ILIKE $${values.length}
      )`);
    }

    const whereClause = conditions.length
      ? `WHERE ${conditions.join(" AND ")}`
      : "";

    const countResult = await pool.query(
      `
      SELECT COUNT(*)::int AS total
      FROM goods_receipts gr
      JOIN purchases p ON p.id = gr.purchase_id
      JOIN suppliers s ON s.id = p.supplier_id
      ${whereClause}
      `,
      values
    );

    const dataResult = await pool.query(
      `
      SELECT
        gr.id,
        gr.receipt_number,
        gr.purchase_id,
        p.purchase_number,
        s.name AS supplier_name,
        gr.received_date,
        u.name AS received_by_name,
        gr.notes,
        gr.created_at
      FROM goods_receipts gr
      JOIN purchases p ON p.id = gr.purchase_id
      JOIN suppliers s ON s.id = p.supplier_id
      JOIN users u ON u.id = gr.received_by
      ${whereClause}
      ORDER BY gr.created_at DESC
      LIMIT $${values.length + 1}
      OFFSET $${values.length + 2}
      `,
      [...values, limit, offset]
    );

    return NextResponse.json({
      success: true,
      data: dataResult.rows,
      pagination: {
        page,
        limit,
        total: countResult.rows[0].total,
        totalPages: Math.ceil(countResult.rows[0].total / limit),
      },
    });
  } catch (error) {
    console.error("GET goods receipts error:", error);

    return NextResponse.json(
      { success: false, message: "Gagal mengambil data penerimaan barang." },
      { status: 500 }
    );
  }
}

export async function POST(request) {
  const auth = await requireAuth();
  if (auth.error) return auth.error;

  const client = await pool.connect();

  try {
    const body = await request.json();

    const {
      purchase_id,
      received_date,
      notes,
      items,
    } = body;

    if (!isValidUUID(purchase_id) || !Array.isArray(items) || items.length === 0) {
      return NextResponse.json(
        {
          success: false,
          message: "Purchase dan minimal satu item wajib diisi.",
        },
        { status: 400 }
      );
    }

    if (items.length > 100) {
      return NextResponse.json(
        { success: false, message: "Maksimal 100 item per penerimaan." },
        { status: 400 }
      );
    }

    if (
      received_date &&
      !isValidDate(received_date)
    ) {
      return NextResponse.json(
        { success: false, message: "Format tanggal harus YYYY-MM-DD." },
        { status: 400 }
      );
    }

    const seenItems = new Set();

    for (const item of items) {
      if (
        !isValidUUID(item.purchase_item_id) ||
        !Number.isInteger(Number(item.quantity_received)) ||
        Number(item.quantity_received) <= 0
      ) {
        return NextResponse.json(
          {
            success: false,
            message: "Setiap item harus memiliki purchase_item_id dan jumlah positif.",
          },
          { status: 400 }
        );
      }

      if (seenItems.has(item.purchase_item_id)) {
        return NextResponse.json(
          {
            success: false,
            message: "Item Purchase yang sama tidak boleh dikirim dua kali.",
          },
          { status: 400 }
        );
      }

      seenItems.add(item.purchase_item_id);
    }

    await client.query("BEGIN");

    // Kunci Purchase agar dua penerimaan bersamaan tidak melebihi jumlah pesanan.
    const purchaseResult = await client.query(
      `
      SELECT id, status
      FROM purchases
      WHERE id = $1
      FOR UPDATE
      `,
      [purchase_id]
    );

    if (purchaseResult.rowCount === 0) {
      await client.query("ROLLBACK");

      return NextResponse.json(
        { success: false, message: "Purchase tidak ditemukan." },
        { status: 404 }
      );
    }

    const purchase = purchaseResult.rows[0];

    if (!["ORDERED", "PARTIALLY_RECEIVED"].includes(purchase.status)) {
      await client.query("ROLLBACK");

      return NextResponse.json(
        {
          success: false,
          message: "Purchase harus berstatus ORDERED atau PARTIALLY_RECEIVED.",
        },
        { status: 409 }
      );
    }
    
    const purchaseItemsResult = await client.query(
      `
      SELECT
        pi.id,
        pi.product_id,
        pi.quantity AS ordered_quantity,
        pi.unit_cost,
        COALESCE(
          (
            SELECT SUM(gri.quantity_received)
            FROM goods_receipt_items gri
            JOIN goods_receipts gr ON gr.id = gri.receipt_id
            WHERE gr.purchase_id = pi.purchase_id
              AND gri.purchase_item_id = pi.id
          ),
          0
        )::int AS received_quantity
      FROM purchase_items pi
      WHERE pi.purchase_id = $1
      ORDER BY pi.id
      FOR UPDATE OF pi
      `,
      [purchase_id]
    );


    const purchaseItems = new Map(
      purchaseItemsResult.rows.map((item) => [item.id, item])
    );

    // Validasi jumlah penerimaan terhadap sisa pesanan.
    for (const item of items) {
      const orderedItem = purchaseItems.get(item.purchase_item_id);

      if (!orderedItem) {
        await client.query("ROLLBACK");

        return NextResponse.json(
          {
            success: false,
            message: "Item tidak ditemukan dalam Purchase tersebut.",
          },
          { status: 400 }
        );
      }

      const remaining =
        Number(orderedItem.ordered_quantity) -
        Number(orderedItem.received_quantity);

      if (Number(item.quantity_received) > remaining) {
        await client.query("ROLLBACK");

        return NextResponse.json(
          {
            success: false,
            message: `Jumlah penerimaan melebihi sisa pesanan. Sisa: ${remaining}.`,
          },
          { status: 400 }
        );
      }
    }

    const receiptNumber =
      `GR-${Date.now()}-${randomUUID().slice(0, 6).toUpperCase()}`;

    const receiptResult = await client.query(
      `
      INSERT INTO goods_receipts (
        receipt_number,
        purchase_id,
        received_date,
        notes,
        received_by
      )
      VALUES ($1, $2, COALESCE($3::date, CURRENT_DATE), $4, $5)
      RETURNING *
      `,
      [
        receiptNumber,
        purchase_id,
        received_date || null,
        notes || null,
        auth.session.id,
      ]
    );

    const receipt = receiptResult.rows[0];

    for (const item of items) {
      const orderedItem = purchaseItems.get(item.purchase_item_id);
      const quantity = Number(item.quantity_received);

      // Kunci data produk agar stok tidak berubah bersamaan.
      const productResult = await client.query(
        `
        SELECT id, stock_quantity
        FROM products
        WHERE id = $1
        FOR UPDATE
        `,
        [orderedItem.product_id]
      );

      if (productResult.rowCount === 0) {
        throw new Error("Produk tidak ditemukan.");
      }

      const stockBefore = Number(productResult.rows[0].stock_quantity);
      const stockAfter = stockBefore + quantity;

      await client.query(
        `
        INSERT INTO goods_receipt_items (
          receipt_id,
          purchase_item_id,
          product_id,
          quantity_received,
          unit_cost
        )
        VALUES ($1, $2, $3, $4, $5)
        `,
        [
          receipt.id,
          orderedItem.id,
          orderedItem.product_id,
          quantity,
          orderedItem.unit_cost,
        ]
      );

      await client.query(
        `
        UPDATE products
        SET stock_quantity = $1,
            updated_at = CURRENT_TIMESTAMP
        WHERE id = $2
        `,
        [stockAfter, orderedItem.product_id]
      );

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
        VALUES ($1, 'PURCHASE_RECEIPT', $2, $3, $4, 'GOODS_RECEIPT', $5, $6, $7)
        `,
        [
          orderedItem.product_id,
          quantity,
          stockBefore,
          stockAfter,
          receipt.id,
          `Penerimaan ${receiptNumber}`,
          auth.session.id,
        ]
      );
    }

    // Hitung ulang seluruh jumlah yang sudah diterima.
    const completionResult = await client.query(
      `
      SELECT
        COUNT(*) FILTER (
          WHERE COALESCE(received.total_received, 0) < pi.quantity
        )::int AS unfinished_items
      FROM purchase_items pi
      LEFT JOIN (
        SELECT
          gri.purchase_item_id,
          SUM(gri.quantity_received) AS total_received
        FROM goods_receipt_items gri
        JOIN goods_receipts gr ON gr.id = gri.receipt_id
        WHERE gr.purchase_id = $1
        GROUP BY gri.purchase_item_id
      ) received ON received.purchase_item_id = pi.id
      WHERE pi.purchase_id = $1
      `,
      [purchase_id]
    );

    const newStatus =
      completionResult.rows[0].unfinished_items === 0
        ? "RECEIVED"
        : "PARTIALLY_RECEIVED";

    await client.query(
      `
      UPDATE purchases
      SET status = $1,
          updated_at = CURRENT_TIMESTAMP
      WHERE id = $2
      `,
      [newStatus, purchase_id]
    );

    await client.query("COMMIT");

    return NextResponse.json(
      {
        success: true,
        message: "Penerimaan barang berhasil dicatat.",
        data: {
          ...receipt,
          status_purchase: newStatus,
        },
      },
      { status: 201 }
    );
  } catch (error) {
    await client.query("ROLLBACK");
    console.error("POST goods receipts error:", error);

    return NextResponse.json(
      {
        success: false,
        message: "Gagal mencatat penerimaan barang.",
      },
      { status: 500 }
    );
  } finally {
    client.release();
  }
}
