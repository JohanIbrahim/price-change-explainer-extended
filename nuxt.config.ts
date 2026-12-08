// https://nuxt.com/docs/api/configuration/nuxt-config
// Every setting comes from the environment (PR-1). Private values stay under runtimeConfig (server only);
// nothing secret is under runtimeConfig.public, so the AI key never reaches the browser.
export default defineNuxtConfig({
  devtools: { enabled: false },
  app: {
    head: {
      htmlAttrs: { lang: 'en' },
      title: 'Price Change Explainer',
      meta: [{ name: 'viewport', content: 'width=device-width, initial-scale=1' }],
    },
  },
  css: ['~/assets/css/main.css'],
  runtimeConfig: {
    llmApiKey: '', // NUXT_LLM_API_KEY
    llmModel: 'gpt-6-luna', // NUXT_LLM_MODEL (chosen in Scenario 1's two-model evaluation)
    llmBaseUrl: 'https://api.openai.com/v1', // NUXT_LLM_BASE_URL
    llmTimeoutMs: 28000, // NUXT_LLM_TIMEOUT_MS - all attempts together; PR-15 asks for an answer or fallback within 30 s
    llmPriceInPerMillion: '0.10', // NUXT_LLM_PRICE_IN_PER_MILLION (USD, gpt-6-luna, OpenAI pricing page read 2026-12-08)
    llmPriceOutPerMillion: '0.50', // NUXT_LLM_PRICE_OUT_PER_MILLION
    aiDailyCostCapUsd: '2.00', // NUXT_AI_DAILY_COST_CAP_USD
    aiCallsPerUserPerHour: 20, // NUXT_AI_CALLS_PER_USER_PER_HOUR
    apiRatePerMinute: 300, // NUXT_API_RATE_PER_MINUTE
    loginRatePerMinute: 10, // NUXT_LOGIN_RATE_PER_MINUTE (sign-in attempts per address)
    cookieSecure: false, // NUXT_COOKIE_SECURE=true behind HTTPS
    trustProxy: false, // NUXT_TRUST_PROXY=true behind a reverse proxy
    adminUsername: '', // NUXT_ADMIN_USERNAME - first administrator, used once when there is no account
    adminPassword: '', // NUXT_ADMIN_PASSWORD - no default exists
    exportsDir: '', // NUXT_EXPORTS_DIR - legacy SAP export folder (read only)
    companyDir: '', // NUXT_COMPANY_DIR - company Excel folder (read only)
    flagChangePercent: '30', // NUXT_FLAG_CHANGE_PERCENT
    aiRunLog: '', // NUXT_AI_RUN_LOG - evaluation only: a JSONL file with each AI call's input and output
    demoAccounts: false, // NUXT_DEMO_ACCOUNTS=true: demo accounts, only made when the data is the sample
  },
  compatibilityDate: '2025-07-15',
  nitro: {
    preset: 'node-server',
    // versioned prompts (PR-12) are bundled with the server and read with useStorage('assets:prompts')
    serverAssets: [{ baseName: 'prompts', dir: '../prompts' }], // the repository's prompts/ folder
  },
  typescript: { strict: true },
})
