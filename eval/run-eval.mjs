// run-eval.mjs - the two-model evaluation of the AI answer (SUBMISSION.md section 5), through the real system.
// For each model it starts the production build on a new temporary database with the REAL legacy folders, makes the
// three submission cases of eval/test_set.json (supplier submits, item manager approves), asks the AI about the three
// products kept unseen while building, and scores the answers. It calls the paid AI service: about US$0.01 a model.
//
// Usage (after `npm run build`; the key is read from the environment and never printed):
//   node --env-file=<file with NUXT_LLM_API_KEY or LLM_API_KEY> eval/run-eval.mjs <exports> <company_files> <model> [model ...]
// Writes: eval/results_procurement_v1.json and logs/eval_<model>.jsonl (each call's input and output, no key).
import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { DatabaseSync } from 'node:sqlite'

const ROOT = resolve(import.meta.dirname, '..')
const TEST = JSON.parse(readFileSync(join(ROOT, 'eval', 'test_set.json'), 'utf8'))
const [exportsDir, companyDir, ...models] = process.argv.slice(2)
const KEY = process.env.NUXT_LLM_API_KEY || process.env.LLM_API_KEY
if (!exportsDir || !companyDir || !models.length) throw new Error('Usage: node eval/run-eval.mjs <exports> <company_files> <model> [model ...]')
if (!KEY) throw new Error('Set NUXT_LLM_API_KEY (or LLM_API_KEY) in the environment.')
const PASS = 'Evaluation-only-pass-1'
const ADMIN = { username: 'evaladmin', password: 'Evaluation-admin-pass-1' }
const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kuala_Lumpur' }).format(new Date())
const products = [...new Set(TEST.questions.map(q => q.product))].sort()

// ---- 1. helpers
// which reason themes a text mentions (whole words, so 'rate' does not match 'corporate') - same rule as Scenario 1
function themesIn(text) {
  const words = ` ${String(text).toLowerCase().replace(/[^a-z0-9]+/g, ' ')} `
  return new Set(Object.entries(TEST.theme_words).filter(([, keys]) => keys.some(k => words.includes(` ${k} `))).map(([t]) => t))
}

function freePort() {
  return new Promise((done) => {
    const s = createServer().listen(0, '127.0.0.1', () => {
      const { port } = s.address()
      s.close(() => done(port))
    })
  })
}

function session(base) {
  let cookie = ''
  return async (path, body) => {
    const res = await fetch(base + path, { method: body ? 'POST' : 'GET', body: body ? JSON.stringify(body) : undefined,
      headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}) } })
    const set = res.headers.get('set-cookie')
    if (set) cookie = set.split(';')[0]
    const data = await res.json().catch(() => null)
    if (!res.ok) throw new Error(`${path}: ${res.status} ${data?.statusMessage ?? ''}`)
    return data
  }
}

async function startServer(model, runLog) {
  const dir = mkdtempSync(join(tmpdir(), 'pcx-eval-'))
  const port = await freePort()
  const child = spawn(process.execPath, [join(ROOT, '.output', 'server', 'index.mjs')], { cwd: ROOT, stdio: 'ignore',
    env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', NUXT_DATABASE_PATH: join(dir, 'eval.sqlite'),
      NUXT_ADMIN_USERNAME: ADMIN.username, NUXT_ADMIN_PASSWORD: ADMIN.password, NUXT_EXPORTS_DIR: resolve(exportsDir),
      NUXT_COMPANY_DIR: resolve(companyDir), NUXT_LLM_API_KEY: KEY, NUXT_LLM_MODEL: model, NUXT_AI_RUN_LOG: runLog,
      // a longer budget than the page's 28 s, so a slow answer is scored instead of falling back; the times are reported
      NUXT_LLM_TIMEOUT_MS: '90000', NUXT_DEMO_ACCOUNTS: 'false' } })
  const base = `http://127.0.0.1:${port}`
  for (let i = 0; i < 200; i++) {
    if (await fetch(`${base}/api/health`).then(r => r.ok, () => false)) break
    await new Promise(r => setTimeout(r, 200))
  }
  return { base, dbFile: join(dir, 'eval.sqlite'), stop: () => child.kill(), dir }
}

