import { readdir } from 'node:fs/promises'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { join, relative } from 'node:path'
import {validateAgentKit} from '../src/agent-kit.js'

const root = fileURLToPath(new URL('../', import.meta.url))
const kit=validateAgentKit()
console.log(`Agent 能力包已校验：${kit.skills.length} 个 Skills、${kit.tools.length} 个工具。`)
async function filesIn(directory) {
  let entries
  try { entries = await readdir(directory, { withFileTypes: true }) }
  catch (error) { if (error.code === 'ENOENT') return []; throw error }
  const files = []
  for (const entry of entries) {
    const path = join(directory, entry.name)
    if (entry.isDirectory()) files.push(...await filesIn(path))
    else if (entry.isFile() && /\.(?:js|cjs|mjs)$/.test(entry.name)) files.push(path)
  }
  return files
}
const groups = await Promise.all(['src', 'scripts', 'tests', 'lib'].map(name => filesIn(join(root, name))))
const files = groups.flat().sort()
let failed = false
for (const file of files) {
  const result = spawnSync(process.execPath, ['--check', file], { encoding: 'utf8', shell: false })
  if (result.error || result.status !== 0) {
    failed = true
    console.error(`语法检查失败：${relative(root, file)}`)
    console.error(result.error?.message || result.stderr || result.stdout)
  }
}
if (!files.length) throw new Error('没有找到可检查的 JavaScript 文件。')
if (failed) process.exitCode = 1
else console.log(`已通过 ${files.length} 个 JavaScript 文件的语法检查。`)
