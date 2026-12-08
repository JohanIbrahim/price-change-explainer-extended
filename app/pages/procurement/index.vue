<script setup>
// Procurement: one product re-costed with approved prices, against today's SAP cost and last year's BOM,
// which items moved and how much each contributes, then the AI's explanation of why (or the answer without AI).
useSeoMeta({ title: 'Why did the price change? – Price Change Explainer' })

const route = useRoute()
const { data: products, error: productsError } = await useFetch('/api/products')
const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kuala_Lumpur' }).format(new Date())
const product = ref(String(route.query.product || products.value?.[0]?.code || ''))
const day = ref(String(route.query.date || today))
const { data: view, status, error: viewError } = await useFetch(() => `/api/products/${product.value}`, { query: { date: day }, immediate: !!product.value, watch: [product, day] })

const answer = ref(null)
const asking = ref(false)
const seconds = ref(0)
const askError = ref('')
watch([product, day], () => (answer.value = null))

async function explain() {
  askError.value = ''
  answer.value = null
  asking.value = true
  seconds.value = 0
  const timer = setInterval(() => seconds.value++, 1000)
  try {
    answer.value = await $fetch(`/api/products/${product.value}/explain`, { method: 'POST', body: { date: day.value } })
  }
  catch (e) {
    askError.value = errorText(e)
  }
  finally {
    clearInterval(timer)
    asking.value = false
  }
}

const money = v => (v === null || v === undefined ? '–' : Number(v).toFixed(4))
const signed = v => (v === null || v === undefined ? '–' : `${Number(v) > 0 ? '+' : ''}${Number(v).toFixed(4)}`)
const dir = v => (!v || Number(v) === 0 ? '' : Number(v) > 0 ? 'up' : 'down')
const changed = computed(() => view.value?.rows.filter(r => r.directionVsOld !== 'same' || (r.vsSap && Number(r.vsSap) !== 0)) ?? [])
const nameOf = code => view.value?.rows.find(r => r.item === code)?.name ?? ''
const why = {
  no_key: 'No AI key is set, so this is the answer without AI.',
  no_reasons: 'No usable supplier reason was found for the changed items, so there was nothing for the AI to explain.',
  user_limit: 'You have reached your hourly limit of AI answers. This is the answer without AI.',
  daily_cap: 'Today\'s AI budget is used up. This is the answer without AI.',
  timeout: 'The AI did not answer in time. This is the answer without AI.',
  key_rejected: 'The AI service refused the key. An administrator can enter a new key under Settings. This is the answer without AI.',
  ai_explained_nothing: 'The AI answer did not explain any item, so the supplier reasons are shown as written.',
}
</script>

