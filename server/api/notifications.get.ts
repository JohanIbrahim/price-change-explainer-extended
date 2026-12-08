// GET /api/notifications - signed-in user: their own simulated e-mails (the outbox), newest first.
export default defineEventHandler((event) => {
  const user = requireUser(event, ['supplier', 'item_manager', 'procurement', 'admin'])
  return useDb().prepare('SELECT id, at, subject, body FROM outbox WHERE to_user_id = ? ORDER BY id DESC LIMIT 50').all(user.id)
})
