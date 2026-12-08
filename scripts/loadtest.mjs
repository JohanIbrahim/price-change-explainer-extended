// loadtest.mjs - PR-15: 20 people using the system at once. Pages (not the AI answer) must answer in under 1 s at
// the 95th percentile. Run against a TEST server only, because it creates 20 test accounts there:
//   LOAD_BASE=http://127.0.0.1:3000 LOAD_ADMIN=admin LOAD_ADMIN_PASSWORD=... node scripts/loadtest.mjs
// Each simulated user signs in once, then keeps opening its own pages for LOAD_SECONDS (default 60).
const base = process.env.LOAD_BASE || 'http://127.0.0.1:3000'
const seconds = Number(process.env.LOAD_SECONDS || 60)
const USERS = 20
const PASS = 'Load-test-only-pass-1'

function session() {
  let cookie = ''
  return async (path, body) => {
    const started = performance.now()
    const res = await fetch(base + path, { method: body ? 'POST' : 'GET', body: body ? JSON.stringify(body) : undefined,
      headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}) } })
    const set = res.headers.get('set-cookie')
    if (set) cookie = set.split(';')[0]
    const text = await res.text()
    return { status: res.status, ms: performance.now() - started, data: text.startsWith('{') || text.startsWith('[') ? JSON.parse(text) : text }
  }
}

const admin = session()
if ((await admin('/api/auth/login', { username: process.env.LOAD_ADMIN, password: process.env.LOAD_ADMIN_PASSWORD })).status !== 200) {
  throw new Error('Set LOAD_ADMIN and LOAD_ADMIN_PASSWORD to an administrator of the TEST server.')
}
const products = (await admin('/api/products')).data.map(p => p.code)
// half buyers, a quarter item managers, a quarter suppliers (supplier codes from the imported SAP data)
const vendorCodes = ['100001', '100002', '100003', '100004', '100005']
const people = Array.from({ length: USERS }, (_, i) => ({
  username: `load${String(i).padStart(2, '0')}${Date.now() % 100000}`,
  role: i < 10 ? 'procurement' : i < 15 ? 'item_manager' : 'supplier',
  supplierCode: i >= 15 ? vendorCodes[i - 15] : '',
}))
for (const p of people) {
  const r = await admin('/api/admin/users', { username: p.username, displayName: p.username, role: p.role, supplierCode: p.supplierCode, password: PASS, email: '' })
  if (r.status !== 200) throw new Error(`could not create ${p.username}: ${JSON.stringify(r.data)}`)
}

const pagesFor = {
  procurement: () => {
    const p = products[Math.floor(Math.random() * products.length)]
    return ['/procurement', `/api/products/${p}`, '/api/products']
  },
  item_manager: () => ['/manager', '/api/manager/submissions', '/api/manager/exports'],
  supplier: () => ['/supplier', '/api/supplier/items', '/api/supplier/submissions'],
}
const timings = []
const errors = []
const until = Date.now() + seconds * 1000
await Promise.all(people.map(async (p) => {
  const call = session()
  const login = await call('/api/auth/login', { username: p.username, password: PASS })
  if (login.status !== 200) return errors.push(`login ${p.username} ${login.status}`)
  while (Date.now() < until) {
    for (const path of pagesFor[p.role]()) {
      const r = await call(path)
      timings.push({ path: path.replace(/\d{6}/, ':code'), ms: r.ms })
      if (r.status !== 200) errors.push(`${path} ${r.status}`)
    }
    // a fast person: 1 to 3 s on a page (the API limit of 300 calls a minute per person stops scripts, not people)
    await new Promise(r => setTimeout(r, 1000 + Math.random() * 2000))
  }
}))

// percentile: the value below which q of the timings fall
function pct(list, q) {
  const s = [...list].sort((a, b) => a - b)
  return s[Math.min(s.length - 1, Math.ceil(q * s.length) - 1)]
}
const all = timings.map(t => t.ms)
const byPath = Object.groupBy(timings, t => t.path)
console.log(`${USERS} users for ${seconds} s against ${base}: ${timings.length} requests, ${errors.length} errors`)
console.log(`all pages: p50 ${pct(all, 0.5).toFixed(0)} ms, p95 ${pct(all, 0.95).toFixed(0)} ms, max ${Math.max(...all).toFixed(0)} ms`)
for (const [path, list] of Object.entries(byPath)) {
  const ms = list.map(t => t.ms)
  console.log(`  ${path.padEnd(28)} n=${String(ms.length).padStart(5)}  p95 ${pct(ms, 0.95).toFixed(0).padStart(4)} ms`)
}
if (errors.length) console.log('errors:', [...new Set(errors)].slice(0, 10))
process.exit(pct(all, 0.95) < 1000 && !errors.length ? 0 : 1)
