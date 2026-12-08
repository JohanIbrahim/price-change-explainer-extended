// POST /api/admin/users - admin only. Creates an account; the admin gives the password to the person privately.
export default defineEventHandler(async (event) => {
  requireUser(event, ['admin'])
  const input = await readValidatedBody(event, NewUser.parse)
  const id = await createUser(input)
  audit(event, { action: 'user_created', entity: 'user', entityId: id,
    newValue: { username: input.username, role: input.role, supplierCode: input.supplierCode || null } })
  return { id }
})