<template>
  <div>
    <h1>Why did the price change?</h1>
    <p
      v-if="productsError"
      class="error"
      role="alert"
    >
      {{ errorText(productsError) }}
    </p>
    <p v-else-if="!products?.length">
      No products yet. An administrator must run the legacy import first.
    </p>
    <form
      v-else
      class="grid"
      @submit.prevent
    >
      <div>
        <label for="product">Product</label>
        <select
          id="product"
          v-model="product"
        >
          <option
            v-for="p in products"
            :key="p.code"
            :value="p.code"
          >
            {{ p.code }} – {{ p.name }}
          </option>
        </select>
      </div>
      <div>
        <label for="day">Cost on (Malaysia time)</label>
        <input
          id="day"
          v-model="day"
          type="date"
        >
        <small>Approved prices count from their start date. Pick a later date to see prices that start later.</small>
      </div>
    </form>

    <p v-if="status === 'pending'">
      Costing the product…
    </p>
    <p
      v-else-if="viewError"
      class="error"
      role="alert"
    >
      {{ errorText(viewError) }}
    </p>
    <template v-else-if="view">
      <p
        v-if="view.submissionsBlocked"
        class="flag"
        role="alert"
      >
        Our costing does not yet reproduce SAP's CS03 for this product, so submitted prices are not applied. Ask the administrator to check the legacy import.
      </p>
      <p
        v-else
        class="ok"
      >
        Checked: with SAP's own prices our costing gives exactly CS03's {{ view.baseline?.sap }} MYR (costing date {{ view.baselineDate }}).
      </p>

      <section
        class="card grid"
        aria-label="Totals"
      >
        <div><small>Last year ({{ view.totals.oldDate }})</small><br><strong>{{ money(view.totals.old) }} MYR</strong></div>
        <div><small>SAP today (CS03, {{ view.totals.sapDate }})</small><br><strong>{{ money(view.totals.sap) }} MYR</strong></div>
        <div><small>Re-costed on {{ view.day }}</small><br><strong>{{ money(view.totals.new) }} MYR</strong></div>
        <div>
          <small>Change since last year</small><br>
          <strong :class="dir(view.totals.vsOld)">{{ signed(view.totals.vsOld) }} MYR ({{ view.totals.vsOldPercent }}%)</strong>
          <br><small v-if="view.totals.addsUp">The item changes below add up to this exactly.</small>
        </div>
        <div>
          <small>Against SAP today</small><br>
          <strong :class="dir(view.totals.vsSap)">{{ signed(view.totals.vsSap) }} MYR</strong>
        </div>
      </section>
      <p
        v-if="view.missingPrices.length"
        class="flag"
      >
        No valid price on {{ view.day }} for item(s) {{ view.missingPrices.join(', ') }}: they are left out of the total.
      </p>

      <section class="card">
        <h2>Explanation</h2>
        <button
          type="button"
          :disabled="asking"
          @click="explain"
        >
          {{ asking ? 'Working…' : 'Explain the changes' }}
        </button>
        <p
          aria-live="polite"
          class="muted"
        >
          <template v-if="asking">
            Asking the AI… {{ seconds }} s (at most about 30 s, then the answer without AI is shown).
          </template>
        </p>
        <p
          v-if="askError"
          class="error"
          role="alert"
        >
          {{ askError }}
        </p>
        <div v-if="answer">
          <p
            v-if="answer.source !== 'ai'"
            class="flag"
          >
            {{ why[answer.status] || 'The AI could not answer, so this is the answer without AI.' }}
          </p>
          <p v-else>
            <small>Written by AI ({{ answer.model }}, prompt {{ answer.promptVersion }}, {{ (answer.ms / 1000).toFixed(1) }} s). Every reason below was checked against the data.</small>
          </p>
          <p v-if="answer.summary">
            {{ answer.summary }}
          </p>
          <ul v-if="answer.themes.length">
            <li
              v-for="t in answer.themes"
              :key="t.theme"
            >
              <strong>{{ t.theme }}</strong>: {{ t.evidence_ids.length }} reason(s)
            </li>
          </ul>
          <div
            v-for="i in answer.items"
            :key="i.item"
            class="card"
          >
            <h3>{{ i.item }} {{ nameOf(i.item) }}</h3>
            <p>{{ i.explanation }}</p>
            <blockquote>"{{ i.quote }}"</blockquote>
            <ul>
              <li
                v-for="id in i.evidence_ids"
                :key="id"
              >
                <small>{{ answer.sources[id].supplier }}: "{{ answer.sources[id].text }}" – {{ answer.sources[id].kind }}, {{ answer.sources[id].date }}, {{ answer.sources[id].source }}</small>
              </li>
            </ul>
          </div>
          <p v-if="answer.unexplained.length">
            <strong>No usable reason given</strong> for: {{ answer.unexplained.map(c => `${c} ${nameOf(c)}`).join(', ') }}. Ask these suppliers for a reason.
          </p>
          <div v-if="answer.doubts.length">
            <h3>Reasons that may not fit their item</h3>
            <ul>
              <li
                v-for="d in answer.doubts"
                :key="d.evidence_id"
              >
                "{{ answer.sources[d.evidence_id]?.text }}" ({{ answer.sources[d.evidence_id]?.supplier }}): {{ d.note }}
              </li>
            </ul>
          </div>
          <details v-if="answer.problems.length">
            <summary>What the checks removed from the AI answer ({{ answer.problems.length }})</summary>
            <ul>
              <li
                v-for="(p, n) in answer.problems"
                :key="n"
              >
                {{ p }}
              </li>
            </ul>
          </details>
        </div>
      </section>

      <section class="card">
        <h2>Items that changed ({{ changed.length }} of {{ view.rows.length }})</h2>
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th scope="col">
                  Item
                </th>
                <th
                  scope="col"
                  class="num"
                >
                  Last year
                </th>
                <th
                  scope="col"
                  class="num"
                >
                  SAP today
                </th>
                <th
                  scope="col"
                  class="num"
                >
                  Re-costed
                </th>
                <th
                  scope="col"
                  class="num"
                >
                  Change since last year
                </th>
                <th
                  scope="col"
                  class="num"
                >
                  Share of change
                </th>
              </tr>
            </thead>
            <tbody>
              <tr
                v-for="r in changed"
                :key="r.item"
              >
                <td>
                  {{ r.item }} {{ r.name }}
                  <span
                    v-if="r.status !== 'kept'"
                    class="flag"
                  >{{ r.status }}</span>
                  <details>
                    <summary>Prices used ({{ r.used.length }})</summary>
                    <ul>
                      <li
                        v-for="(u, n) in r.used"
                        :key="n"
                      >
                        {{ u.supplierName }}: {{ u.price }} {{ u.currency }} per {{ u.per }} from {{ u.from }} = {{ u.myrPerUnit }} MYR/unit
                        <template v-if="u.submission">
                          – <strong>approved submission #{{ u.submission.id }}</strong>: "{{ u.submission.reason }}"
                        </template>
                        <small v-else>– SAP, {{ u.source }}</small>
                      </li>
                    </ul>
                  </details>
                </td>
                <td class="num">
                  {{ money(r.oldValue) }}
                </td>
                <td class="num">
                  {{ money(r.sapValue) }}
                </td>
                <td class="num">
                  {{ money(r.newValue) }}
                  <span
                    v-if="r.usesSubmission"
                    class="flag"
                  >new price</span>
                </td>
                <td
                  class="num"
                  :class="dir(r.vsOld)"
                >
                  {{ signed(r.vsOld) }} {{ r.directionVsOld === 'up' ? '▲' : r.directionVsOld === 'down' ? '▼' : '' }}
                </td>
                <td class="num">
                  {{ r.shareOfChange === null ? '–' : `${r.shareOfChange}%` }}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <p class="muted">
          Values are material cost per product in MYR (quantity × unit cost). Unchanged items are not listed.
        </p>
      </section>
    </template>
  </div>
</template>
