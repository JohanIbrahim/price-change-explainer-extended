// GET /api/admin/audit?before=ID - admin only: the audit trail, newest first, 100 at a time (read only, PR-4).
import { z } from 'zod'

export default defineEventHandler((event) => {
  requireUser(event, ['admin'])
  const before = z.coerce.number().int().positive().catch(Number.MAX_SAFE_INTEGER).parse(getQuery(event).before)
  return useDb().prepare(`SELECT id, at, actor, action, entity, entity_id AS entityId, old_value AS oldValue, new_value AS newValue,
    reason, request_id AS requestId FROM audit_log WHERE id < ? ORDER BY id DESC LIMIT 100`).all(before)
})
