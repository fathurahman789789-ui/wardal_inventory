import { NextResponse } from "next/server";
import pool from "@/lib/db";
import { requireAuth } from "@/lib/auth";

const PURCHASE_STATUSES = [
  "ORDERED",
  "PARTIALLY_RECEIVED",
  "RECEIVED",
];

// Memastikan format tanggal benar dan tanggalnya valid.
function isValidDate(value) {
  if (
    typeof value !== "string" ||
    !/^\d{4}-\d{2}-\d{2}$/.test(value)
  ) {
    return false;
  }

  const date = new Date(`${value}T00:00:00.000Z`);

  return (
    !Number.isNaN(date.getTime()) &&
    date.toISOString().slice(0, 10) === value
  );
}

export async function GET(request) {
  try {
    const auth = await requireAuth();

    if (auth.error) {
      return auth.error;
    }

    const { searchParams } = new URL(request.url);

    const today = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Jakarta",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date());

    const startOfMonth = `${today.slice(0, 7)}-01`;

    const startDate =
      searchParams.get("start_date") || startOfMonth;

    const endDate =
      searchParams.get("end_date") || today;

    if (
      !isValidDate(startDate) ||
      !isValidDate(endDate)
    ) {
      return NextResponse.json(
        {
          success: false,
          message: "Format tanggal harus YYYY-MM-DD.",
        },
        { status: 400 }
      );
    }

    if (startDate > endDate) {
      return NextResponse.json(
        {
          success: false,
          message:
            "Tanggal mulai tidak boleh melewati tanggal akhir.",
        },
        { status: 400 }
      );
    }

    const values = [startDate, endDate];

    // Mengambil seluruh data laporan secara paralel.
    const [
      summaryResult,
      monthlyResult,
      topProductsResult,
      transactionsResult,
      categoryResult,
      supplierResult,
      stockResult,
    ] = await Promise.all([

      
      // RINGKASAN PENJUALAN DAN PEMBELIAN

      pool.query(
        `
        WITH sales_summary AS (
          SELECT
            COUNT(*)::int AS transaction_count,

            COALESCE(
              SUM(s.subtotal),
              0
            )::numeric AS subtotal,

            COALESCE(
              SUM(s.discount),
              0
            )::numeric AS discount,

            COALESCE(
              SUM(s.tax),
              0
            )::numeric AS tax,

            COALESCE(
              SUM(s.total),
              0
            )::numeric AS total,

            COALESCE(
              SUM(s.subtotal - s.discount),
              0
            )::numeric AS net_sales

          FROM sales s

          WHERE s.status = 'COMPLETED'
            AND s.sale_date BETWEEN $1::date AND $2::date
        ),

        sales_cost AS (
          SELECT
            COALESCE(
              SUM(si.quantity * si.unit_cost),
              0
            )::numeric AS cost_of_goods

          FROM sales s

          JOIN sale_items si
            ON si.sale_id = s.id

          WHERE s.status = 'COMPLETED'
            AND s.sale_date BETWEEN $1::date AND $2::date
        ),

        purchase_summary AS (
          SELECT
            COUNT(*)::int AS transaction_count,

            COALESCE(
              SUM(p.subtotal),
              0
            )::numeric AS subtotal,

            COALESCE(
              SUM(p.discount),
              0
            )::numeric AS discount,

            COALESCE(
              SUM(p.tax),
              0
            )::numeric AS tax,

            COALESCE(
              SUM(p.total),
              0
            )::numeric AS total

          FROM purchases p

          WHERE p.status = ANY($3::varchar[])
            AND p.purchase_date BETWEEN $1::date AND $2::date
        )

        SELECT
          ss.transaction_count AS sales_count,
          ss.subtotal AS sales_subtotal,
          ss.discount AS sales_discount,
          ss.tax AS sales_tax,
          ss.total AS sales_total,
          ss.net_sales,

          sc.cost_of_goods,

          (
            ss.net_sales - sc.cost_of_goods
          )::numeric AS gross_profit,

          ps.transaction_count AS purchases_count,
          ps.subtotal AS purchases_subtotal,
          ps.discount AS purchases_discount,
          ps.tax AS purchases_tax,
          ps.total AS purchases_total

        FROM sales_summary ss
        CROSS JOIN sales_cost sc
        CROSS JOIN purchase_summary ps
        `,
        [...values, PURCHASE_STATUSES]
      ),

      
      // GRAFIK PENJUALAN DAN PEMBELIAN BULANAN

      pool.query(
        `
        WITH monthly_sales AS (
          SELECT
            date_trunc('month', sale_date)::date AS month,

            COALESCE(
              SUM(subtotal - discount),
              0
            )::numeric AS amount

          FROM sales

          WHERE status = 'COMPLETED'
            AND sale_date BETWEEN $1::date AND $2::date

          GROUP BY 1
        ),

        monthly_purchases AS (
          SELECT
            date_trunc('month', purchase_date)::date AS month,

            COALESCE(
              SUM(total),
              0
            )::numeric AS amount

          FROM purchases

          WHERE status = ANY($3::varchar[])
            AND purchase_date BETWEEN $1::date AND $2::date

          GROUP BY 1
        ),

        months AS (
          SELECT generate_series(
            date_trunc('month', $1::date),
            date_trunc('month', $2::date),
            interval '1 month'
          )::date AS month
        )

        SELECT
          to_char(m.month, 'YYYY-MM') AS month,

          COALESCE(
            ms.amount,
            0
          )::numeric AS sales,

          COALESCE(
            mp.amount,
            0
          )::numeric AS purchases

        FROM months m

        LEFT JOIN monthly_sales ms
          ON ms.month = m.month

        LEFT JOIN monthly_purchases mp
          ON mp.month = m.month

        ORDER BY m.month
        `,
        [...values, PURCHASE_STATUSES]
      ),

      
      // 10 PRODUK TERLARIS
      
      pool.query(
        `
        SELECT
          p.id AS product_id,
          p.sku,
          p.name AS product_name,

          COALESCE(
            SUM(si.quantity),
            0
          )::int AS quantity_sold,

          COALESCE(
            SUM(si.quantity * si.unit_price),
            0
          )::numeric AS sales_value,

          COALESCE(
            SUM(si.quantity * si.unit_cost),
            0
          )::numeric AS cost_value,

          COALESCE(
            SUM(
              si.quantity * (
                si.unit_price - si.unit_cost
              )
            ),
            0
          )::numeric AS gross_profit

        FROM sales s

        JOIN sale_items si
          ON si.sale_id = s.id

        JOIN products p
          ON p.id = si.product_id

        WHERE s.status = 'COMPLETED'
          AND s.sale_date BETWEEN $1::date AND $2::date

        GROUP BY p.id, p.sku, p.name

        ORDER BY
          quantity_sold DESC,
          sales_value DESC

        LIMIT 10
        `,
        values
      ),

      
      // 20 TRANSAKSI TERBARU
      
      pool.query(
        `
        SELECT *
        FROM (

          SELECT
            s.id,
            s.sale_number AS reference_number,
            'SALE' AS transaction_type,
            s.sale_date AS transaction_date,
            s.total,
            s.status,
            s.customer_name AS counterparty

          FROM sales s

          WHERE s.status = 'COMPLETED'
            AND s.sale_date BETWEEN $1::date AND $2::date

          UNION ALL

          SELECT
            p.id,
            p.purchase_number AS reference_number,
            'PURCHASE' AS transaction_type,
            p.purchase_date AS transaction_date,
            p.total,
            p.status,
            sp.name AS counterparty

          FROM purchases p

          JOIN suppliers sp
            ON sp.id = p.supplier_id

          WHERE p.status = ANY($3::varchar[])
            AND p.purchase_date BETWEEN $1::date AND $2::date

        ) transactions

        ORDER BY
          transaction_date DESC,
          reference_number DESC

        LIMIT 20
        `,
        [...values, PURCHASE_STATUSES]
      ),

      pool.query(
      `SELECT
        c.id AS category_id,
        c.name AS category_name,
        COALESCE(SUM(si.quantity), 0)::int AS quantity_sold,
        COALESCE(SUM(si.quantity * si.unit_price), 0)::numeric AS sales_value,
        COALESCE(SUM(si.quantity * si.unit_cost), 0)::numeric AS cost_value,
        COALESCE(
          SUM(si.quantity * (si.unit_price - si.unit_cost)), 0
        )::numeric AS gross_profit
      FROM sales s
      JOIN sale_items si ON si.sale_id = s.id
      JOIN products p ON p.id = si.product_id
      JOIN categories c ON c.id = p.category_id
      WHERE s.status = 'COMPLETED'
        AND s.sale_date BETWEEN $1::date AND $2::date
      GROUP BY c.id, c.name
      ORDER BY sales_value DESC`,
      values
      ),

      pool.query(
        `SELECT
          sp.id AS supplier_id,
          sp.name AS supplier_name,
          COUNT(DISTINCT p.id)::int AS purchases_count,
          COALESCE(SUM(p.total), 0)::numeric AS purchases_value,
          COALESCE(SUM(pi.quantity), 0)::int AS items_ordered
        FROM purchases p
        JOIN suppliers sp ON sp.id = p.supplier_id
        LEFT JOIN purchase_items pi ON pi.purchase_id = p.id
        WHERE p.status = ANY($3::varchar[])
          AND p.purchase_date BETWEEN $1::date AND $2::date
        GROUP BY sp.id, sp.name
        ORDER BY purchases_value DESC`,
        [...values, PURCHASE_STATUSES]
      ),

      pool.query(
        `SELECT
          COUNT(*) FILTER (WHERE is_active = TRUE)::int AS total_products,
          COALESCE(
            SUM(stock_quantity) FILTER (WHERE is_active = TRUE), 0
          )::int AS total_stock_units,
          COALESCE(
            SUM(stock_quantity * purchase_price)
              FILTER (WHERE is_active = TRUE), 0
          )::numeric AS inventory_value,
          COUNT(*) FILTER (
            WHERE is_active = TRUE
              AND stock_quantity > 0
              AND stock_quantity <= minimum_stock
          )::int AS low_stock_count,
          COUNT(*) FILTER (
            WHERE is_active = TRUE
              AND stock_quantity = 0
          )::int AS out_of_stock_count
        FROM products`
      ),

      pool.query(
        `SELECT
          COUNT(*) FILTER (WHERE is_active = TRUE)::int AS total_products,
          COALESCE(
            SUM(stock_quantity) FILTER (WHERE is_active = TRUE), 0
          )::int AS total_stock_units,
          COALESCE(
            SUM(stock_quantity * purchase_price)
              FILTER (WHERE is_active = TRUE), 0
          )::numeric AS inventory_value,
          COUNT(*) FILTER (
            WHERE is_active = TRUE
              AND stock_quantity > 0
              AND stock_quantity <= minimum_stock
          )::int AS low_stock_count,
          COUNT(*) FILTER (
            WHERE is_active = TRUE
              AND stock_quantity = 0
          )::int AS out_of_stock_count
        FROM products`
      ),
    ]);

    // Mengirim hasil laporan ke frontend.
    return NextResponse.json({
      success: true,

      data: {
        period: {
          start_date: startDate,
          end_date: endDate,
        },

        summary: summaryResult.rows[0],

        monthly: monthlyResult.rows,

        top_products: topProductsResult.rows,

        recent_transactions: transactionsResult.rows,
        categories: categoryResult.rows,
        supplier_performance: supplierResult.rows,
        stock_summary: stockResult.rows[0],
      },
    });

  } catch (error) {
    console.error("GET reports error:", error);

    return NextResponse.json(
      {
        success: false,
        message: "Gagal mengambil laporan.",
      },
      { status: 500 }
    );
  }
}
