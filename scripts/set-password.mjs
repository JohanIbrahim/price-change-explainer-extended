// set-password.mjs - give an account a new password (runbook: forgotten password, or rotating the admin password).
// Usage: npm run set-password -- <username>   (the new password is read from PCX_NEW_PASSWORD, never from the command line)
// Also unlocks the account and signs it out everywhere.
import { DatabaseSync } from 'node:sqlite'
import { resolve } from 'node:path'
import bcrypt from 'bcryptjs'

const [username] = process.argv.slice(2)
const password = process.env.PCX_NEW_PASSWORD || ''
if (!username) {
  console.error('Usage: npm run set-password -- <username>   (set PCX_NEW_PASSWORD first)')
  process.exit(1)
}
if (password.length < 12 || !/\d/.test(password) || !/[A-Za-z]/.test(password) || password.toLowerCase().includes(username.toLowerCase())) {
  console.error('Set PCX_NEW_PASSWORD to 12+ characters with letters and a number, not containing the user name.')
  process.exit(1)
}
const db = new DatabaseSync(resolve(process.env.NUXT_DATABASE_PATH || '.data/pcx.sqlite'))
const user = db.prepare('SELECT id FROM users WHERE username = ?').get(username)
if (!user) {
  console.error(`No account ${username}.`)
  process.exit(1)
}
db.exec('BEGIN')
db.prepare('UPDATE users SET password_hash = ?, failed_logins = 0, locked_until = NULL WHERE id = ?').run(bcrypt.hashSync(password, 12), user.id)
db.prepare('DELETE FROM sessions WHERE user_id = ?').run(user.id)
db.prepare(`INSERT INTO audit_log (actor, action, entity, entity_id, reason) VALUES ('system', 'password_set', 'user', ?, 'command line')`).run(String(user.id))
db.exec('COMMIT')
console.log(`New password set for ${username}; signed out everywhere.`)
