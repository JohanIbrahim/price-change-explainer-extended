// auth.ts - passwords, sessions and the role check that every API route calls (PR-6, PR-7).
import { createHash, randomBytes } from 'node:crypto'
import bcrypt from 'bcryptjs'
import type { H3Event } from 'h3'

export type Role = 'supplier' | 'item_manager' | 'procurement' | 'admin'
export interface SessionUser { id: number, username: string, displayName: string, role: Role, supplierCode: string | null }

export const COOKIE = 'pcx_session'
const SESSION_HOURS = 8
export const MAX_FAILED = 5
export const LOCK_MINUTES = 15

export const hashPassword = (plain: string) => bcrypt.hash(plain, 12)
export const checkPassword = (plain: string, hash: string) => bcrypt.compare(plain, hash)
const sha256 = (text: string) => createHash('sha256').update(text).digest('hex')

/** Our own password rule: 12+ characters, letters and a digit, and not the user name. */
export function passwordProblem(password: string, username = ''): string | null {
  if (password.length < 12) return 'The password must be at least 12 characters.'
  if (!/[A-Za-z]/.test(password) || !/\d/.test(password)) return 'The password must contain letters and at least one number.'
  if (username && password.toLowerCase().includes(username.toLowerCase())) return 'The password must not contain the user name.'
  return null
}

export function startSession(event: H3Event, userId: number) {
  const token = randomBytes(32).toString('base64url')
  const now = new Date()
  const expires = new Date(now.getTime() + SESSION_HOURS * 3600_000)
  useDb().prepare('INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)')
    .run(sha256(token), userId, now.toISOString(), expires.toISOString())
  setCookie(event, COOKIE, token, {
    httpOnly: true, sameSite: 'strict', secure: Boolean(useRuntimeConfig().cookieSecure), path: '/', expires,
  })
}

export function endSession(event: H3Event) {
  const token = getCookie(event, COOKIE)
  if (token) useDb().prepare('DELETE FROM sessions WHERE token_hash = ?').run(sha256(token))
  deleteCookie(event, COOKIE, { path: '/' })
}

/** The signed-in user, or null. A disabled account loses its sessions at once. */
export function currentUser(event: H3Event): SessionUser | null {
  if (event.context.user !== undefined) return event.context.user
  const token = getCookie(event, COOKIE)
  let user: SessionUser | null = null
  if (token) {
    const row = useDb().prepare(`SELECT u.id, u.username, u.display_name, u.role, u.supplier_code
      FROM sessions s JOIN users u ON u.id = s.user_id
      WHERE s.token_hash = ? AND s.expires_at > ? AND u.active = 1`).get(sha256(token), new Date().toISOString()) as any
    if (row) user = { id: row.id, username: row.username, displayName: row.display_name, role: row.role, supplierCode: row.supplier_code }
  }
  event.context.user = user
  return user
}

/** Every API route starts with this. 401 when not signed in, 403 when the role is not allowed. */
export function requireUser(event: H3Event, roles: Role[]): SessionUser {
  const user = currentUser(event)
  if (!user) throw createError({ statusCode: 401, statusMessage: 'Please sign in.' })
  if (!roles.includes(user.role)) throw createError({ statusCode: 403, statusMessage: 'You do not have access to this.' })
  return user
}
