<script setup>
// First-run pop-up (SUBMISSION.md 3.3) and, later, the administrator's Settings page.
// The server checks everything again and only answers on the computer that runs the app.
useSeoMeta({ title: 'Setup – Price Change Explainer' })
const { user } = useAuth()

// read in the browser, not during server rendering, so the server sees the real address of the request
const { data: state, refresh: reload } = await useFetch('/api/setup', { server: false })
const form = reactive({ key: '', model: '', baseUrl: '', useSample: false, demoAccounts: false, exportsDir: '', companyDir: '',
  username: '', displayName: '', email: '', password: '', again: '' })
const keyTest = ref(null) // { ok, message } for the key now in the field
const folders = reactive({ exports: null, company: null })
const busy = ref('')
const error = ref('')
const saved = ref(false)

watch(state, (s) => {
  if (!s || !s.local) return
  form.model = s.model
  form.baseUrl = s.baseUrl
  form.exportsDir = s.exportsDir
  form.companyDir = s.companyDir
  form.useSample = !s.exportsDir || s.usingSample
}, { immediate: true })
// a new key must be tested again
watch(() => [form.key, form.model, form.baseUrl], () => (keyTest.value = null))

const firstRun = computed(() => state.value?.needed)
const keyOk = computed(() => keyTest.value?.ok || (!firstRun.value && !form.key && state.value?.key))
const foldersOk = computed(() => form.useSample || (folders.exports?.ok && folders.company?.ok))
const canSave = computed(() => keyOk.value && foldersOk.value && !busy.value)

async function call(path, body) {
  return $fetch(path, { method: 'POST', body })
}

async function testKey() {
  busy.value = 'key'
  try {
    keyTest.value = await call('/api/setup/test-key', { key: form.key, model: form.model, baseUrl: form.baseUrl })
  }
  catch (e) {
    keyTest.value = { ok: false, message: errorText(e) }
  }
  finally {
    busy.value = ''
  }
}

async function checkFolder(kind) {
  const path = kind === 'exports' ? form.exportsDir : form.companyDir
  folders[kind] = await call('/api/setup/check-folder', { kind, path }).catch(e => ({ ok: false, message: errorText(e) }))
}

async function browse(kind) {
  busy.value = 'browse'
  try {
    const { path } = await call('/api/setup/browse', {})
    if (path) {
      if (kind === 'exports') form.exportsDir = path
      else form.companyDir = path
      await checkFolder(kind)
    }
  }
  finally {
    busy.value = ''
  }
}

async function waitForRestart() {
  // the launcher restarts the server with the new settings; wait until it answers again
  await new Promise(r => setTimeout(r, 1500))
  for (let i = 0; i < 60; i++) {
    try {
      await $fetch('/api/health')
      return
    }
    catch {
      await new Promise(r => setTimeout(r, 500))
    }
  }
}

async function save() {
  error.value = ''
  if (firstRun.value && !state.value.hasAdmin) {
    if (!form.username || !form.displayName || !form.password) {
      error.value = 'Fill in the administrator\'s user name, name and password.'
      return
    }
    if (form.password !== form.again) {
      error.value = 'The two passwords are not the same.'
      return
    }
  }
  busy.value = 'save'
  try {
    const result = await call('/api/setup', {
      key: form.key, model: form.model, baseUrl: form.baseUrl, useSample: form.useSample,
      exportsDir: form.exportsDir, companyDir: form.companyDir, demoAccounts: form.useSample && form.demoAccounts,
      admin: firstRun.value && !state.value.hasAdmin
        ? { username: form.username, displayName: form.displayName, email: form.email, password: form.password }
        : undefined,
    })
    if (result.restarting) await waitForRestart()
    saved.value = true
    form.key = ''
    form.password = form.again = ''
    await reload()
  }
  catch (e) {
    error.value = errorText(e)
  }
  finally {
    busy.value = ''
  }
}
</script>

