export const GRANT_PAGE_SIZE = 100;
export const validGrantCursor = value => typeof value === "string" &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);

// Resolve the cursor timestamp in PostgreSQL to preserve its microsecond precision.
export async function queryGrantPage(query, beforeId = null) {
  if (beforeId !== null && !validGrantCursor(beforeId)) throw new TypeError("invalid_cursor");
  const result = await query(
    `SELECT id, recipient_email, scope, issued_by_identity_id, revoked_by_identity_id,
            created_at, expires_at, redeemed_at, revoked_at
       FROM access_control.access_grants
      WHERE ($2::uuid IS NULL OR (created_at, id) < (
        SELECT created_at, id FROM access_control.access_grants WHERE id = $2::uuid))
      ORDER BY created_at DESC, id DESC
      LIMIT $1`, [GRANT_PAGE_SIZE + 1, beforeId]);
  const grants = result.rows.slice(0, GRANT_PAGE_SIZE);
  return { grants, nextCursor: result.rows.length > GRANT_PAGE_SIZE ? grants.at(-1).id : null };
}