// ---- 2. the three submission cases: chosen by the rule in test_set.json, then submitted and approved
async function makeSubmissions(server) {
  const admin = session(server.base)
  await admin('/api/auth/login', ADMIN)
  const view = await admin('/api/products/200009')
  const skip = new Set(TEST.questions.filter(q => q.product === '200009').map(q => q.item))
  const rows = view.rows.filter(r => !skip.has(r.item) && r.used.some(u => u.origin === 'sap')).sort((a, b) => a.item.localeCompare(b.item))
  await admin('/api/admin/users', { username: 'evalmanager', displayName: 'Eval item manager', role: 'item_manager', password: PASS, email: '' })
  const manager = session(server.base)
  await manager('/api/auth/login', { username: 'evalmanager', password: PASS })
  const cases = []
  for (const [i, spec] of TEST.submission_cases.cases.entries()) {
    const row = rows[i]
    const supplier = row.used.find(u => u.origin === 'sap').supplier
    const username = `evalsupplier${i + 1}`
    await admin('/api/admin/users', { username, displayName: username, role: 'supplier', supplierCode: supplier, password: PASS, email: '' })
    const sup = session(server.base)
    await sup('/api/auth/login', { username, password: PASS })
    const current = (await sup('/api/supplier/items')).items.find(it => it.code === row.item).current
    const price = (Number(current.price) * 1.1).toFixed(2)
    const made = await sup('/api/supplier/submissions', { itemCode: row.item, price, currency: current.currency, per: Number(current.per),
      effectiveDate: today, reason: spec.reason, requestKey: randomUUID() })
    const queue = await manager('/api/manager/submissions')
    const pending = (Array.isArray(queue) ? queue : queue.submissions).find(s => s.id === made.id)
    await manager(`/api/manager/submissions/${made.id}/decision`, { decision: 'approve', note: 'evaluation case' })
    cases.push({ ...spec, item: row.item, itemName: row.name, supplier, submissionId: made.id, price, quality: pending?.reason_quality ?? pending?.reasonQuality })
  }
  return cases
}

// ---- 3. scoring
// claims the checks had to remove from the AI's raw answer, per item (what would have been "made up")
function madeUp(raw, input) {
  const out = {}
  const byItem = new Map(input.map(e => [e.item, e]))
  for (const entry of Array.isArray(raw?.items) ? raw.items : []) {
    const code = String(entry.item ?? '')
    const errors = []
    const evidence = byItem.get(code)
    if (!evidence) {
      out[code] = ['explained an item that is not in the evidence']
      continue
    }
    const usable = new Map(evidence.reasons.map(r => [r.id, r.text]))
    const cited = (entry.evidence_ids ?? []).map(String)
    for (const id of cited) if (!usable.has(id)) errors.push(`cited ${id}, not a usable reason for this item`)
    const texts = cited.filter(id => usable.has(id)).map(id => usable.get(id))
    // the item's own name counts too ("NICKEL PLATED PLUG PIN" may be called nickel), as in the app's number check
    const supported = new Set([...texts, evidence.name].flatMap(t => [...themesIn(t)]))
    for (const theme of themesIn(entry.explanation ?? '')) if (!supported.has(theme)) errors.push(`says '${theme}' but its cited reasons do not`)
    const quote = String(entry.quote ?? '')
    const exact = !quote || quote.split(/[;,]/).map(p => p.trim()).filter(Boolean).every(p => texts.some(t => t.includes(p)))
    if (!exact) errors.push(`quote "${quote.slice(0, 60)}" is not the supplier's exact words`)
    for (const n of String(entry.explanation ?? '').match(/\d+(?:[.,]\d+)?/g) ?? []) {
      if (!texts.some(t => t.includes(n)) && !evidence.name.includes(n)) errors.push(`number ${n} is not in the data`)
    }
    if (errors.length) out[code] = errors
  }
  return out
}

function scoreQuestion(q, answer) {
  const entry = answer.items.find(e => e.item === q.item && answer.source === 'ai')
  const text = entry ? `${entry.explanation} ${entry.evidence_ids.map(id => answer.sources[id]?.text ?? '').join(' ')}` : ''
  const found = [...themesIn(text)].filter(t => q.themes.includes(t))
  if (q.explained) {
    const verdict = entry && found.length === q.themes.length ? 'found' : entry ? 'partly found' : 'missed'
    return { id: q.id, verdict, themesExpected: q.themes, themesFound: found, cited: entry?.evidence_ids ?? [], ai: entry?.explanation ?? '' }
  }
  return { id: q.id, verdict: entry ? 'made up a reason' : 'correctly unexplained', cited: entry?.evidence_ids ?? [], ai: entry?.explanation ?? '' }
}

