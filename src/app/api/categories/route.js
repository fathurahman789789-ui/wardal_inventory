
import { NextResponse } from "next/server";
import pool from "@/lib/db";
import { requireAuth } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit-logs";

// GET /api/categories?status=active|inactive|all
export async function GET(request) {
  try {
    const auth = await requireAuth();
    if (auth.error) return auth.error;

    const { searchParams } = new URL(request.url);
    const status = searchParams.get("status") || "active";

    let condition = "";

    if (status === "active") {
      condition = "WHERE is_active = TRUE";
    } else if (status === "inactive") {
      condition = "WHERE is_active = FALSE";
    } else if (status !== "all") {
      return NextResponse.json(
        {
          success: false,
          message: "Status harus active, inactive, atau all.",
        },
        { status: 400 }
      );
    }

    const result = await pool.query(`
      SELECT id, name, description, is_active, created_at
      FROM categories
      ${condition}
      ORDER BY name ASC
    `);

    return NextResponse.json({
      success: true,
      data: result.rows,
    });
  } catch (error) {
    console.error("GET categories error:", error);

    return NextResponse.json(
      {
        success: false,
        message: "Gagal mengambil data kategori.",
      },
      { status: 500 }
    );
  }
}

// POST /api/categories
export async function POST(request) {
  const auth = await requireAuth();
  if (auth.error) return auth.error;

  const client = await pool.connect();

  try {
    const body = await request.json();
    const name = typeof body.name === "string" ? body.name.trim() : "";
    const description =
      typeof body.description === "string"
        ? body.description.trim() || null
        : null;

    if (!name) {
      return NextResponse.json(
        { success: false, message: "Nama kategori wajib diisi." },
        { status: 400 }
      );
    }

    if (name.length > 100) {
      return NextResponse.json(
        {
          success: false,
          message: "Nama kategori maksimal 100 karakter.",
        },
        { status: 400 }
      );
    }

    await client.query("BEGIN");

    const existing = await client.query(
      `SELECT id, name, description, is_active, created_at
       FROM categories
       WHERE name = $1
       FOR UPDATE`,
      [name]
    );

    if (existing.rows.length > 0) {
      const category = existing.rows[0];

      if (category.is_active) {
        await client.query("ROLLBACK");

        return NextResponse.json(
          {
            success: false,
            message: "Kategori dengan nama tersebut sudah tersedia.",
          },
          { status: 409 }
        );
      }

      const reactivated = await client.query(
        `UPDATE categories
         SET is_active = TRUE,
             description = $1
         WHERE id = $2
         RETURNING id, name, description, is_active, created_at`,
        [description, category.id]
      );

      await writeAuditLog(client, {
        userId: auth.session.id,
        action: "ACTIVATE",
        tableName: "categories",
        recordId: category.id,
        oldData: category,
        newData: reactivated.rows[0],
        request,
      });

      await client.query("COMMIT");

      return NextResponse.json(
        {
          success: true,
          message: "Kategori lama berhasil diaktifkan kembali.",
          data: reactivated.rows[0],
        },
        { status: 200 }
      );
    }

    const result = await client.query(
      `INSERT INTO categories (name, description)
       VALUES ($1, $2)
       RETURNING id, name, description, is_active, created_at`,
      [name, description]
    );

    const newCategory = result.rows[0];

    await writeAuditLog(client, {
      userId: auth.session.id,
      action: "CREATE",
      tableName: "categories",
      recordId: newCategory.id,
      oldData: null,
      newData: newCategory,
      request,
    });

    await client.query("COMMIT");

    return NextResponse.json(
      {
        success: true,
        message: "Kategori berhasil ditambahkan.",
        data: newCategory,
      },
      { status: 201 }
    );
  } catch (error) {
    try {
      await client.query("ROLLBACK");
    } catch (rollbackError) {
      console.error("POST categories rollback error:", rollbackError);
    }

    console.error("POST categories error:", error);

    if (error.code === "23505") {
      return NextResponse.json(
        {
          success: false,
          message: "Nama kategori sudah digunakan.",
        },
        { status: 409 }
      );
    }

    return NextResponse.json(
      {
        success: false,
        message: "Gagal menambahkan kategori.",
      },
      { status: 500 }
    );
  } finally {
    client.release();
  }
}
