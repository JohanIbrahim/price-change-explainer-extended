// ready.ts - Nitro answers requests before an async startup plugin has finished. Until startup is done
// (migrations, first administrator, first legacy import), /api/health says "starting" and other requests wait.
let done = false
let markDone: () => void = () => {}
export const startupDone = new Promise<void>(resolve => (markDone = resolve))
export const isReady = () => done
export function markReady() {
  done = true
  markDone()
}
