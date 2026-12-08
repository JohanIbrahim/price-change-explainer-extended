// useAuth.js - who is signed in, shared by every page. The server checks the role again on every call.
export function useAuth() {
  const user = useState('user', () => null)
  async function refresh() {
    const headers = useRequestHeaders(['cookie'])
    const data = await $fetch('/api/auth/me', { headers })
    user.value = data.user
    return user.value
  }
  async function logout() {
    await $fetch('/api/auth/logout', { method: 'POST' })
    user.value = null
    await navigateTo('/login')
  }
  return { user, refresh, logout }
}

// The page each role lands on after sign-in
export const HOME = { supplier: '/supplier', item_manager: '/manager', procurement: '/procurement', admin: '/admin' }

// Turn a server error into one plain sentence for the page
export function errorText(error) {
  return error?.data?.statusMessage || error?.statusMessage || 'Something went wrong. Please try again.'
}
