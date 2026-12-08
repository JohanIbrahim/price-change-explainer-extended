<script setup>
// Supplier: submit a new price with its reason. Checked here for quick feedback, and again on the server.
useSeoMeta({ title: 'Submit a price – Price Change Explainer' })

const { data, status, error: loadError } = await useFetch('/api/supplier/items')
const blank = () => ({ itemCode: '', price: '', currency: 'MYR', per: 1, effectiveDate: data.value?.today || '', reason: '', requestKey: crypto.randomUUID() })
const form = reactive(blank())
const problems = ref({})
const error = ref('')
const done = ref(null)
const busy = ref(false)
const chosen = computed(() => data.value?.items.find(i => i.code === form.itemCode))

function check() {
  const p = {}
  if (!form.itemCode) p.itemCode = 'Choose one of your items.'
  if (!/^\d{1,9}(\.\d{1,6})?$/.test(form.price) || Number(form.price) <= 0) p.price = 'Write the price as a number above zero, for example 12.50 (no commas).'
  if (!form.effectiveDate || form.effectiveDate < data.value.today) p.effectiveDate = 'The start date cannot be in the past.'
  if (form.reason.trim().length < 10) p.reason = 'Please explain the reason in at least 10 characters.'
  problems.value = p
  return !Object.keys(p).length
}

async function submit() {
  error.value = ''
  done.value = null
  if (!check()) return
  busy.value = true
  try {
    done.value = await $fetch('/api/supplier/submissions', { method: 'POST', body: { ...form, per: Number(form.per) } })
    Object.assign(form, blank()) // a new key: the next form is a new submission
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
    <h1>Submit a new price</h1>
    <p v-if="status === 'pending'">
      Loading your items…
    </p>
    <p
      v-else-if="loadError"
      class="error"
      role="alert"
    >
      Your items could not be loaded. {{ errorText(loadError) }}
    </p>
    <p v-else-if="!data.items.length">
      No items are linked to your company in SAP yet. Please contact the item manager.
    </p>
    <section
      v-else
      class="card"
    >
      <form
        class="grid"
        novalidate
        @submit.prevent="submit"
      >
        <div class="full">
          <label for="item">Item</label>
          <select
            id="item"
            v-model="form.itemCode"
            :aria-invalid="!!problems.itemCode"
            aria-describedby="item-help item-err"
          >
            <option
              value=""
              disabled
            >
              Choose an item
            </option>
            <option
              v-for="i in data.items"
              :key="i.code"
              :value="i.code"
            >
              {{ i.code }} – {{ i.description }}
            </option>
          </select>
          <small id="item-help">
            <template v-if="chosen?.current">Current price: {{ chosen.current.price }} {{ chosen.current.currency }} per {{ chosen.current.per }}, since {{ chosen.current.from }}.</template>
            <template v-else-if="chosen">No current price on record.</template>
          </small>
          <p
            v-if="problems.itemCode"
            id="item-err"
            class="error"
          >
            {{ problems.itemCode }}
          </p>
        </div>
        <div>
          <label for="price">New price</label>
          <input
            id="price"
            v-model.trim="form.price"
            inputmode="decimal"
            autocomplete="off"
            :aria-invalid="!!problems.price"
            aria-describedby="price-err"
          >
          <p
            v-if="problems.price"
            id="price-err"
            class="error"
          >
            {{ problems.price }}
          </p>
        </div>
        <div>
          <label for="cur">Currency</label>
          <select
            id="cur"
            v-model="form.currency"
          >
            <option
              v-for="c in data.currencies"
              :key="c"
            >
              {{ c }}
            </option>
          </select>
        </div>
        <div>
          <label for="per">Price is for</label>
          <select
            id="per"
            v-model.number="form.per"
          >
            <option :value="1">
              1 unit
            </option>
            <option :value="100">
              100 units
            </option>
            <option :value="1000">
              1000 units
            </option>
          </select>
        </div>
        <div>
          <label for="date">Starts on (Malaysia time)</label>
          <input
            id="date"
            v-model="form.effectiveDate"
            type="date"
            :min="data.today"
            :aria-invalid="!!problems.effectiveDate"
            aria-describedby="date-err"
          >
          <p
            v-if="problems.effectiveDate"
            id="date-err"
            class="error"
          >
            {{ problems.effectiveDate }}
          </p>
        </div>
        <div class="full">
          <label for="reason">Reason for the change (required)</label>
          <textarea
            id="reason"
            v-model="form.reason"
            maxlength="500"
            :aria-invalid="!!problems.reason"
            aria-describedby="reason-help reason-err"
          />
          <small id="reason-help">Say what changed, for example "copper price on the LME rose 8% since July". Do not include names or contact details of people. {{ form.reason.length }}/500</small>
          <p
            v-if="problems.reason"
            id="reason-err"
            class="error"
          >
            {{ problems.reason }}
          </p>
        </div>
        <div class="full">
          <p
            v-if="error"
            class="error"
            role="alert"
          >
            {{ error }}
          </p>
          <div
            v-if="done"
            role="status"
          >
            <p class="ok">
              Submitted (number {{ done.id }}). The item manager will review it; you can follow it under "My submissions".
            </p>
            <p
              v-if="done.flagged"
              class="flag"
            >
              This is a change of {{ done.changePercent }}% from the current price, so it is marked for a closer look.
            </p>
            <p
              v-if="done.reasonQuality === 'vague'"
              class="flag"
            >
              Your reason is quite general. A specific reason helps the approval.
            </p>
          </div>
          <button
            type="submit"
            :disabled="busy"
          >
            {{ busy ? 'Sending…' : 'Submit price' }}
          </button>
        </div>
      </form>
    </section>
  </div>
</template>
