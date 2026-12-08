// GET /api/health - anyone. The app and its database (PR-2). No secrets, no counts of personal data.
export default defineEventHandler((event) => {
  if (!isReady()) {
    setResponseStatus(event, 503)
    return { status: 'starting', time: new Date().toISOString() }
  }
  try {
    const row = useDb().prepare('SELECT COUNT(*) AS n FROM schema_migrations').get() as { n: number }
    return { status: 'ok', database: 'ok', migrations: row.n, ai: useRuntimeConfig().llmApiKey ? 'configured' : 'not configured (fallback answers)', time: new Date().toISOString() }
  }
  catch (error) {
    log('error', 'health check failed', { requestId: event.context.requestId, error: String(error) })
    setResponseStatus(event, 503)
    return { status: 'error', database: 'unavailable', time: new Date().toISOString() }
  }
})
