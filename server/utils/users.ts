// users.ts - create accounts. Used by the admin page, the first-run setup and scripts/create-user.mjs.
import { z } from 'zod'

export const NewUser = z.object({
  username: z.string().trim().min(3).max(40).regex(/^[a-zA-Z0-9._-]+$/, 'Use letters, numbers, dot, dash or underscore.'),
  displayName: z.string().trim().min(1).max(80),
  email: z.email().max(120).optional().or(z.literal('')),
  role: z.enum(['supplier', 'item_manager', 'procurement', 'admin']),
  supplierCode: z.string().trim().max(20).optional().or(z.literal('')),
  password: z.string().min(12).max(200),
})
export type NewUserInput = z.infer<typeof NewUser>

export async function createUser(input: NewUserInput): Promise<number> {
  const problem = passwordProblem(input.password, input.username)
  if (problem) throw createError({ statusCode: 400, statusMessage: problem })
  const db = useDb()
  const supplier = input.role === 'supplier' ? (input.supplierCode || '').trim() : null
  if (input.role === 'supplier') {
    if (!supplier) throw createError({ statusCode: 400, statusMessage: 'A supplier account needs a supplier code.' })
    const known = db.prepare('SELECT 1 FROM suppliers WHERE code = ?').get(supplier)
    if (!known) throw createError({ statusCode: 400, statusMessage: `Supplier ${supplier} is not in the imported SAP data.` })
  }
  if (db.prepare('SELECT 1 FROM users WHERE username = ?').get(input.username)) {
    throw createError({ statusCode: 409, statusMessage: 'That user name is already taken.' })
  }
  const result = db.prepare(`INSERT INTO users (username, display_name, email, role, supplier_code, password_hash)
    VALUES (?, ?, ?, ?, ?, ?)`).run(input.username, input.displayName, input.email || null, input.role, supplier,
    await hashPassword(input.password))
  return Number(result.lastInsertRowid)
}

export function userCount(): number {
  return (useDb().prepare('SELECT COUNT(*) AS n FROM users').get() as { n: number }).n
}
