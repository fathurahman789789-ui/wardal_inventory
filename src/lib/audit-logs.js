
export async function writeAuditLog(
  db,
  {
    userId = null,
    action,
    tableName,
    recordId = null,
    oldData = null,
    newData = null,
    request = null,
  }
) {
  if (!db || typeof db.query !== "function") {
    throw new Error("Database client tidak valid untuk audit log.");
  }

  if (!action || !tableName) {
    throw new Error("Action dan tableName wajib diisi.");
  }

  const forwardedFor = request?.headers?.get("x-forwarded-for");

  const ipAddress = forwardedFor
    ? forwardedFor.split(",")[0].trim()
    : request?.headers?.get("x-real-ip") || null;

  const userAgent = request?.headers?.get("user-agent") || null;

  await db.query(
    `INSERT INTO audit_logs (
      user_id,
      action,
      table_name,
      record_id,
      old_data,
      new_data,
      ip_address,
      user_agent
    )
    VALUES ($1, $2, $3, $4, $5::jsonb, $6::jsonb, $7, $8)`,
    [
      userId,
      action,
      tableName,
      recordId,
      oldData === null ? null : JSON.stringify(oldData),
      newData === null ? null : JSON.stringify(newData),
      ipAddress,
      userAgent,
    ]
  );
}
