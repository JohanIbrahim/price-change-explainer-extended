// db.ts - one SQLite file (PR-3). node:sqlite is built into Node.js 22.13+, so nothing native to compile.
// Migrations in server/db/migrations run once each, in file-name order, and are recorded in schema_migrations.
import { DatabaseSync } from 'node:sqlite'
import { mkdirSync, readdirSync, readFileSync, existsSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'

let db: DatabaseSync | null = null

export function dbPath(): string {
  return resolve(process.env.NUXT_DATABASE_PATH || '.data/pcx.sqlite')
}

function migrationsDir(): string {
  // source checkout, Docker image and installer all copy the folder next to the server
  const candidates = [process.env.NUXT_MIGRATIONS_DIR, 'server/db/migrations', 'migrations', join(process.cwd(), '.output/migrations')]
  const found = candidates.find(p => p && existsSync(p))
  if (!found) throw new Error('Migrations folder not found (set NUXT_MIGRATIONS_DIR)')
  return found
}

export function migrate(conn: DatabaseSync): string[] {
  conn.exec('CREATE TABLE IF NOT EXISTS schema_migrations (name TEXT PRIMARY KEY, applied_at TEXT NOT NULL)')
  const done = new Set((conn.prepare('SELECT name FROM schema_migrations').all() as { name: string }[]).map(r => r.name))
  const applied: string[] = []
  for (const name of readdirSync(migrationsDir()).filter((f: string) => f.endsWith('.sql')).sort()) {
    if (done.has(name)) continue
    const sql = readFileSync(join(migrationsDir(), name), 'utf8')
    conn.exec('BEGIN')
    try {
      conn.exec(sql)
      conn.prepare('INSERT INTO schema_migrations (name, applied_at) VALUES (?, ?)').run(name, new Date().toISOString())
      conn.exec('COMMIT')
      applied.push(name)
    }
    catch (error) {
      conn.exec('ROLLBACK')
      throw error
    }
  }
  return applied
}

export function openDb(path = dbPath()): DatabaseSync {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true })
  const conn = new DatabaseSync(path)
  conn.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;')
  migrate(conn)
  return conn
}

export function useDb(): DatabaseSync {
  if (!db) db = openDb()
  return db
}

export function closeDb() {
  db?.close()
  db = null
}

/** Run several statements as one unit: all are saved, or none. */
export function inTransaction<T>(work: () => T): T {
  const conn = useDb()
  conn.exec('BEGIN IMMEDIATE')
  try {
    const result = work()
    conn.exec('COMMIT')
    return result
  }
  catch (error) {
    conn.exec('ROLLBACK')
    throw error
  }
}
