// GET /api/products/:code?date=YYYY-MM-DD - staff: the product re-costed on that day (default today, Malaysia time) with
// SAP prices plus approved submissions, compared with today's SAP cost (CS03) and last year's BOM. All maths in code.
import { z } from 'zod'

export default defineEventHandler((event) => {
  requireUser(event, ['procurement', 'item_manager', 'admin'])
  const code = z.string().regex(/^\d{6}$/).safeParse(getRouterParam(event, 'code'))
  if (!code.success) throw createError({ statusCode: 400, statusMessage: 'Choose a product.' })
  const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).catch(todayMYT()).parse(getQuery(event).date)
  const view = productView(code.data, day)
  if (!view) throw createError({ statusCode: 404, statusMessage: 'No such product in the imported SAP data.' })
  return view
})
