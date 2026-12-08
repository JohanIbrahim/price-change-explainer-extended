// restore.mjs - put a backup back. STOP THE APP FIRST (docker compose stop app). Usage: npm run restore -- <backup file>
// The current database is kept as <name>.before-restore-<time> so a restore can itself be undone.
import { DatabaseSync } from 'node:sqlite'
import { copyFileSync, existsSync, renameSync, rmSync } from 'node:fs'
import { resolve } from 'node:path'

const backup = process.argv[2] && resolve(process.argv[2])
const target = resolve(process.env.NUXT_DATABASE_PATH || '.data/pcx.sqlite')
if (!backup || !existsSync(backup)) {
  console.error('Give the backup file: npm run restore -- backups/pcx-....sqlite')
  process.exit(1)
}
const test = new DatabaseSync(backup, { readOnly: true })
const integrity = Object.values(test.prepare('PRAGMA integrity_check').get())[0]
test.close()
if (integrity !== 'ok') {
  console.error(`The backup failed its integrity check (${integrity}); nothing was changed.`)
  process.exit(1)
}
if (existsSync(target)) renameSync(target, `${target}.before-restore-${Date.now()}`)
for (const extra of ['-wal', '-shm']) rmSync(target + extra, { force: true })
copyFileSync(backup, target)
console.log(JSON.stringify({ msg: 'restored', from: backup, to: target }))
