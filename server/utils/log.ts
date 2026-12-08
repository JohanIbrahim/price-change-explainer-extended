// log.ts - structured JSON logs to the console, one line each, with the request ID (PR-2).
// Never log passwords, cookies, keys, supplier reasons or e-mail addresses (PR-11).
const SECRET_KEYS = /pass|token|cookie|secret|key|authorization|email|reason/i
const COUNTS = new Set(['tokensIn', 'tokensOut']) // AI token counts are numbers, not secrets

function clean(fields: Record<string, unknown>) {
  const out: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(fields)) out[k] = SECRET_KEYS.test(k) && !(COUNTS.has(k) && typeof v === 'number') ? '[hidden]' : v
  return out
}

export function log(level: 'info' | 'warn' | 'error', msg: string, fields: Record<string, unknown> = {}) {
  const line = JSON.stringify({ time: new Date().toISOString(), level, msg, ...clean(fields) })
  if (level === 'error') console.error(line)
  else console.log(line)
}
