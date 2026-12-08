// POST /api/setup/test-key - the Test key button. The key is never logged or stored here.
import { z } from 'zod'

const Body = z.object({ key: z.string().trim().max(300), model: z.string().trim().min(1).max(100), baseUrl: z.url().max(200) })

export default defineEventHandler(async (event) => {
  requireSetupAccess(event)
  const { key, model, baseUrl } = await validBody(event, Body)
  return testKey(key, baseUrl, model)
})
