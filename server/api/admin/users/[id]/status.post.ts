// POST /api/admin/users/:id/status - admin only. Disable, enable or unlock an account.
import { z } from 'zod'

const Body = z.object({ action: z.enum(['disable', 'enable', 'unlock']), reason: z.string().trim().min(3).max(300) })

export default defineEventHandler(async (event) => {
  const admin = requireUser(event, ['admin'])
  const id = z.coerce.number().int().positive().parse(getRouterParam(event, 'id'))
  const { action, reason } = await readValidatedBody(event, Body.parse)
  if (id === admin.id && action === 'disable') {
    throw createError({ statusCode: 400, statusMessage: 'You cannot disable your own account.' })
  }
  const db = useDb()
  const before = db.prepare('SELECT active, locked_until FROM users WHERE id = ?').get(id) as any
  if (!before) throw createError({ statusCode: 404, statusMessage: 'No such account.' })
  if (action === 'disable') {
    db.prepare('UPDATE users SET active = 0 WHERE id = ?').run(id)
    db.prepare('DELETE FROM sessions WHERE user_id = ?').run(id) // signed out everywhere at once
  }
  if (action === 'enable') db.prepare('UPDATE users SET active = 1 WHERE id = ?').run(id)
  if (action === 'unlock') db.prepare('UPDATE users SET locked_until = NULL, failed_logins = 0 WHERE id = ?').run(id)
  audit(event, { action: `user_${action}d`, entity: 'user', entityId: id, oldValue: before, reason })
  return { ok: true }
})
