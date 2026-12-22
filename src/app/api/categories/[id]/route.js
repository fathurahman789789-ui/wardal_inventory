import { NextResponse } from "next/server";
import pool from "@/lib/db";
import { requireAuth } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit-logs";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// PATCH /api/categories/[id]
export async function PATCH(request, { params }) {
  const auth = await requireAuth();
  if (auth.error) return auth.error;

  const client = await pool.connect();
  let transactionStarted = false;

  try {
    const { id } = await params;

    if (!UUID_REGEX.test(id)) {
      return NextResponse.json(
        { success: false, message: "ID kategori tidak valid." },
        { status: 400 }
      );
    }

    const body = await request.json();

    const fields = [];
    const values = [];

    if (Object.hasOwn(body, "name")) {
      if (typeof body.name !== "string" || !body.name.trim()) {
        return NextResponse.json(
          { success: false, message: "Nama kategori wajib diisi." },
          { status: 400 }
        );
      }

      const name = body.name.trim();

      if (name.length > 100) {
        return NextResponse.json(
          {
            success: false,
            message: "Nama kategori maksimal 100 karakter.",
          },
          { status: 400 }
        );
      }

      values.push(name);
      fields.push(`name = $${values.length}`);
    }

    if (Object.hasOwn(body, "description")) {
      if (
        body.description !== null &&
        typeof body.description !== "string"
      ) {
        return NextResponse.json(
          {
            success: false,
            message: "Deskripsi kategori tidak valid.",
          },
          { status: 400 }
        );
      }

      values.push(
        typeof body.description === "string"
          ? body.description.trim() || null
          : null
      );

      fields.push(`description = $${values.length}`);
    }

    if (Object.hasOwn(body, "is_active")) {
      if (typeof body.is_active !== "boolean") {
        return NextResponse.json(
          {
            success: false,
            message: "Status kategori harus berupa boolean.",
          },
          { status: 400 }
        );
      }

      values.push(body.is_active);
      fields.push(`is_active = $${values.length}`);
    }

    if (fields.length === 0) {
      return NextResponse.json(
        {
          success: false,
          message: "Tidak ada data yang diperbarui.",
        },
        { status: 400 }
      );
    }

    await client.query("BEGIN");
    transactionStarted = true;

    // Ambil data lama dan kunci baris selama transaksi.
    const oldResult = await client.query(
      `SELECT id, name, description, is_active, created_at
       FROM categories
       WHERE id = $1
       FOR UPDATE`,
      [id]
    );

    if (oldResult.rows.length === 0) {
      await client.query("ROLLBACK");
      transactionStarted = false;

      return NextResponse.json(
        { success: false, message: "Kategori tidak ditemukan." },
        { status: 404 }
      );
    }

    const oldCategory = oldResult.rows[0];

    values.push(id);

    const result = await client.query(
      `UPDATE categories
       SET ${fields.join(", ")}
       WHERE id = $${values.length}
       RETURNING id, name, description, is_active, created_at`,
      values
    );

    const newCategory = result.rows[0];

    let action = "UPDATE";

    if (oldCategory.is_active && !newCategory.is_active) {
      action = "DEACTIVATE";
    } else if (!oldCategory.is_active && newCategory.is_active) {
      action = "ACTIVATE";
    }

    await writeAuditLog(client, {
      userId: auth.session.id,
      action,
      tableName: "categories",
      recordId: id,
      oldData: oldCategory,
      newData: newCategory,
      request,
    });

    await client.query("COMMIT");
    transactionStarted = false;

    return NextResponse.json({
      success: true,
      message: "Kategori berhasil diperbarui.",
      data: newCategory,
    });
  } catch (error) {
    if (transactionStarted) {
      try {
        await client.query("ROLLBACK");
      } catch (rollbackError) {
        console.error("PATCH categories rollback error:", rollbackError);
      }
    }

    console.error("PATCH categories error:", error);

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
        message: "Gagal memperbarui kategori.",
      },
      { status: 500 }
    );
  } finally {
    client.release();
  }
}

// DELETE /api/categories/[id]
export async function DELETE(request, { params }) {
  const auth = await requireAuth();
  if (auth.error) return auth.error;

  const client = await pool.connect();
  let transactionStarted = false;

  try {
    const { id } = await params;

    if (!UUID_REGEX.test(id)) {
      return NextResponse.json(
        { success: false, message: "ID kategori tidak valid." },
        { status: 400 }
      );
    }

    await client.query("BEGIN");
    transactionStarted = true;

    const oldResult = await client.query(
      `SELECT id, name, description, is_active, created_at
       FROM categories
       WHERE id = $1
       FOR UPDATE`,
      [id]
    );

    if (
      oldResult.rows.length === 0 ||
      !oldResult.rows[0].is_active
    ) {
      await client.query("ROLLBACK");
      transactionStarted = false;

      return NextResponse.json(
        {
          success: false,
          message: "Kategori tidak ditemukan atau sudah nonaktif.",
        },
        { status: 404 }
      );
    }

    const oldCategory = oldResult.rows[0];

    const result = await client.query(
      `UPDATE categories
       SET is_active = FALSE
       WHERE id = $1
       RETURNING id, name, description, is_active, created_at`,
      [id]
    );

    const newCategory = result.rows[0];

    await writeAuditLog(client, {
      userId: auth.session.id,
      action: "DEACTIVATE",
      tableName: "categories",
      recordId: id,
      oldData: oldCategory,
      newData: newCategory,
      request,
    });

    await client.query("COMMIT");
    transactionStarted = false;

    return NextResponse.json({
      success: true,
      message: "Kategori berhasil dinonaktifkan.",
      data: newCategory,
    });
  } catch (error) {
    if (transactionStarted) {
      try {
        await client.query("ROLLBACK");
      } catch (rollbackError) {
        console.error("DELETE categories rollback error:", rollbackError);
      }
    }

    console.error("DELETE categories error:", error);

    return NextResponse.json(
      {
        success: false,
        message: "Gagal menonaktifkan kategori.",
      },
      { status: 500 }
    );
  } finally {
    client.release();
  }
}
