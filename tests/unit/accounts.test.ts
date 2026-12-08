// Role permissions, lockout and audit (PR-4, PR-6, PR-7), against the production build.
import { spawnSync } from 'node:child_process'
import { DatabaseSync } from 'node:sqlite'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ADMIN, client, startServer } from '../helpers/server'

let server: Awaited<ReturnType<typeof startServer>>

beforeAll(async () => {
  server = await startServer()
  const db = new DatabaseSync(server.dbFile)
  db.exec(`INSERT INTO suppliers (code, name, source) VALUES ('SUP-A', 'Test Supplier A', 'test')`)
  db.close()
})
afterAll(() => server.stop())

describe('accounts and roles', () => {
  it('health reports the database', async () => {
    const r = await client(server.base).call('/api/health')
    expect(r.status).toBe(200)
    expect(r.data.database).toBe('ok')
    expect(r.headers.get('x-frame-options')).toBe('DENY')
    expect(r.headers.get('x-request-id')).toBeTruthy()
    expect(server.logs()).not.toContain('startup failed') // every startup step ran (admin, import, housekeeping)
  })

  it('signed-out callers get 401; non-admins get 403 on admin routes', async () => {
    expect((await client(server.base).call('/api/admin/users')).status).toBe(401)
    const admin = client(server.base)
    expect((await admin.login(ADMIN.username, ADMIN.password)).status).toBe(200)
    const made = await admin.call('/api/admin/users', { body: { username: 'supa', displayName: 'Supplier A user',
      role: 'supplier', supplierCode: 'SUP-A', password: 'Supplier-A-pass-1', email: '' } })
    expect(made.status).toBe(200)
    const supplier = client(server.base)
    expect((await supplier.login('supa', 'Supplier-A-pass-1')).status).toBe(200)
    expect((await supplier.call('/api/admin/users')).status).toBe(403)
    expect((await supplier.call('/api/admin/users', { body: { username: 'x', displayName: 'x', role: 'admin', password: 'Whatever-123456' } })).status).toBe(403)
  })

  it('refuses a supplier code SAP does not know and a weak password', async () => {
    const admin = client(server.base)
    await admin.login(ADMIN.username, ADMIN.password)
    const unknown = await admin.call('/api/admin/users', { body: { username: 'supz', displayName: 'Z', role: 'supplier', supplierCode: 'NOPE', password: 'Supplier-Z-pass-1' } })
    expect(unknown.status).toBe(400)
    const weak = await admin.call('/api/admin/users', { body: { username: 'weak', displayName: 'W', role: 'procurement', password: 'abc' } })
    expect(weak.status).toBe(400)
  })

  it('locks an account after 5 wrong passwords, and a disabled account cannot sign in', async () => {
    const admin = client(server.base)
    await admin.login(ADMIN.username, ADMIN.password)
    await admin.call('/api/admin/users', { body: { username: 'proc1', displayName: 'P', role: 'procurement', password: 'Procure-pass-123' } })
    const c = client(server.base)
    for (let i = 0; i < 5; i++) expect((await c.login('proc1', 'wrong-password')).status).toBe(401)
    expect((await c.login('proc1', 'Procure-pass-123')).status).toBe(423)
    const users = (await admin.call('/api/admin/users')).data
    const id = users.find((u: any) => u.username === 'proc1').id
    await admin.call(`/api/admin/users/${id}/status`, { body: { action: 'unlock', reason: 'test unlock' } })
    expect((await c.login('proc1', 'Procure-pass-123')).status).toBe(200)
    await admin.call(`/api/admin/users/${id}/status`, { body: { action: 'disable', reason: 'test disable' } })
    expect((await c.call('/api/auth/me')).data.user).toBeNull() // session ended at once
    expect((await c.login('proc1', 'Procure-pass-123')).status).toBe(401)
  })

  it('the audit trail records logins and cannot be changed', async () => {
    const db = new DatabaseSync(server.dbFile)
    const actions = (db.prepare('SELECT action FROM audit_log').all() as any[]).map(r => r.action)
    expect(actions).toEqual(expect.arrayContaining(['login', 'login_failed', 'account_locked', 'user_created', 'user_disabled']))
    expect(() => db.exec('UPDATE audit_log SET actor = \'x\'')).toThrow(/append-only/)
    expect(() => db.exec('DELETE FROM audit_log')).toThrow(/append-only/)
    db.close()
  })

  it('logs carry no passwords', () => {
    expect(server.logs()).not.toContain(ADMIN.password)
    expect(server.logs()).not.toContain('Procure-pass-123')
  })
})

