// auth.global.js - first run: the setup pop-up comes before anything else. Otherwise send signed-out visitors to
// the sign-in page. This only hides pages; the real check is requireUser() in every server route.
const OPEN = ['/login', '/setup']

export default defineNuxtRouteMiddleware(async (to) => {
  const { user, refresh } = useAuth()
  if (user.value === null) await refresh()
  if (!user.value && to.path !== '/setup') {
    const setup = useState('setupNeeded', () => null)
    if (setup.value !== false) setup.value = (await $fetch('/api/setup', { headers: useRequestHeaders(['cookie']) })).needed
    if (setup.value) return navigateTo('/setup')
  }
  if (!user.value && !OPEN.includes(to.path)) return navigateTo('/login')
  if (user.value && (to.path === '/' || to.path === '/login')) return navigateTo(HOME[user.value.role])
})
