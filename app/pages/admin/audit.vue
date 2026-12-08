<script setup>
// Administrator: the audit trail. The database refuses to change or delete these records.
useSeoMeta({ title: 'Audit trail – Price Change Explainer' })

const rows = ref([])
const error = ref('')
const loading = ref(false)
const more = ref(true)

async function load() {
  loading.value = true
  try {
    const before = rows.value.at(-1)?.id
    const page = await $fetch('/api/admin/audit', { query: before ? { before } : {} })
    rows.value.push(...page)
    more.value = page.length === 100
  }
  catch (e) {
    error.value = errorText(e)
  }
  finally {
    loading.value = false
  }
}
await load()
</script>

<template>
  <div>
    <h1>Audit trail</h1>
    <p class="muted">
      Every sign-in, submission, decision, price change, export and import. Times are UTC.
    </p>
    <p
      v-if="error"
      class="error"
      role="alert"
    >
      {{ error }}
    </p>
    <div class="card table-wrap">
      <table>
        <thead>
          <tr>
            <th scope="col">
              When
            </th><th scope="col">
              Who
            </th><th scope="col">
              What
            </th><th scope="col">
              Old → new
            </th><th scope="col">
              Reason
            </th>
          </tr>
        </thead>
        <tbody>
          <tr
            v-for="r in rows"
            :key="r.id"
          >
            <td>{{ r.at.slice(0, 19).replace('T', ' ') }}</td>
            <td>{{ r.actor }}</td>
            <td>{{ r.action }}<br><small>{{ r.entity }} {{ r.entityId }}</small></td>
            <td><small>{{ r.oldValue || '–' }}<br>→ {{ r.newValue || '–' }}</small></td>
            <td>{{ r.reason }}</td>
          </tr>
        </tbody>
      </table>
    </div>
    <button
      v-if="more"
      type="button"
      :disabled="loading"
      @click="load"
    >
      {{ loading ? 'Loading…' : 'Show older' }}
    </button>
  </div>
</template>
