// GET /api/setup - is first-run setup still needed? On this computer, also the current settings (key masked).
export default defineEventHandler((event) => {
  const needed = setupNeeded()
  const local = isLocalRequest(event)
  const state = { needed, local, hasAdmin: userCount() > 0, installed: underLauncher() }
  if (!local || (!needed && event.context.user?.role !== 'admin')) return state
  const config = useRuntimeConfig()
  const sample = sampleFolders()
  return {
    ...state,
    key: masked(String(config.llmApiKey || '')),
    model: String(config.llmModel),
    baseUrl: String(config.llmBaseUrl),
    exportsDir: String(config.exportsDir || ''),
    companyDir: String(config.companyDir || ''),
    usingSample: !config.exportsDir || config.exportsDir === sample.exportsDir,
  }
})
