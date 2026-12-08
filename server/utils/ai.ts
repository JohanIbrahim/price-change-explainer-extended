// ai.ts - the AI answer on the procurement page, with its guard rails (PR-12). Ported from Scenario 1 explain.py.
// 1. evidence: only changed items, only usable reasons (quality decided in code), only id / supplier / text
// 2. ask: server only, versioned prompt, one time budget for all attempts, retries on 429/5xx
// 3. limits: per-user calls per hour and a daily cost cap, both checked BEFORE calling
// 4. validate: every cited id must belong to that item, quotes must be the supplier's words, no new numbers
// 5. fallback: the same answer shape from keyword themes when the AI is off, slow, over a limit or wrong
import { appendFileSync } from 'node:fs'
import { Decimal } from '../legacy/parse'

export const AI_PROMPT_VERSION = 'procurement_v1'
const RETRIES = 2

interface Reason { id: string, supplier: string, text: string }
interface EvidenceItem { item: string, name: string, direction: string, reasons: Reason[] }
type View = NonNullable<ReturnType<typeof productView>>

/** Changed items with their usable reasons. Kept locally: id -> full record with its source, for the page. */
export function buildAiEvidence(view: View) {
  const db = useDb()
  const byId = new Map<string, Reason & { item: string, kind: 'submission' | 'price list', date: string, source: string }>()
  const evidence: EvidenceItem[] = []
  for (const row of view.rows) {
    if (row.directionVsOld === 'same' && (!row.vsSap || new Decimal(row.vsSap).isZero())) continue
    const reasons: Reason[] = []
    for (const used of row.used.filter(u => u.submission)) {
      const s = db.prepare('SELECT id, reason, reason_quality, effective_date FROM submissions WHERE id = ?').get(used.submission!.id) as Record<string, any>
      const id = `S${s.id}`
      byId.set(id, { id, supplier: used.supplierName, text: s.reason, item: row.item, kind: 'submission', date: s.effective_date, source: `submission #${s.id}` })
      if (s.reason_quality === 'ok') reasons.push({ id, supplier: used.supplierName, text: String(s.reason).slice(0, 200) })
    }
    const remarks = db.prepare(`SELECT id, supplier_name, remark, quality, date, source FROM legacy_remarks WHERE item_code = ?
      ORDER BY date DESC, id DESC`).all(row.item) as Record<string, any>[]
    for (const r of remarks) {
      const id = `L${r.id}`
      byId.set(id, { id, supplier: r.supplier_name, text: r.remark, item: row.item, kind: 'price list', date: r.date, source: r.source })
      if (r.quality === 'ok' && reasons.length < 10) reasons.push({ id, supplier: r.supplier_name, text: String(r.remark).slice(0, 200) })
    }
    evidence.push({ item: row.item, name: row.name, direction: row.directionVsOld, reasons })
  }
  return { evidence, byId }
}

const norm = (t: string) => String(t).toLowerCase().replace(/[^a-z0-9%]+/g, ' ').trim()

/** The quote, or every part of it when the AI joined several reasons with ; or commas, is the supplier's own words. */
export function quoteIsExact(quote: string, texts: string[]) {
  const parts = quote.split(/[;,]/).map(norm).filter(Boolean)
  return parts.length > 0 && parts.every(p => texts.some(t => norm(t).includes(p)))
}

export interface Answer {
  summary: string
  themes: { theme: string, evidence_ids: string[] }[]
  items: { item: string, explanation: string, evidence_ids: string[], quote: string }[]
  unexplained: string[]
  doubts: { evidence_id: string, note: string }[]
  source: 'ai' | 'fallback'
}

