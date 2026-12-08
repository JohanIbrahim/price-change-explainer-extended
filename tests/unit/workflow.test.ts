// The price workflow against the production build (PR-7, PR-8, PR-9, PR-13): supplier submits -> item manager
// approves -> procurement sees the product re-costed -> approved price exported for SAP. Uses the sample data.
import { randomUUID } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'
import Decimal from 'decimal.js'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ADMIN, client, startServer } from '../helpers/server'

let server: Awaited<ReturnType<typeof startServer>>
let pick: { supplier: string, item: string, product: string }
let other: { supplier: string, item: string }
const PASS = 'Workflow-test-pass-1'
const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kuala_Lumpur' }).format(new Date())

async function as(username: string) {
  const c = client(server.base)
  expect((await c.login(username, PASS)).status).toBe(200)
  return c
}

beforeAll(async () => {
  server = await startServer({ NUXT_EXPORTS_DIR: 'sample_data/exports', NUXT_COMPANY_DIR: 'sample_data/company_files' })
  const db = new DatabaseSync(server.dbFile)
  // one supplier-item pair used in a product BOM, and a second supplier that does NOT supply that item
  pick = db.prepare(`SELECT si.supplier_code AS supplier, si.item_code AS item, b.product FROM supplier_items si
    JOIN bom_lines b ON b.item = si.item_code ORDER BY si.supplier_code, si.item_code LIMIT 1`).get() as typeof pick
  other = db.prepare(`SELECT supplier_code AS supplier, item_code AS item FROM supplier_items WHERE supplier_code <> ?
    AND supplier_code NOT IN (SELECT supplier_code FROM supplier_items WHERE item_code = ?) LIMIT 1`).get(pick.supplier, pick.item) as typeof other
  db.close()
  const admin = client(server.base)
  await admin.login(ADMIN.username, ADMIN.password)
  for (const [username, role, supplierCode] of [['sup1', 'supplier', pick.supplier], ['sup2', 'supplier', other.supplier],
    ['manager', 'item_manager', ''], ['buyer', 'procurement', '']]) {
    const made = await admin.call('/api/admin/users', { body: { username, displayName: username, role, supplierCode, password: PASS, email: '' } })
    expect(made.status).toBe(200)
  }
})
afterAll(() => server.stop())

