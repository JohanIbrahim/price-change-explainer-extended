<script setup>
// Supplier: every price this company submitted, with its status. Nothing is overwritten.
useSeoMeta({ title: 'My submissions – Price Change Explainer' })

const { data: rows, status, error } = await useFetch('/api/supplier/submissions')
const { data: notes } = await useFetch('/api/notifications')
const label = { pending: 'Waiting for review', approved: 'Approved', rejected: 'Rejected' }
</script>

<template>
  <div>
    <h1>My submissions</h1>
    <section
      v-if="notes?.length"
      class="card"
      aria-labelledby="msgs"
    >
      <h2 id="msgs">
        Messages
      </h2>
      <ul>
        <li
          v-for="n in notes.slice(0, 5)"
          :key="n.id"
        >
          <strong>{{ n.subject }}</strong> – {{ n.body }} <small>{{ n.at.slice(0, 16).replace('T', ' ') }} UTC</small>
        </li>
      </ul>
    </section>
    <p v-if="status === 'pending'">
      Loading…
    </p>
    <p
      v-else-if="error"
      class="error"
      role="alert"
    >
      Your submissions could not be loaded. {{ errorText(error) }}
    </p>
    <p v-else-if="!rows.length">
      You have not submitted a price yet. <NuxtLink to="/supplier">
        Submit a price
      </NuxtLink>
    </p>
    <div
      v-else
      class="card table-wrap"
    >
      <table>
        <caption class="muted">
          Newest first
        </caption>
        <thead>
          <tr>
            <th scope="col">
              Number
            </th><th scope="col">
              Item
            </th><th
              scope="col"
              class="num"
            >
              Price
            </th><th scope="col">
              Starts
            </th><th scope="col">
              Reason
            </th><th scope="col">
              Status
            </th>
          </tr>
        </thead>
        <tbody>
          <tr
            v-for="r in rows"
            :key="r.id"
          >
            <td>{{ r.id }}<br><small>{{ r.submittedAt.slice(0, 10) }}</small></td>
            <td>{{ r.item }}<br><small>{{ r.description }}</small></td>
            <td class="num">
              {{ r.price }} {{ r.currency }}<br><small>per {{ r.per }}</small>
            </td>
            <td>{{ r.effectiveDate }}</td>
            <td>{{ r.reason }}</td>
            <td>
              {{ label[r.status] }}
              <span
                v-if="r.flagged"
                class="flag"
              >large change</span>
              <br><small v-if="r.decisionNote">{{ r.decisionNote }}</small>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  </div>
</template>
