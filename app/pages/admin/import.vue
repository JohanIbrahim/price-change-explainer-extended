<script setup>
// Administrator: read the legacy export files again (read only) and check that our costing reproduces CS03.
useSeoMeta({ title: 'Legacy import – Price Change Explainer' })

const { data, status, error: loadError, refresh } = await useFetch('/api/import-status')
const busy = ref(false)
const error = ref('')
const message = ref('')

async function run() {
  error.value = message.value = ''
  busy.value = true
  try {
    const r = await $fetch('/api/admin/import', { method: 'POST' })
    message.value = `Imported ${r.counts.products} products and ${r.counts.conditions} prices. ${r.baselineOk ? 'Our costing reproduces CS03 for every product.' : 'Our costing does NOT reproduce CS03 for every product: see below.'}`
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
    <h1>Legacy import</h1>
    <p>
      Reads the SAP export files and the company workbooks (read only, never the SAP database). Run it after each new SAP export.
      Submissions and accounts are kept.
    </p>
    <button
      type="button"
      :disabled="busy"
      @click="run"
    >
      {{ busy ? 'Reading the files…' : 'Run the import now' }}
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
    <p v-else-if="!data.id">
      No import has run yet. Set NUXT_EXPORTS_DIR and NUXT_COMPANY_DIR, then run it.
    </p>
    <template v-else>
      <section class="card">
        <h2>Last run: {{ data.at.slice(0, 16).replace('T', ' ') }} UTC</h2>
        <p>
          {{ data.counts.products }} products, {{ data.counts.bomLines }} BOM lines, {{ data.counts.conditions }} SAP prices
          ({{ data.counts.exactPrices }} with the full price from the price list), {{ data.counts.vendors }} suppliers,
          {{ data.counts.materials }} items, {{ data.counts.oldBoms }} old BOMs, {{ data.counts.priceLists }} price lists.
        </p>
      </section>
      <section class="card">
        <h2>Does our costing reproduce SAP (CS03, {{ data.baseline?.costingDate }})?</h2>
        <p :class="data.baseline?.ok ? 'ok' : 'error'">
          {{ data.baseline?.ok ? 'Yes, every line of every product, to the last digit.' : 'No – submissions are not applied to the products below until this is fixed.' }}
        </p>
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th scope="col">
                  Product
                </th><th
                  scope="col"
                  class="num"
                >
                  Ours
                </th><th
                  scope="col"
                  class="num"
                >
                  CS03
                </th><th scope="col">
                  Result
                </th>
              </tr>
            </thead>
            <tbody>
              <tr
                v-for="(p, code) in data.baseline?.products"
                :key="code"
              >
                <td>{{ code }}</td>
                <td class="num">
                  {{ p.ours }}
                </td>
                <td class="num">
                  {{ p.sap }}
                </td>
                <td>{{ p.ok ? 'same' : p.diffs.join('; ') }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>
      <section class="card">
        <h2>Flagged, not dropped ({{ data.flags.length }})</h2>
        <ul>
          <li
            v-for="(f, i) in data.flags"
            :key="i"
          >
            <strong>{{ f.kind.replaceAll('_', ' ') }}</strong>: {{ f.detail }} <small>{{ f.source }}</small>
          </li>
        </ul>
      </section>
    </template>
  </div>
</template>
