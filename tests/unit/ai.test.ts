// AI controls (PR-12) against the production build, with a stand-in AI service on localhost: no key, no cost.
// Checks: made-up citations removed, numbers stay out, per-user limit, time budget then fallback, every call logged,
// and no supplier text or key in the console log.
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { DatabaseSync } from 'node:sqlite'
import { afterAll, beforeAll, expect, it } from 'vitest'
import { ADMIN, client, startServer } from '../helpers/server'

let ai: Server
let reply: (body: any) => { delay?: number, content: string }
let server: Awaited<ReturnType<typeof startServer>>
let product = ''
const PASS = 'Ai-test-password-1'

beforeAll(async () => {
  ai = createServer((req, res) => {
    let raw = ''
    req.on('data', c => (raw += c))
    req.on('end', () => {
      const { delay = 0, content } = reply(JSON.parse(raw))
      setTimeout(() => {
        res.writeHead(200, { 'content-type': 'application/json' })
        res.end(JSON.stringify({ choices: [{ message: { content } }], usage: { prompt_tokens: 2000, completion_tokens: 1000 } }))
      }, delay)
    })
  }).listen(0, '127.0.0.1')
  await new Promise(r => ai.once('listening', r))
  server = await startServer({ NUXT_EXPORTS_DIR: 'sample_data/exports', NUXT_COMPANY_DIR: 'sample_data/company_files',
    NUXT_LLM_API_KEY: 'sk-test-not-a-real-key', NUXT_LLM_BASE_URL: `http://127.0.0.1:${(ai.address() as AddressInfo).port}/v1`,
    NUXT_LLM_TIMEOUT_MS: '3000', NUXT_AI_CALLS_PER_USER_PER_HOUR: '3' })
  const db = new DatabaseSync(server.dbFile)
  product = (db.prepare('SELECT code FROM products ORDER BY code LIMIT 1').get() as { code: string }).code
  db.close()
  const admin = client(server.base)
  await admin.login(ADMIN.username, ADMIN.password)
  await admin.call('/api/admin/users', { body: { username: 'buyer', displayName: 'Buyer', role: 'procurement', password: PASS, email: '' } })
})
afterAll(() => {
  server.stop()
  ai.close()
})

async function ask() {
  const buyer = client(server.base)
  await buyer.login('buyer', PASS)
  return (await buyer.call(`/api/products/${product}/explain`, { body: {} })).data
}

it('keeps checked reasons and removes made-up ones', async () => {
  let evidence: any[] = []
  reply = (body) => {
    evidence = JSON.parse(body.messages[1].content.split('<evidence>')[1].split('</evidence>')[0])
    const withReason = evidence.find(e => e.reasons.length)
    return { content: JSON.stringify({ summary: 'Costs rose by 12% overall.', themes: [],
      items: [
        { item: withReason.item, explanation: 'Supplier said so.', evidence_ids: [withReason.reasons[0].id], quote: withReason.reasons[0].text },
        { item: withReason.item === evidence[1]?.item ? evidence[2]?.item : evidence[1]?.item, explanation: 'Made up.', evidence_ids: ['L999999'], quote: 'not real' },
        { item: '999999', explanation: 'Not in the product.', evidence_ids: [], quote: '' },
      ], unexplained: [], doubts: [] }) }
  }
  const a = await ask()
  expect(a.source).toBe('ai')
  expect(a.items).toHaveLength(1) // the invented citation and the unknown item are gone
  expect(a.summary).toBe('') // a number in the summary is removed: numbers come from the program
  expect(a.problems.length).toBeGreaterThanOrEqual(3)
  for (const e of evidence) for (const r of e.reasons) expect(Object.keys(r).sort()).toEqual(['id', 'supplier', 'text']) // minimal fields
})

it('falls back within the time budget when the AI is slow', async () => {
  reply = () => ({ delay: 6000, content: '{}' })
  const started = Date.now()
  const a = await ask()
  expect(Date.now() - started).toBeLessThan(5000)
  expect(a.source).toBe('fallback')
  expect(a.status).toBe('timeout')
  expect(a.items.length).toBeGreaterThan(0) // the supplier reasons are still shown
})

it('stops calling the AI after the per-user hourly limit', async () => {
  reply = () => ({ content: JSON.stringify({ summary: '', themes: [], items: [], unexplained: [], doubts: [] }) })
  const third = await ask() // calls 1 and 2 above, this is 3
  expect(third.status).toBe('ai_explained_nothing')
  const fourth = await ask()
  expect(fourth.status).toBe('user_limit')
  expect(fourth.source).toBe('fallback')
})

it('logs every call with tokens and cost, and keeps supplier text and the key out of the console', () => {
  const db = new DatabaseSync(server.dbFile)
  const calls = db.prepare('SELECT status, tokens_in, cost_usd, prompt_version FROM ai_calls ORDER BY id').all() as any[]
  db.close()
  expect(calls.map(c => c.status)).toEqual(['ok', 'timeout', 'ai_explained_nothing', 'user_limit'])
  expect(calls[0]).toMatchObject({ tokens_in: 2000, cost_usd: '0.0007', prompt_version: 'procurement_v1' }) // 2000 x 0.10 + 1000 x 0.50 per million
  const logs = server.logs()
  expect(logs).toContain('"msg":"ai call"')
  expect(logs).not.toContain('sk-test-not-a-real-key')
  expect(logs).not.toContain('not real')
})
