<script setup>
// Item manager: the queue. Large changes come first; the reason's quality is judged in code and shown here.
useSeoMeta({ title: 'Approval queue – Price Change Explainer' })

const filter = ref('pending')
const { data: rows, status, error: loadError, refresh } = await useFetch('/api/manager/submissions', { query: { status: filter } })
const notes = reactive({})
const busy = ref(null)
const error = ref('')
const message = ref('')
const quality = { ok: 'specific', vague: 'vague – ask for detail', suspicious: 'contains instructions – check carefully' }

async function decide(row, decision) {
  error.value = message.value = ''
  const note = (notes[row.id] || '').trim()
  if (decision === 'reject' && note.length < 5) {
    error.value = `To reject number ${row.id}, write a reason for the supplier (at least 5 characters).`
    return
  }
  busy.value = row.id
  try {
    await $fetch(`/api/manager/submissions/${row.id}/decision`, { method: 'POST', body: { decision, note } })
    message.value = `Number ${row.id} ${decision === 'approve' ? 'approved' : 'rejected'}.`
    await refresh()
  }
  catch (e) {
    error.value = errorText(e)
  }
  finally {
    busy.value = null
  }
}
</script>

<template>
  <div>
    <h1>Approval queue</h1>
    <label for="f">Show</label>
    <select
      id="f"
      v-model="filter"
      style="max-width: 240px"
    >
      <option value="pending">
        Waiting for a decision
      </option>
      <option value="approved">
        Approved
      </option>
      <option value="rejected">
        Rejected
      </option>
      <option value="all">
        All
      </option>
    </select>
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
      The queue could not be loaded. {{ errorText(loadError) }}
    </p>
    <p v-else-if="!rows.length">
      Nothing here.
    </p>
    <section
      v-for="r in rows"
      v-else
      :key="r.id"
      class="card"
      :aria-label="`Submission ${r.id}`"
    >
      <h2>
        Number {{ r.id }}: item {{ r.item }} {{ r.description }}
        <span
          v-if="r.flagged"
          class="flag"
        >change {{ r.changePercent }}%</span>
      </h2>
      <p>
        <strong>{{ r.supplierName }}</strong> ({{ r.supplier }}) asks <strong>{{ r.price }} {{ r.currency }} per {{ r.per }}</strong>
        from {{ r.effectiveDate }}.
        <template v-if="r.previousMyrPerUnit">
          Latest price: MYR {{ r.previousMyrPerUnit }} per unit<template v-if="r.changePercent !== null">
            ({{ r.changePercent > 0 ? '+' : '' }}{{ r.changePercent }}%)
          </template>.
        </template>
        <span
          v-if="!r.supplierInSap || !r.itemInSap"
          class="flag"
        >not in the latest SAP export</span>
      </p>
      <p>Reason: </p>
      <blockquote>{{ r.reason }}</blockquote>
      <p>
        <small>Reason looks {{ quality[r.reasonQuality] }}. Sent by {{ r.submittedBy }} on {{ r.submittedAt.slice(0, 16).replace('T', ' ') }} UTC.</small>
      </p>
      <template v-if="r.status === 'pending'">
        <label :for="`note-${r.id}`">Note to the supplier (needed to reject)</label>
        <input
          :id="`note-${r.id}`"
          v-model="notes[r.id]"
          maxlength="500"
        >
        <button
          type="button"
          :disabled="busy === r.id"
          @click="decide(r, 'approve')"
        >
          Approve
        </button>
        <button
          type="button"
          class="secondary"
          :disabled="busy === r.id"
          @click="decide(r, 'reject')"
        >
          Reject
        </button>
      </template>
      <p v-else>
        {{ r.status === 'approved' ? 'Approved' : 'Rejected' }} {{ r.decidedAt?.slice(0, 10) }}<template v-if="r.decisionNote">
          – {{ r.decisionNote }}
        </template><template v-if="r.exportBatch">
          · in SAP export file {{ r.exportBatch }}
        </template>
      </p>
    </section>
  </div>
</template>
