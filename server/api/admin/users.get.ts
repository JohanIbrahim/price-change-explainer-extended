// GET /api/admin/users - admin only. No password hashes leave the server.
export default defineEventHandler((event) => {
  requireUser(event, ['admin'])
  return useDb().prepare(`SELECT id, username, display_name AS displayName, email, role, supplier_code AS supplierCode,
    active, locked_until AS lockedUntil, created_at AS createdAt FROM users ORDER BY role, username`).all()
})
