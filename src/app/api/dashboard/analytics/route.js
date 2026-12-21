import { NextResponse } from "next/server";
import pool from "@/lib/db";
import { requireAuth } from "@/lib/auth";

export async function GET() {
  try {
    const auth = await requireAuth();
    if (auth.error) return auth.error;

    // Ringkasan bulan berjalan: hanya transaksi yang sudah selesai/terkonfirmasi.
    const summaryResult = await pool.query(`
      SELECT
        (SELECT COUNT(*)::int FROM sales
          WHERE status = 'COMPLETED'
            AND sale_date >= date_trunc('month', CURRENT_DATE)
            AND sale_date < date_trunc('month', CURRENT_DATE) + INTERVAL '1 month'
        ) AS total_sales,
        (SELECT COALESCE(SUM(subtotal - discount), 0)::numeric FROM sales
          WHERE status = 'COMPLETED'
            AND sale_date >= date_trunc('month', CURRENT_DATE)
            AND sale_date < date_trunc('month', CURRENT_DATE) + INTERVAL '1 month'
        ) AS net_sales,
        (SELECT COALESCE(SUM(si.quantity * si.unit_cost), 0)::numeric
          FROM sale_items si JOIN sales s ON s.id = si.sale_id
          WHERE s.status = 'COMPLETED'
            AND s.sale_date >= date_trunc('month', CURRENT_DATE)
            AND s.sale_date < date_trunc('month', CURRENT_DATE) + INTERVAL '1 month'
        ) AS cost_of_goods,
        (SELECT COUNT(*)::int FROM purchases
          WHERE status IN ('ORDERED', 'PARTIALLY_RECEIVED', 'RECEIVED')
            AND purchase_date >= date_trunc('month', CURRENT_DATE)
            AND purchase_date < date_trunc('month', CURRENT_DATE) + INTERVAL '1 month'
        ) AS total_purchases,
        (SELECT COALESCE(SUM(total), 0)::numeric FROM purchases
          WHERE status IN ('ORDERED', 'PARTIALLY_RECEIVED', 'RECEIVED')
            AND purchase_date >= date_trunc('month', CURRENT_DATE)
            AND purchase_date < date_trunc('month', CURRENT_DATE) + INTERVAL '1 month'
        ) AS purchase_value
    `);

    // Deret 12 bulan agar bulan tanpa transaksi tetap muncul dengan nilai nol.
    const monthlyResult = await pool.query(`
      WITH months AS (
        SELECT generate_series(
          date_trunc('month', CURRENT_DATE) - INTERVAL '11 months',
          date_trunc('month', CURRENT_DATE),
          INTERVAL '1 month'
        )::date AS month_start
      ),
      sales_monthly AS (
        SELECT date_trunc('month', sale_date)::date AS month_start,
          SUM(subtotal - discount)::numeric AS sales_value,
          COUNT(*)::int AS sales_count
        FROM sales
        WHERE status = 'COMPLETED'
          AND sale_date >= date_trunc('month', CURRENT_DATE) - INTERVAL '11 months'
          AND sale_date < date_trunc('month', CURRENT_DATE) + INTERVAL '1 month'
        GROUP BY 1
      ),
      purchases_monthly AS (
        SELECT date_trunc('month', purchase_date)::date AS month_start,
          SUM(total)::numeric AS purchase_value,
          COUNT(*)::int AS purchase_count
        FROM purchases
        WHERE status IN ('ORDERED', 'PARTIALLY_RECEIVED', 'RECEIVED')
          AND purchase_date >= date_trunc('month', CURRENT_DATE) - INTERVAL '11 months'
          AND purchase_date < date_trunc('month', CURRENT_DATE) + INTERVAL '1 month'
        GROUP BY 1
      )
      SELECT
        TO_CHAR(m.month_start, 'YYYY-MM') AS month,
        TO_CHAR(m.month_start, 'Mon') AS month_label,
        COALESCE(s.sales_value, 0)::numeric AS sales_value,
        COALESCE(p.purchase_value, 0)::numeric AS purchase_value,
        COALESCE(s.sales_count, 0)::int AS sales_count,
        COALESCE(p.purchase_count, 0)::int AS purchase_count
      FROM months m
      LEFT JOIN sales_monthly s USING (month_start)
      LEFT JOIN purchases_monthly p USING (month_start)
      ORDER BY m.month_start
    `);

    const topProductsResult = await pool.query(`
      SELECT
        p.id AS product_id,
        p.name AS product_name,
        p.sku,
        COALESCE(SUM(si.quantity), 0)::int AS quantity_sold,
        COALESCE(SUM(si.quantity * si.unit_price), 0)::numeric AS gross_value
      FROM sale_items si
      JOIN sales s ON s.id = si.sale_id
      JOIN products p ON p.id = si.product_id
      WHERE s.status = 'COMPLETED'
        AND s.sale_date >= date_trunc('month', CURRENT_DATE) - INTERVAL '11 months'
        AND s.sale_date < date_trunc('month', CURRENT_DATE) + INTERVAL '1 month'
      GROUP BY p.id, p.name, p.sku
      ORDER BY quantity_sold DESC, gross_value DESC
      LIMIT 5
    `);

    const summary = summaryResult.rows[0];
    const netSales = Number(summary.net_sales || 0);
    const costOfGoods = Number(summary.cost_of_goods || 0);

    return NextResponse.json({
      success: true,
      data: {
        summary: {
          ...summary,
          gross_profit: netSales - costOfGoods,
        },
        monthly: monthlyResult.rows,
        top_products: topProductsResult.rows,
      },
    });
  } catch (error) {
    console.error("GET DASHBOARD ANALYTICS ERROR:", error);
    return NextResponse.json(
      { success: false, message: "Gagal mengambil data analytics." },
      { status: 500 }
    );
  }
}
