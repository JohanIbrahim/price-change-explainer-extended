// rateLimit.ts - a fixed-window counter kept in memory (one server process; see runbook for scaling).
const windows = new Map<string, { start: number, count: number }>()

/** true when this key may go ahead; false when it used up `limit` calls in the last `ms` milliseconds. */
export function allow(key: string, limit: number, ms: number): boolean {
  const now = Date.now()
  const w = windows.get(key)
  if (!w || now - w.start > ms) {
    windows.set(key, { start: now, count: 1 })
    return true
  }
  w.count += 1
  return w.count <= limit
}

export function resetLimits() {
  windows.clear()
}
