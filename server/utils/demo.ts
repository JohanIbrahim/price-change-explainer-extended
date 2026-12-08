// demo.ts - demonstration accounts, ONLY when the database holds nothing but the sample data (SUBMISSION.md 3.6).
// A normal installation never has default accounts (PR-6). The password is stated in the README on purpose.
export const DEMO_PASSWORD = 'Demo-only-pass-2026'
// the 3 sample products (eval_split.json "sample_data")
const SAMPLE_PRODUCTS = ['200005', '200008', '200012']
const DEMO_USERS = [
  { username: 'demo_supplier', displayName: 'Demo supplier (Maju Trading)', role: 'supplier', supplierCode: '100001' },
  { username: 'demo_manager', displayName: 'Demo item manager', role: 'item_manager', supplierCode: '' },
  { username: 'demo_procurement', displayName: 'Demo procurement', role: 'procurement', supplierCode: '' },
] as const

export function onlySampleData() {
  const rows = useDb().prepare('SELECT code FROM products').all() as { code: string }[]
  return rows.length > 0 && rows.every(r => SAMPLE_PRODUCTS.includes(r.code))
}

export async function createDemoAccounts() {
  if (!onlySampleData()) throw createError({ statusCode: 409, statusMessage: 'Demo accounts are only made with the sample data.' })
  const made: string[] = []
  for (const user of DEMO_USERS) {
    if (useDb().prepare('SELECT 1 FROM users WHERE username = ?').get(user.username)) continue
    const id = await createUser({ ...user, email: '', password: DEMO_PASSWORD })
    audit(null, { action: 'user_created', entity: 'user', entityId: id, newValue: { username: user.username, role: user.role }, reason: 'demo account, sample data only' })
    made.push(user.username)
  }
  if (made.length) log('info', 'demo accounts created (sample data only)', { users: made.join(', ') })
  return made
}