export function validateAnswer(raw: any, evidence: EvidenceItem[], byId: ReturnType<typeof buildAiEvidence>['byId']) {
  const problems: string[] = []
  const usable = new Map(evidence.map(e => [e.item, new Set(e.reasons.map(r => r.id))]))
  const items: Answer['items'] = []
  for (const entry of Array.isArray(raw?.items) ? raw.items : []) {
    const code = String(entry?.item ?? '')
    if (!usable.has(code)) {
      problems.push(`AI mentioned item ${code} that is not in the evidence: removed.`)
      continue
    }
    const cited: string[] = Array.isArray(entry.evidence_ids) ? entry.evidence_ids.map(String) : []
    const ids = cited.filter(i => usable.get(code)!.has(i))
    if (ids.length < cited.length) problems.push(`${code}: cited ${cited.filter(i => !ids.includes(i)).join(', ')} which are not this item's usable reasons: removed.`)
    if (!ids.length) continue
    const texts = ids.map(i => byId.get(i)!.text)
    let quote = String(entry.quote ?? '')
    if (!quoteIsExact(quote, texts)) {
      problems.push(`${code}: quote "${quote.slice(0, 80)}" is not the supplier's exact words: replaced with the reason.`)
      quote = texts[0]!
    }
    let explanation = String(entry.explanation ?? '').slice(0, 400)
    const name = evidence.find(e => e.item === code)!.name
    for (const n of explanation.match(/\d+(?:[.,]\d+)?/g) ?? []) {
      if (!name.includes(n) && !texts.some(t => t.includes(n))) {
        problems.push(`${code}: number ${n} in the explanation is not in the data: sentence dropped.`)
        explanation = 'See the supplier\'s words.'
        break
      }
    }
    items.push({ item: code, explanation, evidence_ids: ids, quote: quote.slice(0, 200) })
  }
  const explained = new Set(items.map(i => i.item))
  const themes = (Array.isArray(raw?.themes) ? raw.themes : [])
    .map((t: any) => ({ theme: String(t?.theme ?? '').slice(0, 60), evidence_ids: (Array.isArray(t?.evidence_ids) ? t.evidence_ids : [])
      .map(String).filter((i: string) => byId.has(i) && explained.has(byId.get(i)!.item)) }))
    .filter((t: { evidence_ids: string[] }) => t.evidence_ids.length)
  let summary = String(raw?.summary ?? '').slice(0, 800)
  if (/\d/.test(summary)) {
    problems.push('The AI summary contained a number: summary removed (numbers come from the program only).')
    summary = ''
  }
  const doubts = (Array.isArray(raw?.doubts) ? raw.doubts : []).filter((d: any) => byId.has(String(d?.evidence_id)))
    .map((d: any) => ({ evidence_id: String(d.evidence_id), note: String(d.note ?? '').slice(0, 200) }))
  const answer: Answer = { summary, themes, items, doubts, source: 'ai',
    unexplained: evidence.map(e => e.item).filter(i => !explained.has(i)) }
  return { answer, problems }
}

const THEMES: [string, string[]][] = [
  ['Raw material cost', ['raw material', 'material', 'steel', 'copper', 'aluminium', 'aluminum', 'resin', 'plastic', 'metal', 'nickel', 'alu ', 'petrochemical', 'oil']],
  ['Exchange rate', ['exchange', 'currency', 'forex', 'usd', 'ringgit', 'yen', 'euro', 'eur ']],
  ['Freight and logistics', ['freight', 'shipping', 'logistic', 'container', 'transport', 'fuel']],
  ['Labour and wages', ['labour', 'labor', 'wage', 'gaji', 'salary', 'manpower', 'worker']],
  ['Energy and utilities', ['electric', 'energy', 'utility', 'utilities', 'power']],
  ['Tax, duty and regulation', ['tax', 'duty', 'tariff', 'sst', 'levy']],
  ['Cost reduction / discount', ['discount', 'volume', 'rebate', 'promo', 'reduc', 'lower', 'cheaper']],
]
const themeOf = (text: string) => THEMES.find(([, words]) => words.some(w => `${text.toLowerCase()} `.includes(w)))?.[0] ?? 'Other reason (see the supplier\'s words)'

export function fallbackAnswer(evidence: EvidenceItem[]): Answer {
  const themes = new Map<string, string[]>()
  const items = evidence.filter(e => e.reasons.length).map((e) => {
    e.reasons.forEach(r => themes.set(themeOf(r.text), [...(themes.get(themeOf(r.text)) ?? []), r.id]))
    return { item: e.item, explanation: 'Supplier reason (shown as written).', evidence_ids: e.reasons.map(r => r.id), quote: e.reasons[0]!.text }
  })
  return { summary: '', themes: [...themes].map(([theme, ids]) => ({ theme, evidence_ids: ids })), items, doubts: [], source: 'fallback',
    unexplained: evidence.filter(e => !e.reasons.length).map(e => e.item) }
}

async function loadPrompt() {
  const text = await useStorage('assets:prompts').getItem<string>(`${AI_PROMPT_VERSION}.md`)
  if (!text) throw new Error(`prompt ${AI_PROMPT_VERSION} missing`)
  const body = String(text).split('## system')[1]!
  const [system, user] = body.split('## user')
  return { system: system!.trim(), user: user!.trim() }
}

function limitsReached(userId: number) {
  const config = useRuntimeConfig()
  const db = useDb()
  const hourAgo = new Date(Date.now() - 3600000).toISOString()
  const mine = (db.prepare(`SELECT COUNT(*) AS n FROM ai_calls WHERE user_id = ? AND at > ? AND status NOT IN ('no_key', 'user_limit', 'daily_cap', 'no_reasons')`)
    .get(userId, hourAgo) as { n: number }).n
  if (mine >= Number(config.aiCallsPerUserPerHour)) return 'user_limit'
  // the cost cap counts the Malaysian calendar day
  const spent = (db.prepare(`SELECT cost_usd FROM ai_calls WHERE date(at, '+8 hours') = ?`).all(todayMYT()) as { cost_usd: string }[])
    .reduce((sum, r) => sum.add(r.cost_usd), new Decimal(0))
  if (spent.gte(new Decimal(config.aiDailyCostCapUsd || '0'))) return 'daily_cap'
  return null
}

