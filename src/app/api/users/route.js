// Simpan sebagai: src/app/api/users/route.js
import pool from "@/lib/db";
import bcrypt from "bcryptjs";
import { requireAdmin } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit-logs";
import {
  parsePagination,
  fail,
  readJsonObject,
  validateProfile,
  validatePassword,
  escapeLike,
} from "@/lib/validation";

export const runtime = "nodejs";

// GET /api/users
export async function GET(request) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  try {
    const { searchParams } = new URL(request.url);
    const pagination = parsePagination(searchParams, { limit: 20 });
    if (pagination.error) return fail(pagination.error, 400);

    const { page, limit, offset, search } = pagination;

    const filterValues = [];
    let whereClause = "";

    if (search) {
      filterValues.push(`%${escapeLike(search)}%`);
      whereClause = `WHERE name ILIKE $1 ESCAPE '\\' OR email ILIKE $1 ESCAPE '\\'`;
    }

    const [rows, count] = await Promise.all([
      pool.query(
        `SELECT id, name, email, role, is_active, created_at, updated_at
         FROM users
         ${whereClause}
         ORDER BY created_at DESC, id DESC
         LIMIT $${filterValues.length + 1}
         OFFSET $${filterValues.length + 2}`,
        [...filterValues, limit, offset]
      ),
      pool.query(
        `SELECT COUNT(*)::int AS total FROM users ${whereClause}`,
        filterValues
      ),
    ]);

    const total = count.rows[0].total;

    return Response.json({
      success: true,
      data: rows.rows,
      total,
      pagination: {
        page,
        limit,
        total,
        total_pages: Math.max(Math.ceil(total / limit), 1),
      },
    });
  } catch (error) {
    console.error("GET /api/users:", error);
    return fail("Gagal mengambil data pengguna.", 500);
  }
}

// POST /api/users
export async function POST(request) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  let client;
  let transactionStarted = false;

  try {
    const body = await readJsonObject(request);
    if (!body) return fail("Body permintaan tidak valid.", 400);

    const name = typeof body.name === "string" ? body.name.trim() : "";
    const email =
      typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
    const password = typeof body.password === "string" ? body.password : "";
    const role = body.role;

    if (!name || !email || !password || !role) {
      return fail("Semua field wajib diisi.", 400);
    }

    const invalid =
      validateProfile({ name, email, role }) || validatePassword(password);
    if (invalid) return fail(invalid, 400);

    // Hash dilakukan sebelum koneksi dibuka agar koneksi tidak tertahan.
    const passwordHash = await bcrypt.hash(password, 12);

    client = await pool.connect();
    await client.query("BEGIN");
    transactionStarted = true;

    const result = await client.query(
      `INSERT INTO users (name, email, password_hash, role)
       VALUES ($1, $2, $3, $4)
       RETURNING id, name, email, role, is_active, created_at, updated_at`,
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
      { success: true, message: "Pengguna berhasil ditambahkan.", data: newUser },
      { status: 201 }
    );
  } catch (error) {
    if (transactionStarted) {
      await client.query("ROLLBACK").catch((rollbackError) => {
        console.error("POST users rollback:", rollbackError);
      });
    }

    if (error.code === "23505") return fail("Email sudah digunakan.", 409);

    console.error("POST /api/users:", error);
    return fail("Gagal menambahkan pengguna.", 500);
  } finally {
    client?.release();
  }
}
