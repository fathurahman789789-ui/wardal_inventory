import { NextResponse } from "next/server";
import { randomUUID } from "crypto";
import pool from "@/lib/db";
import { requireAuth } from "@/lib/auth";
import {
  parsePagination,
  isValidDate,
  isValidUUID
} from "@/lib/validation";
import { writeAuditLog } from "@/lib/audit-logs";

// Mengambil data penerimaan beserta item dan pergerakan stok.
async function getReceiptSnapshot(db, receiptId) {
  const receiptResult = await db.query(
    `SELECT
        gr.*,
        p.purchase_number,
        s.name AS supplier_name
     FROM goods_receipts gr
     JOIN purchases p ON p.id = gr.purchase_id
     JOIN suppliers s ON s.id = p.supplier_id
     WHERE gr.id = $1`,
    [receiptId]
  );

  if (receiptResult.rowCount === 0) return null;

  const itemsResult = await db.query(
    `SELECT
        gri.id,
        gri.purchase_item_id,
        gri.product_id,
        pr.sku,
        pr.name AS product_name,
        gri.quantity_received,
        gri.unit_cost,
        gri.quantity_received * gri.unit_cost AS subtotal
     FROM goods_receipt_items gri
     JOIN products pr ON pr.id = gri.product_id
     WHERE gri.receipt_id = $1
     ORDER BY pr.name ASC`,
    [receiptId]
  );

  const movementsResult = await db.query(
    `SELECT
        sm.product_id,
        pr.sku,
        pr.name AS product_name,
        sm.quantity_change,
        sm.stock_before,
        sm.stock_after
     FROM stock_movements sm
     JOIN products pr ON pr.id = sm.product_id
     WHERE sm.reference_type = 'GOODS_RECEIPT'
       AND sm.reference_id = $1
     ORDER BY sm.created_at ASC`,
    [receiptId]
  );

  return {
    ...receiptResult.rows[0],
    items: itemsResult.rows,
    stock_movements: movementsResult.rows
  };
}

// Menampilkan daftar penerimaan barang.
export async function GET(request) {
  try {
    const auth = await requireAuth();
    if (auth.error) return auth.error;

    const { searchParams } = new URL(request.url);

    const pagination = parsePagination(searchParams);
    if (pagination.error) {
      return NextResponse.json(
        { success: false, message: pagination.error },
        { status: 400 }
      );
    }

    const { page, limit, offset } = pagination;

    const purchaseId = searchParams.get("purchase_id");
    if (purchaseId && !isValidUUID(purchaseId)) {
      return NextResponse.json(
        { success: false, message: "ID pembelian tidak valid." },
        { status: 400 }
      );
    }

    const search = searchParams.get("search");
    if (search && search.length > 100) {
      return NextResponse.json(
        { success: false, message: "Parameter search maksimal 100 karakter." },
        { status: 400 }
      );
    }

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
      `SELECT COUNT(*)::int AS total
       FROM goods_receipts gr
       JOIN purchases p ON p.id = gr.purchase_id
       JOIN suppliers s ON s.id = p.supplier_id
       ${whereClause}`,
      values
    );

    const dataResult = await pool.query(
      `SELECT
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
       OFFSET $${values.length + 2}`,
      [...values, limit, offset]
    );

    return NextResponse.json({
      success: true,
      data: dataResult.rows,
      pagination: {
        page,
        limit,
        total: countResult.rows[0].total,
        totalPages: Math.ceil(countResult.rows[0].total / limit)
      }
    });
  } catch (error) {
    console.error("GET goods receipts error:", error);

    return NextResponse.json(
      {
        success: false,
        message: "Gagal mengambil data penerimaan barang."
      },
      { status: 500 }
    );
  }
}

