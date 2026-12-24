import pool from "@/lib/db";
import bcrypt from "bcryptjs";
import { requireAdmin } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit-logs";
import {
  isValidUUID,
  fail,
  readJsonObject,
  validateProfile,
  validatePassword,
} from "@/lib/validation";

export const runtime = "nodejs";

const USER_COLUMNS = "id, name, email, role, is_active, created_at, updated_at";

const ADMIN_GUARD_LOCK = 7142026;

async function countActiveAdmins(client) {
  const result = await client.query(
    "SELECT COUNT(*)::int AS total FROM users WHERE role = 'ADMIN' AND is_active = TRUE"
  );
  return result.rows[0].total;
}

// Memulai transaksi, mengambil kunci, lalu mengunci baris target (aktif maupun nonaktif).
async function beginAndLockTarget(client, id) {
  await client.query("BEGIN");
  await client.query("SELECT pg_advisory_xact_lock($1)", [ADMIN_GUARD_LOCK]);
  const result = await client.query(
    `SELECT ${USER_COLUMNS} FROM users WHERE id = $1 FOR UPDATE`,
    [id]
  );
  return result.rows[0] || null;
}

// Mengaktifkan atau menonaktifkan pengguna. Mengembalikan { response } jika ditolak.
async function applyStatusChange(client, { target, isActive, auth, request }) {
  if (target.id === auth.session.id && !isActive) {
    return { response: fail("Kamu tidak dapat menonaktifkan akun sendiri.", 403) };
  }

  if (target.is_active === isActive) {
    return {
      response: fail(isActive ? "Pengguna sudah aktif." : "Pengguna sudah nonaktif.", 409),
    };
  }

  if (!isActive && target.role === "ADMIN" && (await countActiveAdmins(client)) <= 1) {
    return {
      response: fail(
        "Admin terakhir tidak dapat dinonaktifkan. Aktifkan admin lain terlebih dahulu.",
        409
      ),
    };
  }

  // token_version dinaikkan agar sesi yang masih aktif langsung tidak berlaku.
  const result = await client.query(
    `UPDATE users
     SET is_active = $2,
         token_version = token_version + 1,
         updated_at = CURRENT_TIMESTAMP
     WHERE id = $1
     RETURNING ${USER_COLUMNS}`,
    [target.id, isActive]
  );
  const updated = result.rows[0];

  await writeAuditLog(client, {
    userId: auth.session.id,
    action: isActive ? "ACTIVATE" : "DEACTIVATE",
    tableName: "users",
    recordId: target.id,
    oldData: target,
    newData: updated,
    request,
  });

  return {
    updated,
    message: isActive
      ? "Pengguna berhasil diaktifkan."
      : "Pengguna berhasil dinonaktifkan.",
  };
}

