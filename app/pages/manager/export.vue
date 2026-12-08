<script setup>
// Item manager: approved prices go into SAP by hand (ME12), from this file. We never write to SAP's database.
useSeoMeta({ title: 'SAP export – Price Change Explainer' })

const { data, status, error: loadError, refresh } = await useFetch('/api/manager/exports')
const error = ref('')
const message = ref('')
const busy = ref(false)

async function make() {
  error.value = message.value = ''
  busy.value = true
  try {
    const made = await $fetch('/api/manager/exports', { method: 'POST' })
    message.value = `File ${made.filename} made with ${made.rows} price(s).`
    await refresh()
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
  <div>
    <h1>Export approved prices for SAP</h1>
    <p>
      Each file lists approved prices in the same layout as SAP's condition list (decimal comma, 10-digit vendor,
      18-digit material). Enter them in SAP with ME12 (condition PB00). After the next SAP export, the legacy import picks them up.
    </p>
    <p v-if="status === 'pending'">
      Loading…
    </p>
    <p
      v-else-if="loadError"
      class="error"
      role="alert"
    >
      {{ errorText(loadError) }}
    </p>
    <template v-else>
      <section class="card">
        <p><strong>{{ data.waiting }}</strong> approved price(s) not yet exported.</p>
        <button
          type="button"
          :disabled="busy || !data.waiting"
          @click="make"
        >
          {{ busy ? 'Making the file…' : 'Make the export file' }}
        </button>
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
      </section>
      <section class="card">
        <h2>Files made so far</h2>
        <p v-if="!data.files.length">
          None yet.
        </p>
        <ul v-else>
          <li
            v-for="f in data.files"
            :key="f.id"
          >
            <a :href="`/api/manager/exports/${f.id}`">{{ f.filename }}</a> – {{ f.rows }} price(s), {{ f.createdAt.slice(0, 16).replace('T', ' ') }} UTC by {{ f.createdBy }}
          </li>
        </ul>
      </section>
    </template>
  </div>
</template>
