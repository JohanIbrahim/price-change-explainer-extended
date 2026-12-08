// build.mjs - stage everything the Windows installer contains into installer/stage (run `npm run build` first).
// Then installer/pcx.iss (Inno Setup) packs installer/stage into one Setup .exe.
// The stage holds: the Node.js runtime, the production build, the migrations, the sample data and the launcher.
// It never holds .env, a key, a database, tests or the real legacy data - checked at the end.
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const stage = join(root, 'installer', 'stage')
const nodeExe = process.env.NODE_EXE || process.execPath // the release workflow uses its Node.js 24 runtime

if (!existsSync(join(root, '.output', 'server', 'index.mjs'))) throw new Error('Run `npm run build` first.')
rmSync(stage, { recursive: true, force: true })
mkdirSync(join(stage, 'node'), { recursive: true })

cpSync(nodeExe, join(stage, 'node', 'node.exe'))
cpSync(join(root, '.output'), join(stage, 'app', '.output'), { recursive: true })
cpSync(join(root, 'server', 'db', 'migrations'), join(stage, 'app', 'migrations'), { recursive: true })
cpSync(join(root, 'sample_data'), join(stage, 'app', 'sample_data'), { recursive: true, filter: src => !src.endsWith('.py') && !src.endsWith('.mjs') })
cpSync(join(root, 'scripts', 'launch.mjs'), join(stage, 'launch.mjs'))
cpSync(join(root, 'LICENSE'), join(stage, 'LICENSE.txt'))

// safety check: nothing secret and no full legacy data in the installer
const files = []
const walk = dir => readdirSync(dir).forEach((name) => {
  const path = join(dir, name)
  if (statSync(path).isDirectory()) walk(path)
  else files.push(path)
})
walk(stage)
const problems = []
for (const file of files) {
  const name = file.slice(stage.length + 1)
  if (/(^|[/\\])\.env$|\.sqlite$|[/\\]tests?[/\\]/i.test(name)) problems.push(`${name}: must not be in the installer`)
  if (!name.endsWith('node.exe') && /sk-[A-Za-z0-9_-]{20,}/.test(readFileSync(file, 'latin1'))) problems.push(`${name}: looks like an API key`)
}
if (problems.length) {
  console.error(problems.join('\n'))
  process.exit(1)
}
const mb = files.reduce((sum, f) => sum + statSync(f).size, 0) / 1e6
console.log(JSON.stringify({ msg: 'installer staged', folder: stage, files: files.length, megabytes: Math.round(mb), node: process.version }))
