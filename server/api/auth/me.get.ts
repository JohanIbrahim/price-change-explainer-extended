// GET /api/auth/me - who is signed in (null when nobody). Holds no secret.
export default defineEventHandler(event => ({ user: currentUser(event) }))
