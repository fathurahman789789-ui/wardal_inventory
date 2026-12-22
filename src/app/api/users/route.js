import pool from "@/lib/db";
import bcrypt from "bcryptjs";
import { requireAdmin } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit-logs";

export const runtime = "nodejs";

const jsonError = (message, status = 400) =>
  Response.json({ success: false, message }, { status });

// GET /api/users
export async function GET(request) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  try {
    const { searchParams } = new URL(request.url);

    const search = searchParams.get("search")?.trim() || "";
    const page = Math.max(1, Number(searchParams.get("page") || 1));
    const limit = Math.min(
      100,
      Math.max(1, Number(searchParams.get("limit") || 20))
    );

    if (search.length > 100) {
      return jsonError("Pencarian maksimal 100 karakter.");
    }

    if (!Number.isInteger(page) || !Number.isInteger(limit)) {
      return jsonError("Parameter pagination tidak valid.");
    }

    const offset = (page - 1) * limit;
    const values = [];
    let whereClause = "";

    if (search) {
      values.push(`%${search}%`);
      whereClause = `
        WHERE name ILIKE $1
        OR email ILIKE $1
      `;
    }

    const countResult = await pool.query(
      `SELECT COUNT(*)::int AS total
       FROM users
       ${whereClause}`,
      values
    );

    const dataValues = [...values, limit, offset];

    const result = await pool.query(
      `SELECT
        id,
        name,
        email,
        role,
        is_active,
        created_at,
        updated_at
       FROM users
       ${whereClause}
       ORDER BY created_at DESC, id DESC
       LIMIT $${values.length + 1}
       OFFSET $${values.length + 2}`,
      dataValues
    );

    const total = countResult.rows[0].total;

    return Response.json({
      success: true,
      data: result.rows,
      pagination: {
        page,
        limit,
        total,
        total_pages: Math.ceil(total / limit),
      },
    });
  } catch (error) {
    console.error("GET /api/users:", error);
    return jsonError("Gagal mengambil data pengguna.", 500);
  }
}

// POST /api/users
export async function POST(request) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  const client = await pool.connect();
  let transactionStarted = false;

  try {
    const body = await request.json();

    const name =
      typeof body.name === "string" ? body.name.trim() : "";

    const email =
      typeof body.email === "string"
        ? body.email.trim().toLowerCase()
        : "";

    const password =
      typeof body.password === "string" ? body.password : "";

    const role = body.role;

    if (!name || !email || !password || !role) {
      return jsonError("Semua field wajib diisi.");
    }

    if (name.length > 120 || email.length > 255) {
      return jsonError("Panjang nama atau email melebihi batas.");
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return jsonError("Format email tidak valid.");
    }

    if (password.length < 12) {
      return jsonError("Password minimal 12 karakter.");
    }

    if (!["ADMIN", "STAFF"].includes(role)) {
      return jsonError("Role harus ADMIN atau STAFF.");
    }

    const passwordHash = await bcrypt.hash(password, 12);

    await client.query("BEGIN");
    transactionStarted = true;

    const result = await client.query(
      `INSERT INTO users (
        name,
        email,
        password_hash,
        role
      )
      VALUES ($1, $2, $3, $4)
      RETURNING
        id,
        name,
        email,
        role,
        is_active,
        created_at,
        updated_at`,
      [name, email, passwordHash, role]
    );

    const newUser = result.rows[0];

    // Password dan password_hash tidak dicatat.
    await writeAuditLog(client, {
      userId: auth.session.id,
      action: "CREATE",
      tableName: "users",
      recordId: newUser.id,
      oldData: null,
      newData: newUser,
      request,
    });

    await client.query("COMMIT");
    transactionStarted = false;

    return Response.json(
      {
        success: true,
        message: "Pengguna berhasil ditambahkan.",
        data: newUser,
      },
      { status: 201 }
    );
  } catch (error) {
    if (transactionStarted) {
      try {
        await client.query("ROLLBACK");
      } catch (rollbackError) {
        console.error("POST users rollback:", rollbackError);
      }
    }

    if (error.code === "23505") {
      return jsonError("Email sudah digunakan.", 409);
    }

    console.error("POST /api/users:", error);
    return jsonError("Gagal menambahkan pengguna.", 500);
  } finally {
    client.release();
  }
}
