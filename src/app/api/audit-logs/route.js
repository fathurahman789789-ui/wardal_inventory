import { NextResponse } from "next/server";
import pool from "@/lib/db";
import { requireAdmin } from "@/lib/auth";
import {
  isValidDate,
  validateDateRange,
} from "@/lib/validation";

export async function GET(request) {
  try {
    // Audit Logs hanya dapat diakses oleh ADMIN.
    const auth = await requireAdmin();
    if (auth.error) return auth.error;

    const { searchParams } = new URL(request.url);

    // Pagination.
    const rawPage = Number(searchParams.get("page") || 1);
    const rawLimit = Number(searchParams.get("limit") || 10);

    if (
      !Number.isInteger(rawPage) ||
      !Number.isInteger(rawLimit) ||
      rawPage < 1 ||
      rawLimit < 1
    ) {
      return NextResponse.json(
        {
          success: false,
          message: "Parameter pagination tidak valid.",
        },
        { status: 400 }
      );
    }

    const page = rawPage;
    const limit = Math.min(100, rawLimit);
    const offset = (page - 1) * limit;

    // Filter.
    const search = searchParams.get("search")?.trim() || "";
    const action = searchParams.get("action")?.trim() || "";
    const tableName = searchParams.get("table_name")?.trim() || "";
    const startDate = searchParams.get("start_date");
    const endDate = searchParams.get("end_date");

    if (search.length > 100) {
      return NextResponse.json(
        {
          success: false,
          message: "Pencarian maksimal 100 karakter.",
        },
        { status: 400 }
      );
    }

    if (action.length > 50 || tableName.length > 100) {
      return NextResponse.json(
        {
          success: false,
          message: "Parameter filter terlalu panjang.",
        },
        { status: 400 }
      );
    }

    const dateError = validateDateRange(startDate, endDate);

    if (dateError) {
      return NextResponse.json(
        { success: false, message: dateError },
        { status: 400 }
      );
    }

    if (
      (startDate && !isValidDate(startDate)) ||
      (endDate && !isValidDate(endDate))
    ) {
      return NextResponse.json(
        {
          success: false,
          message: "Format tanggal harus YYYY-MM-DD.",
        },
        { status: 400 }
      );
    }

    if (startDate && endDate && startDate > endDate) {
      return NextResponse.json(
        {
          success: false,
          message: "Tanggal awal tidak boleh melebihi tanggal akhir.",
        },
        { status: 400 }
      );
    }

    const conditions = [];
    const values = [];

    if (search) {
      values.push(`%${search}%`);
      conditions.push(`(
        u.name ILIKE $${values.length}
        OR al.action ILIKE $${values.length}
        OR al.table_name ILIKE $${values.length}
        OR al.record_id::text ILIKE $${values.length}
      )`);
    }

    if (action) {
      values.push(action);
      conditions.push(`al.action = $${values.length}`);
    }

    if (tableName) {
      values.push(tableName);
      conditions.push(`al.table_name = $${values.length}`);
    }

    if (startDate) {
      values.push(startDate);
      conditions.push(
        `al.created_at >= $${values.length}::date`
      );
    }

    if (endDate) {
      values.push(endDate);
      conditions.push(
        `al.created_at < ($${values.length}::date + INTERVAL '1 day')`
      );
    }

    const whereClause = conditions.length
      ? `WHERE ${conditions.join(" AND ")}`
      : "";

    // Hitung total data.
    const countResult = await pool.query(
      `SELECT COUNT(*)::int AS total
       FROM audit_logs al
       LEFT JOIN users u ON u.id = al.user_id
       ${whereClause}`,
      values
    );

    const total = countResult.rows[0].total;

    // Ambil data audit.
    const dataResult = await pool.query(
      `SELECT
         al.id,
         al.user_id,
         COALESCE(
           u.name,
           'Pengguna tidak tersedia'
         ) AS user_name,
         u.email AS user_email,
         al.action,
         al.table_name,
         al.record_id,
         al.old_data,
         al.new_data,
         al.ip_address,
         al.user_agent,
         al.created_at
       FROM audit_logs al
       LEFT JOIN users u ON u.id = al.user_id
       ${whereClause}
       ORDER BY al.created_at DESC, al.id DESC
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
        total,
        total_pages: Math.ceil(total / limit),
      },
    });
  } catch (error) {
    console.error("GET audit logs error:", error);

    return NextResponse.json(
      {
        success: false,
        message: "Gagal mengambil data audit logs.",
      },
      { status: 500 }
    );
  }
}
