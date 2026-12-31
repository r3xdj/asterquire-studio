import fs from 'node:fs'
import { manifest, withLegacy, articleFile, planFile, type Plan } from '../shared/reservations'
import { version, hash, read, type Change } from './store'
import type { Workspace } from './workspace'
import type { Input } from '../shared/api'

const marker = 'const current = series.findIndex(item => item.slug === post?.slug);'
const before =
  "          <summary>{post.series} <span>第 {current + 1} / {series.length} 篇</span></summary>\n          <ol>{series.map((part,i) => <li><a href={part.url} aria-current={i === current ? 'page' : undefined}>{part.title}</a></li>)}\n            {post.pendingChapter && series.length < 3 && !series.some(part => part.title === post.pendingChapter) && <li>{post.pendingChapter} · 撰寫中</li>}\n          </ol>\n"
const script =
  "import planData from '../lib/series-plan.json';\ntype PlannedPart = { order: number; title: string };\nconst planned = (planData.series as {name: string; slots: PlannedPart[]}[]).find(entry => entry.name === post?.series);\nconst upcoming = planned?.slots ?? (post?.pendingChapter && !series.some(part => part.title === post.pendingChapter)\n  ? [{order: 3, title: post.pendingChapter}] : []);\nconst chaptersToShow = [\n  ...series.map((part, i) => ({ order: part.order ?? i+1, title: part.title, url: part.url, current: i === current })),\n  ...upcoming.filter(slot => !series.some((part, i) => (part.order ?? i+1) === slot.order))\n    .map(slot => ({ ...slot, url: '', current: false }))\n].sort((a,b) => a.order - b.order);\nconst upcomingCount = chaptersToShow.length - series.length;"
const markup =
  "          <summary>{post.series} <span>第 {post.order ?? current + 1} 篇 · 已收錄 {series.length} 篇{upcomingCount > 0 && ' · 預訂 ' + upcomingCount + ' 篇'}</span></summary>\n          <ol>{chaptersToShow.map(part => <li value={part.order}>\n            {part.url ? <a href={part.url} aria-current={part.current ? 'page' : undefined}>{part.title}</a>\n              : <span data-reserved-chapter={part.order}>{part.title} · 撰寫中</span>}\n          </li>)}</ol>\n"
const translatedBefore = before
  .replace('第 {current + 1} / {series.length} 篇', "{t.rSeriesItem.replace('%',`${current + 1} / ${series.length}`)}")
  .replace('撰寫中', '{t.rWriting}')
const translatedMarkup = markup
  .replace(
    "第 {post.order ?? current + 1} 篇 · 已收錄 {series.length} 篇{upcomingCount > 0 && ' · 預訂 ' + upcomingCount + ' 篇'}",
    "{t.rSeriesItem.replace('%',String(post.order ?? current + 1))} · {t.rCollected.replace('%',String(series.length))}{upcomingCount > 0 && ' · ' + t.rReserved.replace('%',String(upcomingCount))}",
  )
  .replace('撰寫中', '{t.rWriting}')
function articleTemplate(raw: string) {
  const code = raw.replace(/\r\n/g, '\n')
  const multilingual = code.includes('t.rSeriesItem.replace(')
  const sourceMarkup = multilingual ? translatedBefore : before
  const targetMarkup = multilingual ? translatedMarkup : markup
  if (code.includes(script) && code.includes(targetMarkup)) return { state: 'active' as const }
  if (
    code.includes('series-plan.json') ||
    code.includes('chaptersToShow') ||
    code.split(marker).length !== 2 ||
    code.split(sourceMarkup).length !== 2
  )
    return { state: 'unsupported' as const }
  const nl = raw.includes('\r\n') ? '\r\n' : '\n'
  const line = (s: string) => s.replaceAll('\n', nl)
  return {
    state: 'available' as const,
    raw: raw.replace(marker, marker + nl + line(script)).replace(line(sourceMarkup), line(targetMarkup)),
  }
}
export function savedPlans(w: Workspace) {
  const file = w.store.file(planFile)
  if (!fs.existsSync(file)) return []
  try {
    return manifest.parse(JSON.parse(read(file))).series
  } catch {
    throw Error('系列預訂檔格式不符，請先核對 ' + planFile)
  }
}
export function shelf(w: Workspace) {
  const stored = savedPlans(w)
  const entries = w.list().filter((m) => m.kind === 'post' || m.kind === 'draft')
  const plans = withLegacy(stored, entries)
  const page = w.store.file(articleFile)
  const state = fs.existsSync(page) ? articleTemplate(read(page)).state : ('unsupported' as const)
  const fingerprint = hash(
    JSON.stringify([
      version(page),
      version(w.store.file(planFile)),
      entries
        .filter((m) => m.series)
        .map((m) => [m.path, m.version, m.series, m.order])
        .sort(),
    ]),
  )
  return { plans, explicit: stored.map((x) => x.name), state, fingerprint }
}
export function reserve(w: Workspace, request: Input['reserve']) {
  w.authorize()
  w.scan()
  const { plans, explicit, state, fingerprint } = shelf(w)
  if (request.fingerprint !== fingerprint) throw Error('系列或版面已變動，請重新開啟預訂')
  const { name, slots } = request.plan
  const original = plans.find((p) => p.name === name)
  const claimed = w
    .list()
    .filter((m) => ['post', 'draft'].includes(m.kind) && m.series === name)
  for (const slot of slots) {
    const taken = claimed.find((e) => e.order === slot.order)
    if (taken && !original?.slots.some((s) => s.order === slot.order))
      throw Error('第 ' + slot.order + ' 篇已有原稿，請選擇其他篇序')
  }
  const data: Plan[] = plans.filter((p) => p.name !== name && explicit.includes(p.name))
  const legacy = withLegacy([], claimed).length > 0
  if (slots.length || legacy) data.push({ name, slots: [...slots].sort((a, b) => a.order - b.order) })
  const checked = manifest.safeParse({
    version: 1,
    series: data.sort((a, b) => a.name.localeCompare(b.name, 'zh-Hant')),
  })
  if (!checked.success) throw Error('請確認篇序沒有重複，且名稱及標題有效')
  const json = JSON.stringify(checked.data, null, 2) + '\n'
  const changes: Change[] = []
  const planPath = w.store.file(planFile)
  const existing = version(planPath)
  if (existing !== hash(json))
    changes.push({ path: planFile, before: existing, bytes: Buffer.from(json) })
  let diff = ''
  if (request.install && state !== 'active') {
    if (state !== 'available') throw Error('文章版面不相容，仍可只在工作室管理預訂')
    const file = w.store.file(articleFile),
      raw = read(file),
      next = articleTemplate(raw)
    if (!next.raw) throw Error('版面已變更')
    changes.push({ path: articleFile, before: hash(raw), bytes: Buffer.from(next.raw) })
    diff = script + '\n' + markup
  }
  const token = hash(
    JSON.stringify([fingerprint, changes.map((c) => [c.path, c.before, c.bytes && hash(c.bytes)])]),
  )
  if (request.confirm) {
    if (request.confirm !== token) throw Error('內容已變更，請重新預覽')
    if (!changes.length) throw Error('沒有要變更的內容')
    w.store.commit('系列預訂 · ' + name, changes)
    w.scan()
  }
  return { files: changes.map((c) => c.path), token, json, diff, removed: diff ? before : '' }
}
