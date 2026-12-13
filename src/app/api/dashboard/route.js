
import { NextResponse } from "next/server";
import pool from "@/lib/db";
import { requireAuth } from "@/lib/auth";

export async function GET() {
  try {
    // 1. Periksa autentikasi
    const auth = await requireAuth();

    if (auth.error) {
      return auth.error;
    }

    // 2. Ambil ringkasan persediaan
    const inventoryResult = await pool.query(`
      SELECT
        COUNT(*)::int AS total_products,

        COALESCE(SUM(stock_quantity), 0)::int
          AS total_stock_units,

        COUNT(*) FILTER (
          WHERE stock_quantity > 0
            AND stock_quantity <= minimum_stock
        )::int AS low_stock_count,

        COUNT(*) FILTER (
          WHERE stock_quantity = 0
        )::int AS out_of_stock_count,

        COALESCE(
          SUM(stock_quantity * purchase_price), 0
        )::numeric AS inventory_cost_value

      FROM products
      WHERE is_active = TRUE
    `);

    // 3. Ambil jumlah kategori
    const categoriesResult = await pool.query(`
      SELECT COUNT(*)::int AS total_categories
      FROM categories
    `);

    // 4. Ambil jumlah supplier aktif
    const suppliersResult = await pool.query(`
      SELECT COUNT(*)::int AS total_suppliers
      FROM suppliers
      WHERE is_active = TRUE
    `);

    // 5. Ambil aktivitas transaksi bulan berjalan
    const activityResult = await pool.query(`
      SELECT
        (
          SELECT COUNT(*)::int
          FROM purchases
          WHERE purchase_date >= date_trunc('month', CURRENT_DATE)
            AND purchase_date < date_trunc('month', CURRENT_DATE)
              + INTERVAL '1 month'
            AND status != 'CANCELLED'
        ) AS monthly_purchases,

        (
          SELECT COALESCE(SUM(total), 0)::numeric
          FROM purchases
          WHERE purchase_date >= date_trunc('month', CURRENT_DATE)
            AND purchase_date < date_trunc('month', CURRENT_DATE)
              + INTERVAL '1 month'
            AND status != 'CANCELLED'
        ) AS monthly_purchase_value,

        (
          SELECT COUNT(*)::int
          FROM goods_receipts
          WHERE received_date >= date_trunc('month', CURRENT_DATE)
            AND received_date < date_trunc('month', CURRENT_DATE)
              + INTERVAL '1 month'
        ) AS monthly_goods_receipts,

        (
          SELECT COUNT(*)::int
          FROM stock_issues
          WHERE issue_date >= date_trunc('month', CURRENT_DATE)
            AND issue_date < date_trunc('month', CURRENT_DATE)
              + INTERVAL '1 month'
        ) AS monthly_stock_issues,

        (
          SELECT COUNT(*)::int
          FROM stock_movements
          WHERE created_at >= date_trunc('month', CURRENT_DATE)
            AND created_at < date_trunc('month', CURRENT_DATE)
              + INTERVAL '1 month'
        ) AS monthly_stock_movements
    `);

    // 6. Ambil lima perubahan stok terbaru
    const recentMovementsResult = await pool.query(`
      SELECT
        sm.id,
        sm.movement_type,
        sm.quantity_change,
        sm.stock_before,
        sm.stock_after,
        sm.reference_type,
        sm.reference_id,
        sm.notes,
        sm.created_at,

        p.id AS product_id,
        p.sku,
        p.name AS product_name,
        p.unit,

        u.name AS created_by_name

      FROM stock_movements sm
      JOIN products p ON p.id = sm.product_id
      LEFT JOIN users u ON u.id = sm.created_by

      ORDER BY sm.created_at DESC
      LIMIT 5
    `);

    // 7. Ambil lima produk dengan stok terendah
    const lowStockResult = await pool.query(`
      SELECT
        id,
        sku,
        name,
        stock_quantity,
        minimum_stock,
        unit

      FROM products
      WHERE is_active = TRUE
        AND stock_quantity <= minimum_stock

      ORDER BY stock_quantity ASC, name ASC
      LIMIT 5
    `);

    // 8. Gabungkan seluruh hasil
    return NextResponse.json({
      message: "Dashboard data retrieved successfully",

      data: {
        inventory: inventoryResult.rows[0],
        total_categories: categoriesResult.rows[0].total_categories,
        total_suppliers: suppliersResult.rows[0].total_suppliers,
        activity: activityResult.rows[0],
        recent_movements: recentMovementsResult.rows,
        low_stock_products: lowStockResult.rows,
      },
    });

  } catch (error) {
    console.error("GET DASHBOARD ERROR:", error);

    return NextResponse.json(
      { message: "Internal server error" },
      { status: 500 }
    );
  }
}
