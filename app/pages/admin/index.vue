<script setup>
useSeoMeta({ title: 'Accounts – Price Change Explainer' })

const { data: users, status, error: loadError, refresh } = await useFetch('/api/admin/users')
const blank = { username: '', displayName: '', email: '', role: 'supplier', supplierCode: '', password: '' }
const form = reactive({ ...blank })
const message = ref('')
const error = ref('')
const busy = ref(false)

async function create() {
  error.value = message.value = ''
  if (form.password.length < 12) {
    error.value = 'The password must be at least 12 characters.'
    return
  }
  if (form.role === 'supplier' && !form.supplierCode) {
    error.value = 'A supplier account needs a supplier code.'
    return
  }
  busy.value = true
  try {
    await $fetch('/api/admin/users', { method: 'POST', body: form })
    message.value = `Account ${form.username} created. Give the password to the person privately.`
    Object.assign(form, blank)
    await refresh()
  }
  catch (e) {
    error.value = errorText(e)
  }
  finally {
    busy.value = false
  }
}

async function setStatus(u, action) {
  const reason = window.prompt(`Reason to ${action} ${u.username}:`)
  if (!reason) return
  try {
    await $fetch(`/api/admin/users/${u.id}/status`, { method: 'POST', body: { action, reason } })
    await refresh()
  }
  catch (e) {
    error.value = errorText(e)
  }
}
</script>

<template>
  <div>
    <h1>Accounts</h1>
    <section class="card">
      <h2>Create an account</h2>
      <form
        class="grid"
        novalidate
        @submit.prevent="create"
      >
        <div>
          <label for="u">User name</label><input
            id="u"
            v-model.trim="form.username"
            required
          >
        </div>
        <div>
          <label for="n">Name shown</label><input
            id="n"
            v-model.trim="form.displayName"
            required
          >
        </div>
        <div>
          <label for="e">Work e-mail (optional)</label><input
            id="e"
            v-model.trim="form.email"
            type="email"
          >
        </div>
        <div>
          <label for="r">Role</label>
          <select
            id="r"
            v-model="form.role"
          >
            <option value="supplier">
              Supplier
            </option>
            <option value="item_manager">
              Item manager
            </option>
            <option value="procurement">
              Procurement
            </option>
            <option value="admin">
              Administrator
            </option>
          </select>
        </div>
        <div v-if="form.role === 'supplier'">
          <label for="s">Supplier code (from SAP)</label><input
            id="s"
            v-model.trim="form.supplierCode"
          >
        </div>
        <div>
          <label for="p">Starting password (12+ characters)</label><input
            id="p"
            v-model="form.password"
            type="password"
            autocomplete="new-password"
            required
          >
        </div>
        <div class="full">
          <p
            v-if="error"
            class="error"
            role="alert"
          >
            {{ error }}
          </p>
          <p
            v-if="message"
            class="ok"
            role="status"
          >
            {{ message }}
          </p>
          <button
            type="submit"
            :disabled="busy"
          >
            {{ busy ? 'Creating…' : 'Create account' }}
          </button>
        </div>
      </form>
    </section>

    <section class="card">
      <h2>All accounts</h2>
      <p v-if="status === 'pending'">
        Loading accounts…
      </p>
      <p
        v-else-if="loadError"
        class="error"
        role="alert"
      >
        Accounts could not be loaded. {{ errorText(loadError) }}
      </p>
      <p v-else-if="!users?.length">
        No accounts yet.
      </p>
      <div
        v-else
        class="table-wrap"
      >
        <table>
          <thead>
            <tr>
              <th scope="col">
                User
              </th><th scope="col">
                Role
              </th><th scope="col">
                Supplier
              </th><th scope="col">
                State
              </th><th scope="col">
                Actions
              </th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="u in users"
              :key="u.id"
            >
              <td>{{ u.username }}<br><small>{{ u.displayName }}</small></td>
              <td>{{ u.role.replace('_', ' ') }}</td>
              <td>{{ u.supplierCode || '–' }}</td>
              <td>{{ u.active ? (u.lockedUntil ? 'locked' : 'active') : 'disabled' }}</td>
              <td class="actions">
                <button
                  v-if="u.active"
                  type="button"
                  class="secondary"
                  @click="setStatus(u, 'disable')"
                >
                  Disable
                </button>
                <button
                  v-else
                  type="button"
                  class="secondary"
                  @click="setStatus(u, 'enable')"
                >
                  Enable
                </button>
                <button
                  v-if="u.lockedUntil"
                  type="button"
                  class="secondary"
                  @click="setStatus(u, 'unlock')"
                >
                  Unlock
                </button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>
  </div>
</template>
