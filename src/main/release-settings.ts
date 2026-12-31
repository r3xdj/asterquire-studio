import fs from 'node:fs'
import path from 'node:path'
import { hash, inside } from './store'

export function releaseSettings(root: string, snapshot?: ReadonlyMap<string, string>) {
  const file = 'src/lib/appearance.json'
  const fingerprint = snapshot?.get(file)
  if (!fingerprint) return { compression: undefined, board: true }
  const raw = fs.readFileSync(inside(root, file))
  if (hash(raw) !== fingerprint) throw Error('建置時外觀設定已變更 · ' + file)
  const settings = JSON.parse(raw.toString('utf8'))
  return {
    board: !settings.pages?.some(
      (p: { id: string; enabled: boolean }) => p.id === 'stickies' && p.enabled === false,
    ),
    compression: settings.images?.enabled === true ? fingerprint : undefined,
  }
}

// The Blog writes this into its disposable build cache, never dist.
// Records are only lookup keys. No path from this file is opened.
export function imageTransforms(root: string, fingerprint: string | undefined) {
  const records = new Map<string, { before: string; after: string }>()
  if (!fingerprint) return records
  const invalid = () => Error('缺少或無法核對發布壓縮紀錄 · src/lib/appearance.json')
  const cache = path.join(root, '.astro')
  if (!fs.lstatSync(cache, { throwIfNoEntry: false })?.isDirectory()) throw invalid()
  const file = inside(cache, 'blog-build-images.json')
  const stat = fs.lstatSync(file, { throwIfNoEntry: false })
  if (!stat?.isFile() || stat.size > 16_000_000) throw invalid()
  try {
    const data = JSON.parse(fs.readFileSync(file, 'utf8'))
    if (data.settings !== fingerprint || !Array.isArray(data.records)) throw invalid()
    for (const row of data.records) {
      if (
        typeof row.target !== 'string' ||
        !/\.(?:png|jpe?g|webp|avif)$/i.test(row.target) ||
        records.has(row.target) ||
        ![row.before, row.after].every((v) => typeof v === 'string' && /^[a-f0-9]{64}$/.test(v)) ||
        row.before === row.after
      )
        throw invalid()
      records.set(row.target, row)
    }
  } catch {
    throw invalid()
  }
  return records
}
