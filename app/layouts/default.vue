<script setup>
import { version } from '~~/package.json'

const { user, logout } = useAuth()

const links = computed(() => ({
  supplier: [{ to: '/supplier', label: 'Submit a price' }, { to: '/supplier/history', label: 'My submissions' }],
  item_manager: [{ to: '/manager', label: 'Approval queue' }, { to: '/manager/export', label: 'SAP export' }, { to: '/procurement', label: 'Procurement' }],
  procurement: [{ to: '/procurement', label: 'Why did the price change?' }],
  admin: [{ to: '/admin', label: 'Accounts' }, { to: '/admin/audit', label: 'Audit trail' }, { to: '/admin/import', label: 'Legacy import' }, { to: '/setup', label: 'Settings' }],
}[user.value?.role] || []))

const ROLES = { supplier: 'Supplier', item_manager: 'Item manager', procurement: 'Procurement', admin: 'Administrator' }
const role = computed(() => ROLES[user.value?.role] || '')
// two letters for the round user icon, e.g. "Demo supplier (Maju Trading)" -> "DS"
const initials = computed(() => (user.value?.displayName || '')
  .replace(/\(.*\)/, '').trim().split(/\s+/).slice(0, 2).map(w => w[0]?.toUpperCase() || '').join(''))

// the status bar: is the AI set up? (public health check: no secrets, no personal data)
const { data: health } = useFetch('/api/health', { server: false, lazy: true })
const aiStatus = computed(() => {
  if (!health.value?.ai) return ''
  return health.value.ai === 'configured' ? 'AI: ready' : 'AI: not set up (answers without AI)'
})
</script>

<template>
  <div>
    <a
      href="#main"
      class="skip"
    >Skip to content</a>
    <header class="topbar">
      <NuxtLink
        to="/"
        class="brand"
      ><span
        class="brand-mark"
        aria-hidden="true"
      >PC</span>Price Change Explainer</NuxtLink>
      <nav
        v-if="user"
        aria-label="Main"
      >
        <NuxtLink
          v-for="l in links"
          :key="l.to"
          :to="l.to"
        >{{ l.label }}</NuxtLink>
      </nav>
      <div
        v-if="user"
        class="who"
      >
        <span class="tag">{{ role }}</span>
        <span
          class="avatar"
          aria-hidden="true"
        >{{ initials }}</span>
        <span class="who-name">{{ user.displayName }}</span>
        <button
          type="button"
          class="link"
          @click="logout"
        >
          Sign out
        </button>
      </div>
    </header>
    <main
      id="main"
      class="page"
    >
      <slot />
    </main>
    <footer
      class="statusbar"
      aria-label="Status"
    >
      <div>
        <span>Version {{ version }}</span>
        <span v-if="user">Signed in as {{ role.toLowerCase() }}</span>
        <span v-if="aiStatus">{{ aiStatus }}</span>
        <span>Prices are checked on the server before they are saved</span>
      </div>
    </footer>
  </div>
</template>
