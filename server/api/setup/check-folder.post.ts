// POST /api/setup/check-folder - reads a chosen folder (read only) and says what it found.
import { z } from 'zod'

const Body = z.object({ kind: z.enum(['exports', 'company']), path: z.string().trim().max(500) })

export default defineEventHandler(async (event) => {
  requireSetupAccess(event)
  const { kind, path } = await validBody(event, Body)
  return checkFolder(kind, path)
})
