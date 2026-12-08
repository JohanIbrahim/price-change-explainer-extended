<script setup>
useSeoMeta({ title: 'Sign in – Price Change Explainer' })
const { user } = useAuth()

const form = reactive({ username: '', password: '' })
const busy = ref(false)
const error = ref('')

async function signIn() {
  error.value = ''
  if (!form.username || !form.password) {
    error.value = 'Enter your user name and password.'
    return
  }
  busy.value = true
  try {
    user.value = await $fetch('/api/auth/login', { method: 'POST', body: form })
    await navigateTo(HOME[user.value.role])
  }
  catch (e) {
    error.value = errorText(e)
  }
  finally {
    busy.value = false
  }
}
</script>

<template>
  <section class="card narrow">
    <h1>Sign in</h1>
    <form
      novalidate
      @submit.prevent="signIn"
    >
      <label for="username">User name</label>
      <input
        id="username"
        v-model.trim="form.username"
        autocomplete="username"
        required
      >
      <label for="password">Password</label>
      <input
        id="password"
        v-model="form.password"
        type="password"
        autocomplete="current-password"
        required
      >
      <p
        v-if="error"
        class="error"
        role="alert"
      >
        {{ error }}
      </p>
      <button
        type="submit"
        :disabled="busy"
      >
        {{ busy ? 'Signing in…' : 'Sign in' }}
      </button>
    </form>
  </section>
</template>