/** The one function the route calls. Always returns an answer; status says whether the AI wrote it. */
export async function explainProduct(user: SessionUser, view: View, requestId?: string) {
  const config = useRuntimeConfig()
  const { evidence, byId } = buildAiEvidence(view)
  const record = { status: '', tokensIn: 0, tokensOut: 0, ms: 0, note: '' }
  let answer: Answer = fallbackAnswer(evidence)
  let problems: string[] = []
  let raw: unknown = null // the AI's answer before the checks, for the evaluation run log only
  const started = performance.now()
  if (!evidence.some(e => e.reasons.length)) record.status = 'no_reasons'
  else if (!config.llmApiKey) record.status = 'no_key'
  else record.status = limitsReached(user.id) ?? ''
  if (!record.status) {
    const { system, user: template } = await loadPrompt()
    const body: Record<string, unknown> = { model: config.llmModel, temperature: 0, response_format: { type: 'json_object' },
      messages: [{ role: 'system', content: system }, { role: 'user', content: template.replace('{product}', `${view.product} ${view.name}`)
        .replace('{evidence}', JSON.stringify(evidence)) }] }
    const budget = Number(config.llmTimeoutMs)
    for (let attempt = 0; attempt <= RETRIES; attempt++) {
      const left = budget - (performance.now() - started)
      if (left < 2000) {
        record.status ||= 'timeout'
        break
      }
      try {
        const res = await fetch(`${String(config.llmBaseUrl).replace(/\/$/, '')}/chat/completions`, { method: 'POST', body: JSON.stringify(body),
          headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${config.llmApiKey}` }, signal: AbortSignal.timeout(Math.floor(left)) })
        const text = await res.text()
        if ([429, 500, 502, 503, 504].includes(res.status) && attempt < RETRIES) {
          record.status = `http_${res.status}`
          await new Promise(r => setTimeout(r, Math.min(1500 * (attempt + 1), Math.max(0, left - 2000))))
          continue
        }
        if (res.status === 400 && text.includes('temperature') && 'temperature' in body) {
          delete body.temperature // some newer models only accept their default temperature
          record.note = 'model refused temperature 0; used its default'
          continue
        }
        if (!res.ok) {
          record.status = res.status === 401 || res.status === 403 ? 'key_rejected' : `http_${res.status}`
          break
        }
        const data = JSON.parse(text)
        record.tokensIn = data.usage?.prompt_tokens ?? 0
        record.tokensOut = data.usage?.completion_tokens ?? 0
        raw = JSON.parse(String(data.choices[0].message.content).replace(/^```(json)?|```$/g, ''))
        const checked = validateAnswer(raw, evidence, byId)
        problems = checked.problems
        if (checked.answer.items.length) {
          answer = checked.answer
          record.status = 'ok'
        }
        else record.status = 'ai_explained_nothing' // a misread task: keep the fallback
        break
      }
      catch (error) {
        record.status = (error as Error).name === 'TimeoutError' ? 'timeout' : `error:${(error as Error).name}`
        if ((error as Error).name === 'TimeoutError') break
      }
    }
  }
  record.ms = Math.round(performance.now() - started)
  const cost = new Decimal(record.tokensIn).mul(config.llmPriceInPerMillion || 0).add(new Decimal(record.tokensOut).mul(config.llmPriceOutPerMillion || 0)).div(1e6)
  useDb().prepare(`INSERT INTO ai_calls (user_id, product_code, prompt_version, model, tokens_in, tokens_out, cost_usd, ms, status, problems)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(user.id, view.product, AI_PROMPT_VERSION, String(config.llmModel), record.tokensIn, record.tokensOut,
    cost.toString(), record.ms, record.status, JSON.stringify(problems))
  // the console log has no supplier text, no key and no personal data (PR-11)
  log('info', 'ai call', { requestId, product: view.product, promptVersion: AI_PROMPT_VERSION, model: config.llmModel, status: record.status,
    ms: record.ms, tokensIn: record.tokensIn, tokensOut: record.tokensOut, costUsd: cost.toString(), problems: problems.length, note: record.note || undefined })
  // evaluation only (NUXT_AI_RUN_LOG, off by default): input and output of each call, never the key or user names
  if (config.aiRunLog) {
    appendFileSync(String(config.aiRunLog), `${JSON.stringify({ time: new Date().toISOString(), product: view.product, promptVersion: AI_PROMPT_VERSION,
      model: config.llmModel, status: record.status, ms: record.ms, tokensIn: record.tokensIn, tokensOut: record.tokensOut, costUsd: cost.toString(),
      note: record.note || undefined, input: evidence, output: raw, problems })}
`)
  }
  const sources = Object.fromEntries([...byId].map(([id, r]) => [id, { supplier: r.supplier, text: r.text, kind: r.kind, date: r.date, source: r.source, item: r.item }]))
  return { ...answer, status: record.status, problems, promptVersion: AI_PROMPT_VERSION, model: answer.source === 'ai' ? config.llmModel : null, ms: record.ms, sources }
}
