// backup.mjs - a consistent copy of the live database while the app keeps running (PR-5).
// VACUUM INTO writes a complete, compacted copy in one step. Usage: npm run backup [-- folder]
import { DatabaseSync } from 'node:sqlite'
import { mkdirSync, statSync } from 'node:fs'
import { join, resolve } from 'node:path'

const source = resolve(process.env.NUXT_DATABASE_PATH || '.data/pcx.sqlite')
const folder = resolve(process.argv[2] || process.env.BACKUP_DIR || 'backups')
mkdirSync(folder, { recursive: true })
const stamp = new Date().toISOString().replace(/[:.]/g, '-')
const target = join(folder, `pcx-${stamp}.sqlite`)

const db = new DatabaseSync(source, { readOnly: true })
db.exec(`VACUUM INTO '${target.replaceAll('\'', '\'\'')}'`)
db.close()
const check = new DatabaseSync(target, { readOnly: true })
const ok = check.prepare('PRAGMA integrity_check').get()
const counts = check.prepare('SELECT (SELECT COUNT(*) FROM users) AS users, (SELECT COUNT(*) FROM audit_log) AS audit').get()
check.close()
console.log(JSON.stringify({ msg: 'backup written', file: target, bytes: statSync(target).size, integrity: Object.values(ok)[0], ...counts }))
