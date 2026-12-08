// 02.limits.ts - API rate limit per person (or address when signed out), request size limit, and a same-origin check on changes (PR-10, PR-11).
const MAX_BODY = 64 * 1024

export default defineEventHandler((event) => {
  if (!event.path.startsWith('/api/')) return
  // counted per signed-in person (many people may share one office address), else per address
  const ip = getRequestIP(event, { xForwardedFor: useRuntimeConfig().trustProxy }) || 'local'
  const who = currentUser(event)
  if (!allow(who ? `api:user:${who.id}` : `api:${ip}`, Number(useRuntimeConfig().apiRatePerMinute), 60_000)) {
    throw createError({ statusCode: 429, statusMessage: 'Too many requests. Please wait a minute and try again.' })
  }
  if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(event.method)) {
    const length = Number(getRequestHeader(event, 'content-length') || 0)
    if (length > MAX_BODY) throw createError({ statusCode: 413, statusMessage: 'The request is too large.' })
    // cookies are sameSite=strict; this also refuses a form posted from another site
    const origin = getRequestHeader(event, 'origin')
    const host = getRequestHeader(event, 'x-forwarded-host') || getRequestHeader(event, 'host')
    if (origin && host && new URL(origin).host !== host) {
      throw createError({ statusCode: 403, statusMessage: 'Request from another site refused.' })
    }
  }
})
