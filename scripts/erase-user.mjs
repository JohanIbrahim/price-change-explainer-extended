// erase-user.mjs - erase a person's details when they leave or ask (PDPA, docs/data_protection.md).
// It can run while the app runs. Usage: npm run erase-user -- <username> "<reason>"
// The account must be disabled first (admin page). Name and email are erased and the password removed, so the account
// can never sign in again. The user name stays, because submissions, decisions and the audit trail must still say who
// did what (that record is kept for the company's accounting, see the document).
import { DatabaseSync } from 'node:sqlite'
import { resolve } from 'node:path'

const [username, reason] = process.argv.slice(2)
if (!username || !reason) {
  console.error('Usage: npm run erase-user -- <username> "<reason, e.g. supplier contract ended>"')
  process.exit(1)
}
const db = new DatabaseSync(resolve(process.env.NUXT_DATABASE_PATH || '.data/pcx.sqlite'))
const user = db.prepare('SELECT id, active FROM users WHERE username = ?').get(username)
if (!user) {
  console.error(`No account ${username}.`)
  process.exit(1)
}
if (user.active) {
  console.error('Disable the account on the admin page first, so the person is signed out everywhere.')
  process.exit(1)
}
db.exec('BEGIN')
db.prepare(`UPDATE users SET display_name = 'erased', email = NULL, password_hash = '!erased' WHERE id = ?`).run(user.id)
db.prepare('DELETE FROM sessions WHERE user_id = ?').run(user.id)
db.prepare('DELETE FROM outbox WHERE to_user_id = ?').run(user.id)
db.prepare(`INSERT INTO audit_log (actor, action, entity, entity_id, reason) VALUES ('system', 'personal_data_erased', 'user', ?, ?)`)
  .run(String(user.id), reason)
db.exec('COMMIT')
console.log(`Personal details of ${username} erased.`)
