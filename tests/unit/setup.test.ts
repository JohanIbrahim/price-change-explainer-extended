// First-run setup (SUBMISSION.md 3.3, PR-2): a brand-new install with no administrator in the settings.
import { existsSync, mkdtempSync, readFileSync } from 'node:fs'
import { createServer, type Server } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { client, startServer } from '../helpers/server'

const GOOD_KEY = 'test-key-good-1234'
let server: Awaited<ReturnType<typeof startServer>>
let ai: Server
let aiUrl = ''
let settingsFile = ''

beforeAll(async () => {
  // a stand-in AI service: GET /models accepts only GOOD_KEY
  ai = createServer((req, res) => {
    const ok = req.headers.authorization === `Bearer ${GOOD_KEY}`
    res.writeHead(ok ? 200 : 401, { 'content-type': 'application/json' })
    res.end(JSON.stringify(ok ? { data: [{ id: 'gpt-6-luna' }] } : { error: 'bad key' }))
  }).listen(0, '127.0.0.1')
  await new Promise(r => ai.once('listening', r))
  aiUrl = `http://127.0.0.1:${(ai.address() as any).port}/v1`
  // no administrator in the environment and no legacy folders: like the installed system on first start
  settingsFile = join(mkdtempSync(join(tmpdir(), 'pcx-settings-')), 'settings.json')
  server = await startServer({ NUXT_ADMIN_USERNAME: '', NUXT_ADMIN_PASSWORD: '', NUXT_EXPORTS_DIR: '', NUXT_COMPANY_DIR: '',
    PCX_SETTINGS_FILE: settingsFile })
})
afterAll(() => {
  server.stop()
  ai.close()
})

const setupBody = (over: Record<string, unknown> = {}) => ({ key: GOOD_KEY, model: 'gpt-6-luna', baseUrl: aiUrl, useSample: true,
  exportsDir: '', companyDir: '', admin: { username: 'boss', displayName: 'Boss', email: '', password: 'First-admin-pass-42' }, ...over })

describe('first-run setup', () => {
  it('imports the sample data on first start, so the pages are not empty', async () => {
    expect((await client(server.base).call('/api/health')).status).toBe(200)
    expect(server.logs()).toContain('"sampleData":true')
    expect(server.logs()).not.toContain('startup failed')
  })

  it('tests the key with one free request and says what a folder holds', async () => {
    const browser = client(server.base)
    expect((await browser.call('/api/setup')).data).toMatchObject({ needed: true, local: true, hasAdmin: false, key: '' })
    expect((await browser.call('/api/setup/test-key', { body: { key: 'wrong', model: 'gpt-6-luna', baseUrl: aiUrl } })).data.ok).toBe(false)
    expect((await browser.call('/api/setup/test-key', { body: { key: GOOD_KEY, model: 'gpt-6-luna', baseUrl: aiUrl } })).data.ok).toBe(true)
    const folder = await browser.call('/api/setup/check-folder', { body: { kind: 'exports', path: join(process.cwd(), 'sample_data', 'exports') } })
    expect(folder.data.ok).toBe(true)
    expect(folder.data.message).toMatch(/3 products/)
    expect((await browser.call('/api/setup/check-folder', { body: { kind: 'company', path: join(process.cwd(), 'tests') } })).data.ok).toBe(false)
  })

  it('refuses a bad key, then saves once, keeps the key out of the browser, and closes setup', async () => {
    const browser = client(server.base)
    expect((await browser.call('/api/setup', { body: setupBody({ key: 'wrong' }) })).status).toBe(400)
    expect(existsSync(settingsFile)).toBe(false)
    const saved = await browser.call('/api/setup', { body: setupBody({ demoAccounts: true }) })
    expect(saved.status).toBe(200)
    const file = JSON.parse(readFileSync(settingsFile, 'utf8'))
    expect(file.NUXT_LLM_API_KEY).toBe(GOOD_KEY)
    expect(file.NUXT_EXPORTS_DIR).toMatch(/sample_data/)
    expect(Object.keys(file).every(k => k.startsWith('NUXT_'))).toBe(true) // never the admin password
    // setup is over: a second administrator cannot be made, and a signed-out caller cannot change settings
    expect((await browser.call('/api/setup')).data.needed).toBe(false)
    expect((await browser.call('/api/setup', { body: setupBody({ admin: { username: 'boss2', displayName: 'B', email: '', password: 'First-admin-pass-43' } }) })).status).toBe(401)
    // the administrator signs in; Settings shows the key only masked
    expect((await browser.login('boss', 'First-admin-pass-42')).data.role).toBe('admin')
    expect(JSON.stringify((await browser.call('/api/setup')).data)).not.toContain(GOOD_KEY)
    expect(server.logs()).not.toContain(GOOD_KEY)
    expect((await browser.call('/api/products')).status).toBe(200)
    // sample data only: the demo accounts exist, with the password stated in the README
    const demo = client(server.base)
    expect((await demo.login('demo_supplier', 'Demo-only-pass-2026')).data.role).toBe('supplier')
    expect(JSON.stringify((await demo.call('/api/supplier/items')).data)).toMatch(/\d{6}/) // it has items to price
  })
})
