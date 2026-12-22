import { NextResponse } from "next/server";
import pool from "@/lib/db";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// PATCH /api/categories/[id]
export async function PATCH(request, { params }) {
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

    values.push(id);

    const result = await pool.query(
      `UPDATE categories
       SET ${fields.join(", ")}
       WHERE id = $${values.length}
       RETURNING id, name, description, is_active, created_at`,
      values
    );

    if (result.rows.length === 0) {
      return NextResponse.json(
        { success: false, message: "Kategori tidak ditemukan." },
        { status: 404 }
      );
    }

    return NextResponse.json({
      success: true,
      message: "Kategori berhasil diperbarui.",
      data: result.rows[0],
    });
  } catch (error) {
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
  }
}

// DELETE /api/categories/[id]
export async function DELETE(request, { params }) {
  try {
    const { id } = await params;

    if (!UUID_REGEX.test(id)) {
      return NextResponse.json(
        { success: false, message: "ID kategori tidak valid." },
        { status: 400 }
      );
    }

    const result = await pool.query(
      `UPDATE categories
       SET is_active = FALSE
       WHERE id = $1
         AND is_active = TRUE
       RETURNING id, name, description, is_active, created_at`,
      [id]
    );

    if (result.rows.length === 0) {
      return NextResponse.json(
        {
          success: false,
          message: "Kategori tidak ditemukan atau sudah nonaktif.",
        },
        { status: 404 }
      );
    }

    return NextResponse.json({
      success: true,
      message: "Kategori berhasil dinonaktifkan.",
      data: result.rows[0],
    });
  } catch (error) {
    console.error("DELETE categories error:", error);

    return NextResponse.json(
      {
        success: false,
        message: "Gagal menonaktifkan kategori.",
      },
      { status: 500 }
    );
  }
}