// Starts the real production build (.output) on a free port with a fresh temporary database.
// Run `npm run build` first. No AI key is set, so no test calls the AI service.
import { spawn, type ChildProcess } from 'node:child_process'
import { mkdtempSync } from 'node:fs'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

export const ADMIN = { username: 'testadmin', password: 'Test-only-admin-123' }

function freePort(): Promise<number> {
  return new Promise((resolve) => {
    const s = createServer().listen(0, () => {
      const port = (s.address() as any).port
      s.close(() => resolve(port))
    })
  })
}

export async function startServer(extraEnv: Record<string, string> = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'pcx-test-'))
  const port = await freePort()
  const dbFile = join(dir, 'test.sqlite')
  const child: ChildProcess = spawn(process.execPath, ['.output/server/index.mjs'], {
    env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', NUXT_DATABASE_PATH: dbFile,
      NUXT_ADMIN_USERNAME: ADMIN.username, NUXT_ADMIN_PASSWORD: ADMIN.password, NUXT_LLM_API_KEY: '',
      NUXT_API_RATE_PER_MINUTE: '5000', NUXT_LOGIN_RATE_PER_MINUTE: '200', ...extraEnv },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  let output = ''
  child.stdout!.on('data', d => (output += d))
  child.stderr!.on('data', d => (output += d))
  const base = `http://127.0.0.1:${port}`
  for (let i = 0; i < 100; i++) {
    try {
      if ((await fetch(`${base}/api/health`)).ok) break
    }
    catch { /* not up yet */ }
    await new Promise(r => setTimeout(r, 150))
  }
  return { base, dbFile, dir, logs: () => output, stop: () => child.kill() }
}

/** A tiny cookie-keeping client, like one browser tab. */
export function client(base: string) {
  let cookie = ''
  async function call(path: string, options: { method?: string, body?: unknown } = {}) {
    const res = await fetch(base + path, {
      method: options.method || (options.body ? 'POST' : 'GET'),
      headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}) },
      body: options.body ? JSON.stringify(options.body) : undefined,
    })
    const set = res.headers.get('set-cookie')
    if (set) cookie = set.split(';')[0]
    const text = await res.text()
    let data: any = text
    try {
      data = JSON.parse(text)
    }
    catch {
      // not JSON
    }
    return { status: res.status, data, headers: res.headers }
  }
  return { call, login: (username: string, password: string) => call('/api/auth/login', { body: { username, password } }) }
}