// PATCH /api/users/:id
// - { is_active: true|false }                 -> aktifkan / nonaktifkan
// - { name, email, role, password? }          -> ubah data pengguna
export async function PATCH(request, { params }) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  let client;
  let transactionStarted = false;

  try {
    const { id } = await params;
    if (!isValidUUID(id)) return fail("ID pengguna tidak valid.", 400);

    const body = await readJsonObject(request);
    if (!body) return fail("Body permintaan tidak valid.", 400);

    const isStatusChange = Object.hasOwn(body, "is_active");

    let name, email, role, passwordHash = null;

    if (isStatusChange) {
      if (typeof body.is_active !== "boolean") {
        return fail("is_active harus berupa true atau false.", 400);
      }
      if (Object.keys(body).some((key) => key !== "is_active")) {
        return fail("Perubahan status tidak boleh digabung dengan data lain.", 400);
      }
    } else {
      name = typeof body.name === "string" ? body.name.trim() : "";
      email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
      role = body.role;

      if (!name || !email || !role) {
        return fail("Nama, email, dan role wajib diisi.", 400);
      }

      const invalid =
        validateProfile({ name, email, role }) ||
        (body.password !== undefined
          ? validatePassword(body.password, "Password baru")
          : null);
      if (invalid) return fail(invalid, 400);

      // Hash di luar transaksi agar kunci tidak ditahan selama proses bcrypt.
      if (body.password !== undefined) {
        passwordHash = await bcrypt.hash(body.password, 12);
      }
    }

    client = await pool.connect();
    const target = await beginAndLockTarget(client, id);
    transactionStarted = true;

    if (!target) {
      await client.query("ROLLBACK");
      transactionStarted = false;
      return fail("Pengguna tidak ditemukan.", 404);
    }

    let updated;
    let message;

    if (isStatusChange) {
      const outcome = await applyStatusChange(client, {
        target,
        isActive: body.is_active,
        auth,
        request,
      });

      if (outcome.response) {
        await client.query("ROLLBACK");
        transactionStarted = false;
        return outcome.response;
      }

      updated = outcome.updated;
      message = outcome.message;
    } else {
      const roleChanged = target.role !== role;

      if (roleChanged && target.id === auth.session.id) {
        await client.query("ROLLBACK");
        transactionStarted = false;
        return fail("Kamu tidak dapat mengubah role akun sendiri.", 403);
      }

      if (
        roleChanged &&
        target.is_active &&
        target.role === "ADMIN" &&
        (await countActiveAdmins(client)) <= 1
      ) {
        await client.query("ROLLBACK");
        transactionStarted = false;
        return fail(
          "Role admin terakhir tidak dapat diubah. Aktifkan admin lain terlebih dahulu.",
          409
        );
      }

      // Ganti password atau role membatalkan sesi lama agar hak akses lama tidak tersisa.
      const revokeSessions = passwordHash !== null || roleChanged;

      const result = await client.query(
        `UPDATE users
         SET name = $1,
             email = $2,
             role = $3,
             password_hash = COALESCE($4, password_hash),
             token_version = token_version + CASE WHEN $6::boolean THEN 1 ELSE 0 END,
             updated_at = CURRENT_TIMESTAMP
         WHERE id = $5
         RETURNING ${USER_COLUMNS}`,
        [name, email, role, passwordHash, id, revokeSessions]
      );
      updated = result.rows[0];
      message = "Pengguna berhasil diperbarui.";

      // Password dan password_hash tidak dicatat.
      await writeAuditLog(client, {
        userId: auth.session.id,
        action: "UPDATE",
        tableName: "users",
        recordId: id,
        oldData: target,
        newData: updated,
        request,
      });
    }

    await client.query("COMMIT");
    transactionStarted = false;

    return Response.json({ success: true, message, data: updated });
  } catch (error) {
    if (transactionStarted) {
      await client.query("ROLLBACK").catch(() => {});
    }

    if (error.code === "23505") return fail("Email sudah digunakan.", 409);

    console.error("PATCH /api/users/[id]:", error);
    return fail("Gagal memperbarui pengguna.", 500);
  } finally {
    client?.release();
  }
}

// DELETE /api/users/:id -> menonaktifkan pengguna (tidak menghapus data)
export async function DELETE(request, { params }) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  let client;
  let transactionStarted = false;

  try {
    const { id } = await params;
    if (!isValidUUID(id)) return fail("ID pengguna tidak valid.", 400);

    client = await pool.connect();
    const target = await beginAndLockTarget(client, id);
    transactionStarted = true;

    if (!target) {
      await client.query("ROLLBACK");
      transactionStarted = false;
      return fail("Pengguna tidak ditemukan.", 404);
    }

    const outcome = await applyStatusChange(client, {
      target,
      isActive: false,
      auth,
      request,
    });

    if (outcome.response) {
      await client.query("ROLLBACK");
      transactionStarted = false;
      return outcome.response;
    }

    await client.query("COMMIT");
    transactionStarted = false;

    return Response.json({
      success: true,
      message: outcome.message,
      data: outcome.updated,
    });
  } catch (error) {
    if (transactionStarted) {
      await client.query("ROLLBACK").catch(() => {});
    }

    console.error("DELETE /api/users/[id]:", error);
    return fail("Gagal menonaktifkan pengguna.", 500);
  } finally {
    client?.release();
  }
}
