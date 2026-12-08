// The legacy import job (PR-9) inside the production build: reads the sample export files on first start,
// checks the CS03 baseline, flags what SAP does not know, and can be run again.
import { afterAll, beforeAll, expect, it } from 'vitest'
import { ADMIN, client, startServer } from '../helpers/server'

let server: Awaited<ReturnType<typeof startServer>>
beforeAll(async () => {
  server = await startServer({ NUXT_EXPORTS_DIR: 'sample_data/exports', NUXT_COMPANY_DIR: 'sample_data/company_files' })
})
afterAll(() => server.stop())

it('imports on first start and reproduces CS03 for every product before any submission', async () => {
  const admin = client(server.base)
  await admin.login(ADMIN.username, ADMIN.password)
  const status = await admin.call('/api/import-status')
  expect(status.status).toBe(200)
  expect(status.data.counts.products).toBe(3)
  expect(status.data.baseline.ok).toBe(true)
  for (const p of Object.values(status.data.baseline.products) as { ok: boolean, ours: string, sap: string }[]) {
    expect(p.ours).toBe(p.sap)
  }
})

it('can be run again by an administrator only', async () => {
  const admin = client(server.base)
  await admin.login(ADMIN.username, ADMIN.password)
  const again = await admin.call('/api/admin/import', { method: 'POST' })
  expect(again.status).toBe(200)
  expect(again.data.baselineOk).toBe(true)
  expect((await client(server.base).call('/api/admin/import', { method: 'POST' })).status).toBe(401)
})
