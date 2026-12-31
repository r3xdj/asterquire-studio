import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import lock from '../package-lock.json' with { type: 'json' }

const root = fileURLToPath(new URL('../', import.meta.url))
export function notices() {
  const sections = ['LICENSE', 'CREDITS.md'].map((f) => fs.readFileSync(path.join(root, f), 'utf8'))
  const seen = new Set()
  for (const [folder, pkg] of Object.entries(lock.packages)) {
    if (!folder || !pkg.version || !folder.startsWith('node_modules/') || folder.includes('..'))
      continue
    const key = folder.split('node_modules/').pop() + '@' + pkg.version
    const dir = path.join(root, folder)
    if (seen.has(key) || !fs.existsSync(dir)) continue
    seen.add(key)
    const names = fs
      .readdirSync(dir, { withFileTypes: true })
      .filter(
        (f) =>
          f.isFile() &&
          /^(?:licen[cs]es?|notice|copying|thirdpartynotices|ofl)(?:[-.].*)?$/i.test(f.name),
      )
    sections.push(
      key + ' · ' + pkg.license,
      ...names.map((f) => fs.readFileSync(path.join(dir, f.name), 'utf8')),
    )
  }
  return sections.join('\n\n')
}
