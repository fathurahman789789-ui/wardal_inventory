
import pool from "@/lib/db";
import bcrypt from "bcryptjs";
import { requireAdmin } from "@/lib/auth";
import { isValidUUID } from "@/lib/validation";

export const runtime = "nodejs";

const jsonError = (message, status = 400) =>
  Response.json({ success: false, message }, { status });

export async function PATCH(request, { params }) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  let client;

  try {
    const { id } = await params;

    if (!isValidUUID(id)) {
      return jsonError("ID pengguna tidak valid.");
    }

    const body = await request.json();

    client = await pool.connect();
    await client.query("BEGIN");

    // Serialisasi perubahan yang dapat memengaruhi admin aktif.
    await client.query(
      "SELECT pg_advisory_xact_lock($1)",
      [7142026]
    );

    const targetResult = await client.query(
      `SELECT id, name, email, role, is_active
       FROM users
       WHERE id = $1
       FOR UPDATE`,
      [id]
    );

    if (!targetResult.rowCount) {
      await client.query("ROLLBACK");
      return jsonError("Pengguna tidak ditemukan.", 404);
    }

    const target = targetResult.rows[0];

    // MODE 1: Ubah status akun.
    if (Object.hasOwn(body, "is_active")) {
      if (typeof body.is_active !== "boolean") {
        await client.query("ROLLBACK");
        return jsonError("Status akun harus berupa boolean.");
      }

      if (id === auth.session.id && !body.is_active) {
        await client.query("ROLLBACK");
        return jsonError(
          "Kamu tidak dapat menonaktifkan akun sendiri.",
          403
        );
      }

      if (
        target.role === "ADMIN" &&
        target.is_active &&
        !body.is_active
      ) {
        const countResult = await client.query(
          `SELECT COUNT(*)::int AS total
           FROM users
           WHERE role = 'ADMIN'
           AND is_active = TRUE`
        );

        if (countResult.rows[0].total <= 1) {
          await client.query("ROLLBACK");
          return jsonError(
            "Admin terakhir tidak dapat dinonaktifkan.",
            409
          );
        }
      }

      const result = await client.query(
        `UPDATE users
         SET
           is_active = $1,
           token_version = token_version +
             CASE WHEN $1 = FALSE THEN 1 ELSE 0 END,
           updated_at = CURRENT_TIMESTAMP
         WHERE id = $2
         RETURNING
           id, name, email, role, is_active, updated_at`,
        [body.is_active, id]
      );

      await client.query("COMMIT");

      return Response.json({
        success: true,
        message: body.is_active
          ? "Pengguna berhasil diaktifkan."
          : "Pengguna berhasil dinonaktifkan.",
        data: result.rows[0],
      });
    }

    // MODE 2: Ubah profil pengguna.
    if (!target.is_active) {
      await client.query("ROLLBACK");
      return jsonError(
        "Aktifkan akun terlebih dahulu sebelum mengubah profil.",
        409
      );
    }

    const name =
      typeof body.name === "string" ? body.name.trim() : "";

    const email =
      typeof body.email === "string"
        ? body.email.trim().toLowerCase()
        : "";

    const role = body.role;
    const password = body.password;

    if (!name || !email || !role) {
      await client.query("ROLLBACK");
      return jsonError("Nama, email, dan role wajib diisi.");
    }

    if (name.length > 120 || email.length > 255) {
      await client.query("ROLLBACK");
      return jsonError("Panjang nama atau email melebihi batas.");
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      await client.query("ROLLBACK");
      return jsonError("Format email tidak valid.");
    }

    if (!["ADMIN", "STAFF"].includes(role)) {
      await client.query("ROLLBACK");
      return jsonError("Role harus ADMIN atau STAFF.");
    }

    if (
      password !== undefined &&
      (typeof password !== "string" || password.length < 12)
    ) {
      await client.query("ROLLBACK");
      return jsonError("Password baru minimal 12 karakter.");
    }

    if (id === auth.session.id && target.role !== role) {
      await client.query("ROLLBACK");
      return jsonError(
        "Kamu tidak dapat mengubah role akun sendiri.",
        403
      );
    }

    if (target.role === "ADMIN" && role !== "ADMIN") {
      const countResult = await client.query(
        `SELECT COUNT(*)::int AS total
         FROM users
         WHERE role = 'ADMIN'
         AND is_active = TRUE`
      );

      if (countResult.rows[0].total <= 1) {
        await client.query("ROLLBACK");
        return jsonError(
          "Admin terakhir tidak dapat diubah menjadi Staff.",
          409
        );
      }
    }

    const passwordHash =
      password !== undefined
        ? await bcrypt.hash(password, 12)
        : null;

    const result = await client.query(
      `UPDATE users
       SET
         name = $1,
         email = $2,
         role = $3,
         password_hash = COALESCE($4, password_hash),
         token_version = token_version +
           CASE WHEN $4::text IS NOT NULL THEN 1 ELSE 0 END,
         updated_at = CURRENT_TIMESTAMP
       WHERE id = $5
       RETURNING
         id, name, email, role, is_active, updated_at`,
      [name, email, role, passwordHash, id]
    );

    await client.query("COMMIT");

    return Response.json({
      success: true,
      message: "Pengguna berhasil diperbarui.",
      data: result.rows[0],
    });
  } catch (error) {
    if (client) {
      await client.query("ROLLBACK").catch(() => {});
    }

    if (error.code === "23505") {
      return jsonError("Email sudah digunakan.", 409);
    }

    console.error("PATCH /api/users/[id]:", error);

    return jsonError("Gagal memperbarui pengguna.", 500);
  } finally {
    client?.release();
  }
}

