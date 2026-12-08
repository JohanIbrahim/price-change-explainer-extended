// POST /api/supplier/submissions - supplier only: a new price with its reason (PR-8, PR-10).
export default defineEventHandler(async (event) => {
  const user = requireUser(event, ['supplier'])
  const input = await validBody(event, NewSubmission)
  return createSubmission(event, user, input)
})