describe('supplier -> approval -> re-costing -> SAP export', () => {
  let submissionId = 0
  let before: any

  it('a supplier sees only its own items', async () => {
    const sup1 = await as('sup1')
    const items = (await sup1.call('/api/supplier/items')).data.items.map((i: any) => i.code)
    expect(items).toContain(pick.item)
    expect(items).not.toContain(other.item)
  })

  it('checks the price form on the server', async () => {
    const sup1 = await as('sup1')
    const base = { itemCode: pick.item, price: '1.25', currency: 'MYR', per: 1, effectiveDate: today, reason: 'Copper cost rose on the LME this quarter' }
    const tries = [
      [{ ...base, price: '-1' }, 400], [{ ...base, price: '1,25' }, 400], [{ ...base, per: 7 }, 400],
      [{ ...base, reason: '' }, 400], [{ ...base, effectiveDate: '2020-01-01' }, 400], [{ ...base, currency: 'XYZ' }, 400],
      [{ ...base, itemCode: other.item }, 404], // another supplier's item is treated as unknown
    ] as const
    for (const [body, status] of tries) {
      const r = await sup1.call('/api/supplier/submissions', { body: { ...body, requestKey: randomUUID() } })
      expect(r.status, JSON.stringify(body)).toBe(status)
      expect(typeof r.data.statusMessage).toBe('string') // a plain-language message
    }
  })

  it('submits once even when the form is sent twice, and refuses a second open price for the same date', async () => {
    const buyer = await as('buyer')
    before = (await buyer.call(`/api/products/${pick.product}?date=${today}`)).data
    const sup1 = await as('sup1')
    const current = (await sup1.call('/api/supplier/items')).data.items.find((i: any) => i.code === pick.item).current
    const price = new Decimal(current.price).mul('1.05').toDecimalPlaces(4).toString() // +5%: below the 30% flag
    const body = { itemCode: pick.item, price, currency: current.currency, per: Number(current.per), effectiveDate: today,
      reason: 'Copper cost rose on the LME this quarter', requestKey: randomUUID() }
    const first = await sup1.call('/api/supplier/submissions', { body })
    expect(first.status).toBe(200)
    expect(first.data.flagged).toBe(false)
    const again = await sup1.call('/api/supplier/submissions', { body })
    expect(again.data).toMatchObject({ id: first.data.id, repeated: true })
    const second = await sup1.call('/api/supplier/submissions', { body: { ...body, requestKey: randomUUID() } })
    expect(second.status).toBe(409)
    submissionId = first.data.id
  })

  it('flags a change above 30%', async () => {
    const sup1 = await as('sup1')
    const current = (await sup1.call('/api/supplier/items')).data.items.find((i: any) => i.code === pick.item).current
    const r = await sup1.call('/api/supplier/submissions', { body: { itemCode: pick.item, price: new Decimal(current.price).mul(2).toString(),
      currency: current.currency, per: Number(current.per), effectiveDate: '2027-01-01', reason: 'New alloy grade requested by customer', requestKey: randomUUID() } })
    expect(r.data.flagged).toBe(true)
    expect(Number(r.data.changePercent)).toBeGreaterThan(30)
  })

  it('keeps suppliers apart and staff routes closed to them', async () => {
    const sup2 = await as('sup2')
    const history = (await sup2.call('/api/supplier/submissions')).data
    expect(history).toEqual([])
    expect((await sup2.call('/api/manager/submissions')).status).toBe(403)
    expect((await sup2.call(`/api/manager/submissions/${submissionId}/decision`, { body: { decision: 'approve' } })).status).toBe(403)
    expect((await sup2.call(`/api/products/${pick.product}`)).status).toBe(403)
    const sup1 = await as('sup1')
    expect((await sup1.call('/api/supplier/submissions')).data.map((s: any) => s.status)).toEqual(['pending', 'pending'])
  })

  it('the item manager approves once; a rejection needs a reason', async () => {
    const manager = await as('manager')
    const queue = (await manager.call('/api/manager/submissions')).data
    expect(queue[0].flagged).toBe(1) // flagged ones first
    expect(queue.find((s: any) => s.id === submissionId).reasonQuality).toBe('ok')
    const flaggedId = queue[0].id
    expect((await manager.call(`/api/manager/submissions/${flaggedId}/decision`, { body: { decision: 'reject', note: '' } })).status).toBe(400)
    expect((await manager.call(`/api/manager/submissions/${flaggedId}/decision`, { body: { decision: 'reject', note: 'Doubled price needs a quote' } })).status).toBe(200)
    expect((await manager.call(`/api/manager/submissions/${submissionId}/decision`, { body: { decision: 'approve' } })).status).toBe(200)
    expect((await manager.call(`/api/manager/submissions/${submissionId}/decision`, { body: { decision: 'reject', note: 'too late' } })).status).toBe(409)
    const sup1 = await as('sup1')
    expect((await sup1.call('/api/supplier/submissions')).data.map((s: any) => s.status).sort()).toEqual(['approved', 'rejected'])
    expect((await sup1.call('/api/notifications')).data.length).toBe(2)
  })

  it('procurement sees the product re-costed with the approved price, traced to the submission', async () => {
    const buyer = await as('buyer')
    const after = (await buyer.call(`/api/products/${pick.product}?date=${today}`)).data
    expect(new Decimal(after.totals.new).gt(before.totals.new)).toBe(true)
    const row = after.rows.find((r: any) => r.item === pick.item)
    const used = row.used.find((u: any) => u.origin === 'submission')
    expect(used.submission).toMatchObject({ id: submissionId, date: today, reason: 'Copper cost rose on the LME this quarter' })
    expect(after.totals.addsUp).toBe(true)
    // the day before it takes effect, nothing changes
    const yesterday = new Date(Date.parse(`${today}T00:00:00Z`) - 86400000).toISOString().slice(0, 10)
    const earlier = (await buyer.call(`/api/products/${pick.product}?date=${yesterday}`)).data
    expect(earlier.rows.find((r: any) => r.item === pick.item).usesSubmission).toBe(false)
  })

  it('exports the approved price once, in SAP list format', async () => {
    const manager = await as('manager')
    const made = await manager.call('/api/manager/exports', { method: 'POST' })
    expect(made.status).toBe(200)
    expect(made.data.rows).toBe(1)
    const file = await manager.call(`/api/manager/exports/${made.data.id}`)
    expect(file.headers.get('content-disposition')).toContain('SAP_PRICE_UPDATE_')
    const line = String(file.data).split('\r\n')[2]!
    expect(line).toContain(pick.item.padStart(18, '0'))
    expect(line).toMatch(/;\d+,\d+;/) // decimal comma, as SAP lists write numbers
    expect((await manager.call('/api/manager/exports', { method: 'POST' })).status).toBe(409)
  })

  it('records every step in the audit trail', () => {
    const db = new DatabaseSync(server.dbFile)
    const actions = (db.prepare('SELECT action FROM audit_log').all() as { action: string }[]).map(a => a.action)
    db.close()
    for (const a of ['legacy_import', 'submission_created', 'submission_approved', 'submission_rejected', 'price_changed', 'sap_export_created']) {
      expect(actions).toContain(a)
    }
  })
})
