// create-user.mjs - make an account from the command line (runbook), e.g. when the only admin is locked out.
// Usage: npm run create-user -- <username> <role> [supplierCode]   (the password is read from PCX_NEW_PASSWORD)
// The app's migrations must have run once (start the app first).
import { DatabaseSync } from 'node:sqlite'
import { resolve } from 'node:path'
import bcrypt from 'bcryptjs'

const [username, role, supplierCode] = process.argv.slice(2)
const password = process.env.PCX_NEW_PASSWORD || ''
const ROLES = ['supplier', 'item_manager', 'procurement', 'admin']
if (!username || !ROLES.includes(role)) {
  console.error(`Usage: npm run create-user -- <username> <${ROLES.join('|')}> [supplierCode]`)
  process.exit(1)
}
if (password.length < 12 || !/\d/.test(password) || !/[A-Za-z]/.test(password)) {
  console.error('Set PCX_NEW_PASSWORD to 12+ characters with letters and a number.')
  process.exit(1)
}
const db = new DatabaseSync(resolve(process.env.NUXT_DATABASE_PATH || '.data/pcx.sqlite'))
const result = db.prepare(`INSERT INTO users (username, display_name, role, supplier_code, password_hash) VALUES (?, ?, ?, ?, ?)`)
  .run(username, username, role, role === 'supplier' ? supplierCode : null, bcrypt.hashSync(password, 12))
db.prepare(`INSERT INTO audit_log (actor, action, entity, entity_id, new_value, reason) VALUES ('system', 'user_created', 'user', ?, ?, 'command line')`)
  .run(String(result.lastInsertRowid), JSON.stringify({ username, role }))
console.log(`Account ${username} (${role}) created.`)