<template>
  <section class="card setup">
    <h1>{{ firstRun ? 'Welcome – first-run setup' : 'Settings' }}</h1>
    <p v-if="!state">
      Loading…
    </p>
    <p
      v-else-if="!state.local"
      role="alert"
    >
      Settings can only be changed in a browser on the computer that runs the app.
    </p>
    <div
      v-else-if="saved"
      role="status"
    >
      <p class="ok">
        Saved. The system is using the new settings.
      </p>
      <NuxtLink :to="user ? '/admin' : '/login'">
        {{ user ? 'Back to the admin pages' : 'Sign in' }}
      </NuxtLink>
    </div>
    <p v-else-if="!firstRun && user?.role !== 'admin'">
      Setup is already done.
      <NuxtLink to="/login">
        Sign in
      </NuxtLink>
    </p>
    <form
      v-else
      novalidate
      @submit.prevent="save"
    >
      <h2>1. Your AI service key</h2>
      <p class="muted">
        The key is yours and the AI service charges your account (about US$0.002 per question).
        Get one at <a
          href="https://platform.openai.com/api-keys"
          target="_blank"
          rel="noopener"
        >platform.openai.com/api-keys</a>. It is kept only on this computer.
      </p>
      <label for="key">Key{{ state.key ? ` (saved: ${state.key}; leave empty to keep it)` : '' }}</label>
      <input
        id="key"
        v-model.trim="form.key"
        type="password"
        autocomplete="off"
        spellcheck="false"
      >
      <details>
        <summary>Advanced</summary>
        <label for="model">Model</label>
        <input
          id="model"
          v-model.trim="form.model"
        >
        <label for="baseUrl">AI service address</label>
        <input
          id="baseUrl"
          v-model.trim="form.baseUrl"
        >
      </details>
      <button
        type="button"
        class="secondary"
        :disabled="busy !== '' || (!form.key && !state.key)"
        @click="testKey"
      >
        {{ busy === 'key' ? 'Testing…' : 'Test key' }}
      </button>
      <p
        v-if="keyTest"
        :class="keyTest.ok ? 'ok' : 'error'"
        role="status"
      >
        {{ keyTest.message }}
      </p>

      <h2>2. The legacy system's files</h2>
      <div class="check">
        <input
          id="useSample"
          v-model="form.useSample"
          type="checkbox"
        >
        <label for="useSample">Use sample data (3 example products, to try the system)</label>
      </div>
      <div
        v-if="form.useSample && firstRun"
        class="check"
      >
        <input
          id="demoAccounts"
          v-model="form.demoAccounts"
          type="checkbox"
        >
        <label for="demoAccounts">Also create 3 demo accounts (supplier, item manager, procurement; password in the README)</label>
      </div>
      <template v-if="!form.useSample">
        <label for="exportsDir">Folder with the SAP export files</label>
        <div class="row">
          <input
            id="exportsDir"
            v-model.trim="form.exportsDir"
            @change="checkFolder('exports')"
          >
          <button
            type="button"
            class="secondary"
            :disabled="busy !== ''"
            @click="browse('exports')"
          >
            Browse…
          </button>
        </div>
        <p
          v-if="folders.exports"
          :class="folders.exports.ok ? 'ok' : 'error'"
          role="status"
        >
          {{ folders.exports.message }}
        </p>
        <label for="companyDir">Folder with the company's Excel files</label>
        <div class="row">
          <input
            id="companyDir"
            v-model.trim="form.companyDir"
            @change="checkFolder('company')"
          >
          <button
            type="button"
            class="secondary"
            :disabled="busy !== ''"
            @click="browse('company')"
          >
            Browse…
          </button>
        </div>
        <p
          v-if="folders.company"
          :class="folders.company.ok ? 'ok' : 'error'"
          role="status"
        >
          {{ folders.company.message }}
        </p>
      </template>

      <template v-if="firstRun && !state.hasAdmin">
        <h2>3. The first administrator</h2>
        <p class="muted">
          There is no default password. Choose one of at least 12 characters that you do not use anywhere else.
        </p>
        <label for="username">User name</label>
        <input
          id="username"
          v-model.trim="form.username"
          autocomplete="username"
        >
        <label for="displayName">Your name</label>
        <input
          id="displayName"
          v-model.trim="form.displayName"
          autocomplete="name"
        >
        <label for="email">Email (optional)</label>
        <input
          id="email"
          v-model.trim="form.email"
          type="email"
          autocomplete="email"
        >
        <label for="password">Password</label>
        <input
          id="password"
          v-model="form.password"
          type="password"
          autocomplete="new-password"
        >
        <label for="again">Password again</label>
        <input
          id="again"
          v-model="form.again"
          type="password"
          autocomplete="new-password"
        >
      </template>

      <p
        v-if="error"
        class="error"
        role="alert"
      >
        {{ error }}
      </p>
      <p
        v-if="!canSave && !busy"
        class="muted"
      >
        {{ !keyOk ? 'Test the key first.' : 'Choose both folders, or use the sample data.' }}
      </p>
      <button
        type="submit"
        :disabled="!canSave"
      >
        {{ busy === 'save' ? 'Saving and starting…' : 'Save and start' }}
      </button>
    </form>
  </section>
</template>

<style scoped>
.setup { max-width: 640px; margin: 24px auto; }
.row { display: flex; gap: 8px; align-items: center; }
.row button { margin: 0; white-space: nowrap; }
.check { display: flex; gap: 8px; align-items: center; }
.check input { width: auto; }
.check label { margin: 0; }
</style>
