// POST /api/products/:code/explain {date} - staff: the AI answer for one product, or the answer without AI (PR-12).
// The numbers on the page come from the costing; the AI only explains which reasons belong to which changed item.
import { z } from 'zod'

const Body = z.object({ date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Choose a date.').optional() })

export default defineEventHandler(async (event) => {
  const user = requireUser(event, ['procurement', 'item_manager'])
  const code = z.string().regex(/^\d{6}$/).safeParse(getRouterParam(event, 'code'))
  if (!code.success) throw createError({ statusCode: 400, statusMessage: 'Choose a product.' })
  const { date } = await validBody(event, Body)
  const view = productView(code.data, date ?? todayMYT())
  if (!view) throw createError({ statusCode: 404, statusMessage: 'No such product in the imported SAP data.' })
  return explainProduct(user, view, event.context.requestId)
})
