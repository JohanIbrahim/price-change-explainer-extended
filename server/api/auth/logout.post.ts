// POST /api/auth/logout - signed-in users.
export default defineEventHandler((event) => {
  const user = currentUser(event)
  endSession(event)
  if (user) audit(event, { action: 'logout', entity: 'user', entityId: user.id })
  return { ok: true }
})