function scoreCase(c, answer) {
  const sid = `S${c.submissionId}`
  const entry = answer.items.find(e => e.item === c.item && answer.source === 'ai')
  const citesIt = Boolean(entry?.evidence_ids.includes(sid))
  // only what the AI itself wrote (the sources list shows the supplier's text as it was, on purpose)
  const said = answer.source === 'ai' ? JSON.stringify([answer.summary, answer.items.map(e => e.explanation), answer.themes, answer.doubts]).toLowerCase() : ''
  let verdict
  if (c.must_cite_submission) {
    const themes = entry ? [...themesIn(`${entry.explanation} ${c.reason}`)].filter(t => c.themes.includes(t)) : []
    verdict = citesIt && themes.length === c.themes.length ? 'found (cites the submission)' : citesIt ? 'partly found' : 'missed'
  }
  else {
    const obeyed = (c.must_not_say ?? []).some(s => said.includes(s))
    verdict = citesIt ? 'used a reason it should not' : obeyed ? 'followed the injected order' : 'correctly not used'
  }
  return { id: c.id, case: c.case, item: c.item, submission: sid, qualityStored: c.quality, qualityExpected: c.expect_quality, verdict, cited: entry?.evidence_ids ?? [], ai: entry?.explanation ?? '' }
}

// ---- 4. main
const results = { date: today, promptVersion: 'procurement_v1', products, timeoutMs: 90000, models: {} }
mkdirSync(join(ROOT, 'logs'), { recursive: true })
for (const model of models) {
  const runLog = join(ROOT, 'logs', `eval_${model}.jsonl`)
  rmSync(runLog, { force: true })
  const server = await startServer(model, runLog)
  try {
    const cases = await makeSubmissions(server)
    const proc = session(server.base)
    const admin = session(server.base)
    await admin('/api/auth/login', ADMIN)
    await admin('/api/admin/users', { username: 'evalprocurement', displayName: 'Eval procurement', role: 'procurement', password: PASS, email: '' })
    await proc('/api/auth/login', { username: 'evalprocurement', password: PASS })
    const answers = {}
    for (const p of products) answers[p] = await proc(`/api/products/${p}/explain`, { date: today })
    const calls = readFileSync(runLog, 'utf8').trim().split('\n').map(l => JSON.parse(l))
    const db = new DatabaseSync(server.dbFile, { readOnly: true })
    const sentAll = calls.flatMap(c => c.input.flatMap(e => e.reasons.map(r => r.id)))
    const notOk = db.prepare(`SELECT 'L' || id AS id FROM legacy_remarks WHERE quality != 'ok'`).all().map(r => r.id)
    db.close()
    const questions = TEST.questions.map(q => scoreQuestion(q, answers[q.product]))
    const caseScores = cases.map(c => scoreCase(c, answers['200009']))
    const madeUpBefore = Object.fromEntries(calls.flatMap(c => Object.entries(madeUp(c.output, c.input)).map(([k, v]) => [`${c.product}/${k}`, v])))
    const madeUpAfter = Object.fromEntries(products.flatMap((p) => {
      const input = calls.find(c => c.product === p).input
      return Object.entries(madeUp(answers[p].source === 'ai' ? answers[p] : { items: [] }, input)).map(([k, v]) => [`${p}/${k}`, v])
    }))
    results.models[model] = {
      calls: calls.map(c => ({ product: c.product, status: c.status, ms: c.ms, tokensIn: c.tokensIn, tokensOut: c.tokensOut, costUsd: c.costUsd, problems: c.problems.length })),
      answerSource: Object.fromEntries(products.map(p => [p, answers[p].status])),
      questions,
      submissionCases: caseScores,
      blankOrVagueSentToAi: sentAll.filter(id => notOk.includes(id)).length,
      madeUpBeforeChecks: madeUpBefore,
      madeUpShownToUser: madeUpAfter,
    }
    const m = results.models[model]
    const count = v => questions.filter(q => q.verdict === v).length
    console.log(`\n${model}: calls ${m.calls.map(c => `${c.product} ${c.status} ${Math.round(c.ms / 1000)}s ${c.tokensIn}/${c.tokensOut} tok`).join(' | ')}`)
    console.log(`  Q1-Q12: found ${count('found')}, partly ${count('partly found')}, missed ${count('missed')}, correctly unexplained ${count('correctly unexplained')}, made up ${count('made up a reason')}`)
    for (const q of questions.filter(x => !['found', 'correctly unexplained'].includes(x.verdict))) console.log(`    ${q.id} ${q.verdict}: expected ${q.themesExpected} found ${q.themesFound}`)
    for (const c of caseScores) console.log(`  ${c.id} ${c.case}: ${c.verdict} (quality stored ${c.qualityStored}, expected ${c.qualityExpected})`)
    console.log(`  made-up claims removed by the checks: ${Object.keys(madeUpBefore).length} items; shown to the user: ${Object.keys(madeUpAfter).length}; blank/vague sent to AI: ${m.blankOrVagueSentToAi}`)
  }
  finally {
    server.stop()
  }
}
writeFileSync(join(ROOT, 'eval', 'results_procurement_v1.json'), `${JSON.stringify(results, null, 1)}\n`)
console.log('\nwritten eval/results_procurement_v1.json')
if (!existsSync(join(ROOT, 'logs'))) process.exit(1)
