// render-diagram.mjs - draw docs/architecture.png from docs/architecture.html (developer tool, needs Chrome).
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { chromium } from 'playwright-core'

const docs = join(dirname(fileURLToPath(import.meta.url)), '..', 'docs')
const browser = await chromium.launch({ channel: process.env.CI ? undefined : 'chrome' })
const page = await browser.newPage({ viewport: { width: 1400, height: 900 }, deviceScaleFactor: 1.5 })
await page.goto(pathToFileURL(join(docs, 'architecture.html')).href)
await page.locator('.wrap').screenshot({ path: join(docs, 'architecture.png') })
await browser.close()
console.log('docs/architecture.png written')
