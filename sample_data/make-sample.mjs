// make-sample.mjs - cut the small sample out of the full legacy folders, by script (SUBMISSION.md 3.6).
// Nothing is edited by hand. Usage:
//   node sample_data/make-sample.mjs <full exports folder> <full company_files folder> [output folder]
// Keeps 3 products (eval_split.json "sample_data", never the unseen evaluation products) and only the lines, items,
// suppliers, price lists and old BOM sheets they use. Lines are copied as they are, so the layout is unchanged.
// The data is the course's fictional legacy data: no real companies or people.
import { copyFileSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const split = JSON.parse(readFileSync(join(here, '..', 'eval_split.json'), 'utf8'))
const PRODUCTS = new Set(split.sample_data)
if (split.holdout_unseen.some(p => PRODUCTS.has(p))) throw new Error('the sample must not contain evaluation products')

const [exportsDir, companyDir, outArg] = process.argv.slice(2)
if (!exportsDir || !companyDir) throw new Error('Usage: node sample_data/make-sample.mjs <exports folder> <company_files folder> [output]')
const out = resolve(outArg || here)
const outExports = join(out, 'exports')
const outCompany = join(out, 'company_files')

// the short codes (100015, 200002) in one line
const numbers = line => new Set([...line.matchAll(/\b0*(\d{6})\b/g)].map(m => m[1]))
const overlaps = (a, b) => [...a].some(x => b.has(x))
const read = path => readFileSync(path, 'utf8').replace(/^\uFEFF/, '')
const lines = path => read(path).match(/[^\n]*\n|[^\n]+$/g) || [] // keeps the line ends

// copy title, page and column lines; copy a data line only when keep(line) says so
function cutList(name, keep) {
  const kept = lines(join(exportsDir, name)).filter(line => !(/^\d/.test(line) || line.startsWith('*')) || keep(line))
  writeFileSync(join(outExports, name), kept.join(''))
}

for (const folder of [outExports, outCompany]) {
  rmSync(folder, { recursive: true, force: true })
  mkdirSync(folder, { recursive: true })
}
const bomLines = read(join(exportsDir, 'SAP_EXPORT_BOM.csv')).split(/\r?\n/)
  .filter(line => /^\d/.test(line) && overlaps(numbers(line.split(';')[0]), PRODUCTS))
const items = new Set(bomLines.map(line => line.split(';')[3].trim().replace(/^0+/, '')))
for (const name of ['SAP_EXPORT_BOM.csv', 'SAP_EXPORT_COSTED_BOM.csv']) cutList(name, line => overlaps(numbers(line), PRODUCTS))

const vendors = new Set()
cutList('SAP_EXPORT_PRICE_CONDITIONS.csv', (line) => {
  if (line.startsWith('*')) return false // per-vendor count lines would no longer be true
  const cells = line.split(';')
  if (!items.has(cells[2].trim().replace(/^0+/, ''))) return false
  vendors.add(cells[0].trim().replace(/^0+/, ''))
  return true
})

// SE16 tables: keep the header, the rows we use, and correct the "entries selected" count
for (const [name, keys] of [['SE16_MARA.txt', new Set([...items, ...PRODUCTS])], ['SE16_LFA1.txt', vendors], ['SE16_TCURR.txt', null]]) {
  const all = lines(join(exportsDir, name))
  const start = all.findIndex(line => line.includes('\t'))
  const body = all.slice(start + 1).filter(line => !keys || keys.has(line.split('\t')[0].replace(/^0+/, '')))
  const head = all.slice(0, start + 1).map(line => (line.includes('entries selected') ? line.replace(/\d+(?=\s*$)/, String(body.length)) : line))
  writeFileSync(join(outExports, name), [...head, ...body].join(''))
}

for (const [sub, wanted] of [['Old Product Bom', name => [...PRODUCTS].some(p => name.includes(`_${p}_`))],
  ['price_lists', name => items.has(name.match(/_(\d{6})_/)?.[1])]]) {
  mkdirSync(join(outCompany, sub))
  for (const name of readdirSync(join(companyDir, sub)).filter(n => /\.xls[xm]$/i.test(n) && wanted(n))) {
    copyFileSync(join(companyDir, sub, name), join(outCompany, sub, name))
  }
}
console.log(`sample: products ${[...PRODUCTS].join(', ')}, ${items.size} items, ${vendors.size} vendors -> ${out}`)
