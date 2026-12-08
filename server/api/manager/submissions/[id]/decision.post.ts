// POST /api/manager/submissions/:id/decision - item manager: approve, or reject with a reason for the supplier (PR-8).
import { z } from 'zod'

export default defineEventHandler(async (event) => {
  const user = requireUser(event, ['item_manager'])
  const id = z.coerce.number().int().positive().parse(getRouterParam(event, 'id'))
  return decide(event, user, id, await validBody(event, Decision))
})
