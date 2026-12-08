// End-to-end (PR-13): the main journey in a real browser against the production build and the sample data.
// supplier signs in and submits a price -> item manager approves it -> procurement sees the product re-costed
// with that price and its reason, and gets an explanation (without AI here: no key in tests).
// Locally it uses the installed Chrome; CI installs Chromium (`npx playwright-core install --with-deps chromium`).
import { DatabaseSync } from 'node:sqlite'
import { chromium, type Browser, type Page } from 'playwright-core'
import { afterAll, beforeAll, expect, it } from 'vitest'
import { ADMIN, client, startServer } from '../helpers/server'

let server: Awaited<ReturnType<typeof startServer>>
let browser: Browser
let pick: { supplier: string, item: string, product: string }
const PASS = 'Journey-test-pass-1'

beforeAll(async () => {
  server = await startServer({ NUXT_EXPORTS_DIR: 'sample_data/exports', NUXT_COMPANY_DIR: 'sample_data/company_files' })
  const db = new DatabaseSync(server.dbFile)
  pick = db.prepare(`SELECT si.supplier_code AS supplier, si.item_code AS item, b.product FROM supplier_items si
    JOIN bom_lines b ON b.item = si.item_code ORDER BY si.supplier_code, si.item_code LIMIT 1`).get() as typeof pick
  db.close()
  const admin = client(server.base)
  await admin.login(ADMIN.username, ADMIN.password)
  for (const [username, role, supplierCode] of [['sup1', 'supplier', pick.supplier], ['manager', 'item_manager', ''], ['buyer', 'procurement', '']]) {
    await admin.call('/api/admin/users', { body: { username, displayName: `Test ${username}`, role, supplierCode, password: PASS, email: '' } })
  }
  browser = await chromium.launch({ channel: process.env.CI ? undefined : 'chrome', headless: true })
}, 120000)
afterAll(async () => {
  await browser?.close()
  server?.stop()
})

async function signIn(page: Page, username: string) {
  await page.goto(`${server.base}/login`)
  await page.getByLabel('User name').fill(username)
  await page.getByLabel('Password').fill(PASS)
  await page.keyboard.press('Enter') // the form works from the keyboard
  await page.waitForURL(url => !url.pathname.startsWith('/login'))
}

it('supplier -> item manager -> procurement, in the browser', async () => {
  // 1. supplier, on a phone-sized screen
  const phone = await browser.newPage({ viewport: { width: 375, height: 812 } })
  await signIn(phone, 'sup1')
  await expect.poll(() => phone.url()).toContain('/supplier')
  await phone.getByLabel('Item').selectOption(pick.item)
  const current = await phone.locator('#item-help').innerText()
  const price = (Number(/Current price: ([\d.]+)/.exec(current)![1]) * 1.1).toFixed(4)
  await phone.getByLabel('New price').fill('abc')
  await phone.getByRole('button', { name: 'Submit price' }).click()
  await expect.poll(() => phone.getByText('Write the price as a number').count()).toBe(1) // checked in the page first
  await phone.getByLabel('New price').fill(price)
  await phone.getByLabel('Reason for the change (required)').fill('Copper cost rose on the LME this quarter')
  await phone.getByRole('button', { name: 'Submit price' }).click()
  await expect.poll(() => phone.getByRole('status').innerText()).toContain('Submitted')
  const overflow = await phone.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)
  expect(overflow).toBe(false) // no sideways scrolling on a phone
  await phone.close()

  // 2. item manager approves
  const desk = await browser.newPage()
  await signIn(desk, 'manager')
  await expect.poll(() => desk.getByText('Copper cost rose on the LME this quarter').count()).toBe(1)
  await desk.getByRole('button', { name: 'Approve' }).first().click()
  await expect.poll(() => desk.getByRole('status').innerText()).toContain('approved')
  await desk.getByRole('button', { name: 'Sign out' }).click()

  // 3. procurement sees the product re-costed with the approved price and its reason
  await signIn(desk, 'buyer')
  await desk.goto(`${server.base}/procurement?product=${pick.product}`)
  await expect.poll(() => desk.getByText('Checked: with SAP\'s own prices').count()).toBe(1)
  const row = desk.locator('tr', { hasText: pick.item })
  await expect.poll(() => row.getByText('new price').count()).toBe(1)
  await row.getByText('Prices used').click()
  await expect.poll(() => row.getByText('Copper cost rose on the LME this quarter').count()).toBeGreaterThan(0)
  await desk.getByRole('button', { name: 'Explain the changes' }).click()
  await expect.poll(() => desk.getByText('No AI key is set').count(), { timeout: 15000 }).toBe(1)
  await desk.close()
}, 120000)
