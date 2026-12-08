// POST /api/auth/login - anyone. Rate limited per address and user name; 5 wrong passwords lock the account for 15 minutes.
import { z } from 'zod'

const Login = z.object({ username: z.string().trim().min(1).max(64), password: z.string().min(1).max(200) })

export default defineEventHandler(async (event) => {
  const ip = getRequestIP(event, { xForwardedFor: useRuntimeConfig().trustProxy }) || 'local'
  const { username, password } = await readValidatedBody(event, Login.parse)
  // per address AND user name, so an office sharing one address can still sign in at 9 a.m.;
  // a wider ceiling per address stops one machine trying many accounts (each account also locks after 5 failures)
  const perAccount = Number(useRuntimeConfig().loginRatePerMinute)
  if (!allow(`login:${ip}:${username.toLowerCase()}`, perAccount, 60_000) || !allow(`login:${ip}`, perAccount * 6, 60_000)) {
    throw createError({ statusCode: 429, statusMessage: 'Too many sign-in attempts. Please wait a minute.' })
  }
  const db = useDb()
  const user = db.prepare('SELECT * FROM users WHERE username = ?').get(username) as any
  const wrong = () => createError({ statusCode: 401, statusMessage: 'Wrong user name or password.' })

  if (!user) {
    await hashPassword('timing-equaliser') // same work as a real check, so a missing user is not faster
    audit(event, { action: 'login_failed', entity: 'user', newValue: { username } }, null)
    throw wrong()
  }
  if (!user.active) {
    audit(event, { action: 'login_refused_disabled', entity: 'user', entityId: user.id }, null)
    throw wrong()
  }
  if (user.locked_until && user.locked_until > new Date().toISOString()) {
    throw createError({ statusCode: 423, statusMessage: `This account is locked after too many wrong passwords. Try again after ${LOCK_MINUTES} minutes, or ask the administrator.` })
  }
  if (!(await checkPassword(password, user.password_hash))) {
    const failed = user.failed_logins + 1
    const lock = failed >= MAX_FAILED ? new Date(Date.now() + LOCK_MINUTES * 60_000).toISOString() : null
    db.prepare('UPDATE users SET failed_logins = ?, locked_until = ? WHERE id = ?').run(lock ? 0 : failed, lock, user.id)
    audit(event, { action: lock ? 'account_locked' : 'login_failed', entity: 'user', entityId: user.id }, null)
    throw wrong()
  }
  db.prepare('UPDATE users SET failed_logins = 0, locked_until = NULL WHERE id = ?').run(user.id)
  startSession(event, user.id)
  audit(event, { action: 'login', entity: 'user', entityId: user.id }, { id: user.id, username: user.username })
  return { username: user.username, displayName: user.display_name, role: user.role, supplierCode: user.supplier_code }
})