describe('personal data', () => {
  it('erases the name and email of a disabled account but keeps who-did-what (PDPA)', async () => {
    const admin = client(server.base)
    await admin.login(ADMIN.username, ADMIN.password)
    const made = await admin.call('/api/admin/users', { body: { username: 'leaver', displayName: 'Leaving Person', role: 'procurement',
      password: 'Goodbye-pass-12345', email: 'leaver@example.test' } })
    const run = () => spawnSync(process.execPath, ['scripts/erase-user.mjs', 'leaver', 'left the company'],
      { env: { ...process.env, NUXT_DATABASE_PATH: server.dbFile }, encoding: 'utf8' })
    expect(made.status).toBe(200)
    expect(run().stderr).toContain('Disable the account') // still active: refused
    await admin.call(`/api/admin/users/${made.data.id}/status`, { body: { action: 'disable', reason: 'left the company' } })
    const erased = run()
    expect(erased.stderr + erased.stdout).toContain('erased.')
    const db = new DatabaseSync(server.dbFile, { readOnly: true })
    expect(db.prepare('SELECT username, display_name, email FROM users WHERE id = ?').get(made.data.id))
      .toEqual({ username: 'leaver', display_name: 'erased', email: null })
    expect(JSON.stringify(db.prepare('SELECT * FROM audit_log').all())).not.toContain('leaver@example.test')
    db.close()
    expect((await client(server.base).login('leaver', 'Goodbye-pass-12345')).status).not.toBe(200)
  })
  it('sets a new password from the command line and ends old sessions', async () => {
    const admin = client(server.base)
    await admin.login(ADMIN.username, ADMIN.password)
    await admin.call('/api/admin/users', { body: { username: 'forgetful', displayName: 'F', role: 'procurement', password: 'Original-pass-123' } })
    const old = client(server.base)
    expect((await old.login('forgetful', 'Original-pass-123')).status).toBe(200)
    const r = spawnSync(process.execPath, ['scripts/set-password.mjs', 'forgetful'],
      { env: { ...process.env, NUXT_DATABASE_PATH: server.dbFile, PCX_NEW_PASSWORD: 'Brand-new-pass-456' }, encoding: 'utf8' })
    expect(r.stdout).toContain('New password set')
    expect((await old.call('/api/auth/me')).data.user).toBeNull()
    expect((await client(server.base).login('forgetful', 'Brand-new-pass-456')).status).toBe(200)
  })
})

describe('login rate limit', () => {
  it('answers 429 after too many attempts from one address', async () => {
    const strict = await startServer({ NUXT_LOGIN_RATE_PER_MINUTE: '3' })
    const c = client(strict.base)
    const codes = []
    for (let i = 0; i < 4; i++) codes.push((await c.login('nobody', 'wrong-password')).status)
    // a colleague behind the same office address is not blocked by someone else's attempts...
    const colleague = (await c.login('someone-else', 'wrong-password')).status
    // ...but one address cannot try many accounts: the ceiling is 6 x the per-account limit (18 here)
    const many = []
    for (let i = 0; i < 16; i++) many.push((await c.login(`user${i}`, 'wrong-password')).status)
    strict.stop()
    expect(codes).toEqual([401, 401, 401, 429])
    expect(colleague).toBe(401)
    expect(many.at(-1)).toBe(429)
  })
})
