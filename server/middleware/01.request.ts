// 01.request.ts - give every request an ID, log it when it finishes, and set the security headers (PR-2, PR-11).
import { randomUUID } from 'node:crypto'

export default defineEventHandler(async (event) => {
  const id = randomUUID()
  const started = performance.now()
  event.context.requestId = id
  setResponseHeaders(event, {
    'X-Request-Id': id,
    'Content-Security-Policy': 'default-src \'self\'; script-src \'self\' \'unsafe-inline\'; style-src \'self\' \'unsafe-inline\'; img-src \'self\' data:; connect-src \'self\'; frame-ancestors \'none\'; base-uri \'self\'; form-action \'self\'; object-src \'none\'',
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'same-origin',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
    'Cross-Origin-Opener-Policy': 'same-origin',
  })
  if (useRuntimeConfig().cookieSecure) setResponseHeader(event, 'Strict-Transport-Security', 'max-age=31536000')
  if (!isReady() && !event.path.startsWith('/api/health')) await startupDone
  event.node.res.on('finish', () => {
    const path = event.path.split('?')[0] ?? ''
    if (path.startsWith('/_nuxt/')) return
    log('info', 'request', {
      requestId: id, method: event.method, path, status: event.node.res.statusCode,
      ms: Math.round(performance.now() - started), user: event.context.user?.username,
    })
  })
})
