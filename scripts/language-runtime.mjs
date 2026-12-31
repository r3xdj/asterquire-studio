import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createRequire } from 'node:module'

const root = fileURLToPath(new URL('../', import.meta.url))
const packages = createRequire(import.meta.url)('../package-lock.json').packages
// Keep Volar's dynamic require.resolve paths, TypeScript libraries and WASM intact.
export function languageFiles() {
  const files = new Map([['astro-check.cjs', path.join(root, 'scripts/astro-check.cjs')]])
  const visited = new Set()
  function visit(from, name, optional = false) {
    let key
    for (;;) {
      key = (from ? from + '/' : '') + 'node_modules/' + name
      if (packages[key] && fs.existsSync(path.join(root, key, 'package.json'))) break
      if (!from) {
        if (optional) return
        throw Error('Missing runtime dependency ' + name)
      }
      from = from.replace(/(?:^|\/)node_modules\/(?:@[^/]+\/)?[^/]+$/, '')
    }
    if (visited.has(key)) return
    visited.add(key)
    const pkg = packages[key]
    function walk(dir) {
      const src = path.join(root, dir)
      if (fs.lstatSync(src).isSymbolicLink()) throw Error('Unexpected linked dependency ' + dir)
      for (const f of fs.readdirSync(src, { withFileTypes: true })) {
        if (f.name.startsWith('.') || f.name === 'node_modules') continue
        const dest = dir + '/' + f.name
        if (f.isDirectory()) walk(dest)
        else if (f.isFile()) files.set(dest, path.join(src, f.name))
      }
    }
    walk(key)
    for (const dep of Object.keys({
      ...pkg.dependencies,
      ...pkg.optionalDependencies,
      ...pkg.peerDependencies,
    })) {
      if (pkg.peerDependenciesMeta?.[dep]?.optional && !pkg.dependencies?.[dep]) continue
      visit(key, dep, !!pkg.optionalDependencies?.[dep])
    }
  }
  for (const name of ['@astrojs/language-server', 'typescript', '@types/node']) visit('', name)
  return files
}
export function copyLanguageTools(resources) {
  for (const [file, from] of languageFiles()) {
    const dest = path.join(resources, 'astro-tools', file)
    fs.mkdirSync(path.dirname(dest), { recursive: true })
    fs.copyFileSync(from, dest)
  }
}