// Mencatat penerimaan barang.
export async function POST(request) {
  const auth = await requireAuth();
  if (auth.error) return auth.error;

  let client;

  try {
    const body = await request.json();

    const {
      purchase_id,
      received_date,
      notes,
      items
    } = body;

    if (
      !isValidUUID(purchase_id) ||
      !Array.isArray(items) ||
      items.length === 0
    ) {
      return NextResponse.json(
        {
          success: false,
          message: "Purchase dan minimal satu item wajib diisi."
        },
        { status: 400 }
      );
    }

    if (items.length > 100) {
      return NextResponse.json(
        {
          success: false,
          message: "Maksimal 100 item per penerimaan."
        },
        { status: 400 }
      );
    }

    if (received_date && !isValidDate(received_date)) {
      return NextResponse.json(
        {
          success: false,
          message: "Format tanggal harus YYYY-MM-DD."
        },
        { status: 400 }
      );
    }

    if (
      notes !== undefined &&
      notes !== null &&
      typeof notes !== "string"
    ) {
      return NextResponse.json(
        {
          success: false,
          message: "Notes harus berupa teks."
        },
        { status: 400 }
      );
    }

    const seenItems = new Set();

    for (const item of items) {
      if (
        !isValidUUID(item.purchase_item_id) ||
        !Number.isSafeInteger(Number(item.quantity_received)) ||
        Number(item.quantity_received) <= 0
      ) {
        return NextResponse.json(
          {
            success: false,
            message: "Setiap item harus memiliki purchase_item_id dan jumlah positif."
          },
          { status: 400 }
        );
      }

      if (seenItems.has(item.purchase_item_id)) {
        return NextResponse.json(
          {
            success: false,
            message: "Item Purchase yang sama tidak boleh dikirim dua kali."
          },
          { status: 400 }
        );
      }

      seenItems.add(item.purchase_item_id);
    }

    client = await pool.connect();
    await client.query("BEGIN");

    // Kunci pembelian.
    const purchaseResult = await client.query(
      `SELECT id, status
       FROM purchases
       WHERE id = $1
       FOR UPDATE`,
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
    const oldPurchaseStatus = purchase.status;

    if (!["ORDERED", "PARTIALLY_RECEIVED"].includes(purchase.status)) {
      await client.query("ROLLBACK");

      return NextResponse.json(
        {
          success: false,
          message: "Purchase harus berstatus ORDERED atau PARTIALLY_RECEIVED."
        },
        { status: 409 }
      );
    }

    // Ambil detail pesanan dan jumlah yang sudah diterima.
    const purchaseItemsResult = await client.query(
      `SELECT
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
       FOR UPDATE OF pi`,
      [purchase_id]
    );

    const purchaseItems = new Map(
      purchaseItemsResult.rows.map(item => [item.id, item])
    );

    // Validasi jumlah penerimaan.
    for (const item of items) {
      const orderedItem = purchaseItems.get(item.purchase_item_id);

      if (!orderedItem) {
        await client.query("ROLLBACK");

        return NextResponse.json(
          {
            success: false,
            message: "Item tidak ditemukan dalam Purchase tersebut."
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
            message: `Jumlah penerimaan melebihi sisa pesanan. Sisa: ${remaining}.`
          },
          { status: 400 }
        );
      }
    }

    const receiptNumber =
      `GR-${Date.now()}-${randomUUID().slice(0, 6).toUpperCase()}`;

    const receiptResult = await client.query(
      `INSERT INTO goods_receipts (
          receipt_number,
          purchase_id,
          received_date,
          notes,
          received_by
       )
       VALUES (
          $1,
          $2,
          COALESCE($3::date, CURRENT_DATE),
          $4,
          $5
       )
       RETURNING *`,
      [
        receiptNumber,
        purchase_id,
        received_date || null,
        notes?.trim() || null,
        auth.session.id
      ]
    );

    const receipt = receiptResult.rows[0];

    // Kunci semua produk sekaligus dalam urutan ID yang sama dengan route stok lain
    // (pengeluaran, opname, penjualan) agar dua transaksi bersamaan tidak saling
    // menunggu secara melingkar (deadlock).
    const productIds = [
      ...new Set(
        items.map((item) => purchaseItems.get(item.purchase_item_id).product_id)
      ),
    ];

    await client.query(
      `SELECT id
       FROM products
       WHERE id = ANY($1::uuid[])
       ORDER BY id
       FOR UPDATE`,
      [productIds]
    );

    // Proses penerimaan dan penambahan stok.
    for (const item of items) {
      const orderedItem = purchaseItems.get(item.purchase_item_id);
      const quantity = Number(item.quantity_received);

      const productResult = await client.query(
        `SELECT id, stock_quantity
         FROM products
         WHERE id = $1
         FOR UPDATE`,
        [orderedItem.product_id]
      );

      if (productResult.rowCount === 0) {
        throw new Error("Produk tidak ditemukan.");
      }

      const stockBefore = Number(
        productResult.rows[0].stock_quantity
      );

      const stockAfter = stockBefore + quantity;

      await client.query(
        `INSERT INTO goods_receipt_items (
            receipt_id,
            purchase_item_id,
            product_id,
            quantity_received,
            unit_cost
         )
         VALUES ($1, $2, $3, $4, $5)`,
        [
          receipt.id,
          orderedItem.id,
          orderedItem.product_id,
          quantity,
          orderedItem.unit_cost
        ]
      );

      await client.query(
        `UPDATE products
         SET stock_quantity = $1,
             updated_at = CURRENT_TIMESTAMP
         WHERE id = $2`,
        [stockAfter, orderedItem.product_id]
      );

      await client.query(
        `INSERT INTO stock_movements (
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
            'PURCHASE_RECEIPT',
            $2,
            $3,
            $4,
            'GOODS_RECEIPT',
            $5,
            $6,
            $7
         )`,
        [
          orderedItem.product_id,
          quantity,
          stockBefore,
          stockAfter,
          receipt.id,
          `Penerimaan ${receiptNumber}`,
          auth.session.id
        ]
      );
    }

    // Hitung ulang status pembelian.
    const completionResult = await client.query(
      `SELECT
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
       WHERE pi.purchase_id = $1`,
      [purchase_id]
    );

    const newStatus =
      completionResult.rows[0].unfinished_items === 0
        ? "RECEIVED"
        : "PARTIALLY_RECEIVED";

    const updatedPurchaseResult = await client.query(
      `UPDATE purchases
       SET status = $1,
           updated_at = CURRENT_TIMESTAMP
       WHERE id = $2
       RETURNING id, purchase_number, status`,
      [newStatus, purchase_id]
    );

    // Audit CREATE untuk penerimaan barang.
    const receiptSnapshot = await getReceiptSnapshot(
      client,
      receipt.id
    );

    await writeAuditLog(client, {
      userId: auth.session.id,
      action: "CREATE",
      tableName: "goods_receipts",
      recordId: receipt.id,
      newData: receiptSnapshot,
      request
    });

    // Audit UPDATE untuk perubahan status pembelian.
    if (oldPurchaseStatus !== newStatus) {
      await writeAuditLog(client, {
        userId: auth.session.id,
        action: "UPDATE",
        tableName: "purchases",
        recordId: purchase_id,
        oldData: {
          id: purchase_id,
          status: oldPurchaseStatus
        },
        newData: {
          id: purchase_id,
          purchase_number: updatedPurchaseResult.rows[0].purchase_number,
          status: newStatus
        },
        request
      });
    }

    // Audit dan perubahan stok disimpan bersama.
    await client.query("COMMIT");

    return NextResponse.json(
      {
        success: true,
        message: "Penerimaan barang berhasil dicatat.",
        data: {
          ...receipt,
          status_purchase: newStatus
        }
      },
      { status: 201 }
    );
  } catch (error) {
    if (client) {
      await client.query("ROLLBACK").catch(() => {});
    }

    console.error("POST goods receipts error:", error);

    return NextResponse.json(
      {
        success: false,
        message: "Gagal mencatat penerimaan barang."
      },
      { status: 500 }
    );
  } finally {
    client?.release();
  }
}