export async function DELETE(request, { params }) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  let client;

  try {
    const { id } = await params;

    if (!isValidUUID(id)) {
      return jsonError("ID pengguna tidak valid.");
    }

    if (id === auth.session.id) {
      return jsonError(
        "Kamu tidak dapat menonaktifkan akun sendiri.",
        403
      );
    }

    client = await pool.connect();
    await client.query("BEGIN");

    await client.query(
      "SELECT pg_advisory_xact_lock($1)",
      [7142026]
    );

    const targetResult = await client.query(
      `SELECT id, role, is_active
       FROM users
       WHERE id = $1
       FOR UPDATE`,
      [id]
    );

    if (!targetResult.rowCount) {
      await client.query("ROLLBACK");
      return jsonError("Pengguna tidak ditemukan.", 404);
    }

    const target = targetResult.rows[0];

    if (!target.is_active) {
      await client.query("ROLLBACK");
      return jsonError("Akun pengguna sudah nonaktif.", 409);
    }

    if (target.role === "ADMIN") {
      const countResult = await client.query(
        `SELECT COUNT(*)::int AS total
         FROM users
         WHERE role = 'ADMIN'
         AND is_active = TRUE`
      );

      if (countResult.rows[0].total <= 1) {
        await client.query("ROLLBACK");
        return jsonError(
          "Admin terakhir tidak dapat dinonaktifkan.",
          409
        );
      }
    }

    const result = await client.query(
      `UPDATE users
       SET
         is_active = FALSE,
         token_version = token_version + 1,
         updated_at = CURRENT_TIMESTAMP
       WHERE id = $1
       RETURNING id, name, email, role, is_active`,
      [id]
    );

    await client.query("COMMIT");

    return Response.json({
      success: true,
      message: "Pengguna berhasil dinonaktifkan.",
      data: result.rows[0],
    });
  } catch (error) {
    if (client) {
      await client.query("ROLLBACK").catch(() => {});
    }

    console.error("DELETE /api/users/[id]:", error);

    return jsonError("Gagal menonaktifkan pengguna.", 500);
  } finally {
    client?.release();
  }
}
