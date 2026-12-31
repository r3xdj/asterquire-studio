import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import type { TestContext } from 'node:test'

export function temporary(t: TestContext) {
  const parent = fs.realpathSync.native(process.env.RUNNER_TEMP || os.tmpdir())
  const dir = fs.mkdtempSync(path.join(parent, 'aq-'))
  function cleanup() {
    if (fs.existsSync(dir) && fs.realpathSync.native(dir) === dir && path.dirname(dir) === parent)
      fs.rmSync(dir, { recursive: true, force: true, maxRetries: 8 })
  }
  const stop = () => process.exit(1)
  process.once('exit', cleanup)
  process.once('SIGINT', stop)
  process.once('SIGTERM', stop)
  t.after(() => {
    cleanup()
    process.off('exit', cleanup)
    process.off('SIGINT', stop)
    process.off('SIGTERM', stop)
  })
  return dir
}
export const word = () => '字' + randomUUID().slice(0, 8)
export function project(t: TestContext) {
  const dir = temporary(t)
  const root = path.join(dir, word())
  const profile = path.join(dir, 'profile')
  function put(file: string, data: unknown = '') {
    const dest = path.join(root, file)
    fs.mkdirSync(path.dirname(dest), { recursive: true })
    fs.writeFileSync(dest, typeof data === 'string' ? data : JSON.stringify(data))
  }
  const api = {
    theme: 1,
    format: 1,
    version: '0.1.0-beta',
    capabilities: [
      'articles',
      'library',
      'designer',
      'site',
      'services',
      'theme-updates',
      'profile-icons',
    ],
  }
  const manifest = { asterquire: api, dependencies: { astro: '^7.0.0' } }
  put('package.json', manifest)
  put('src/content.config.ts', fs.readFileSync('contracts/blog-modular.txt', 'utf8'))
  for (const f of [
    'astro.config.mjs',
    'src/components/HomePage.astro',
    'scripts/prepare.mjs',
    'scripts/post.mjs',
    'scripts/dev.mjs',
  ])
    put(f)
  put('src/lib/site.json', {})
  put('src/lib/services.json', {
    siteUrl: 'https://example.org',
    base: '/',
    icon: '/icon.svg',
    contributions: '',
    giscus: { repo: '', repoId: '', categoryId: '', lang: 'auto', mapping: 'pathname' },
  })
  fs.mkdirSync(path.join(root, 'source/_posts'), { recursive: true })
  return { root, profile, put, manifest }
}
