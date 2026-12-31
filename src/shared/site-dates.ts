import type { Opened } from './model'

// This adapter changes only known anchors. Every edit is reviewed together.
export const configPath = 'src/content.config.ts'
const changes: Record<string, [string, string][]> = {
  [configPath]: [
    [
      'description: z.string().nullish(), cover:',
      'updated: z.union([z.string(), z.date()]).nullish(),\n  description: z.string().nullish(), cover:',
    ],
    [
      'title: true, date: true, categories: true',
      'title: true, date: true, updated: true, categories: true',
    ],
  ],
  'scripts/seal-posts.mjs': [
    [
      'title: data.title, date: data.date,',
      'title: data.title, date: data.date, updated: data.updated,',
    ],
  ],
  'src/lib/content.ts': [
    ['  publishedAt: string;', '  publishedAt: string;\n  updated?: string;'],
    [
      'title: data.title, publishedAt,\n      description:',
      'title: data.title, publishedAt, updated: dateOf(data.updated ?? undefined),\n      description:',
    ],
    [
      'title: data.title, publishedAt, date: publishedAt.slice(0, 10),',
      'title: data.title, publishedAt, updated: dateOf(data.updated ?? undefined), date: publishedAt.slice(0, 10),',
    ],
  ],
  'src/pages/[...slug].astro': [
    [
      '{post.locked ? <span>密碼保護</span> : !isFragment && <span>約 {post.minutes} 分鐘</span>}',
      `{post.updated && <span class="article-updated">更新於 <time datetime={post.updated.replace(' ', 'T')} title={post.updated}>{post.updated.slice(0,10).replaceAll('-', '.')}</time></span>}
            {post.locked ? <span>密碼保護</span> : !isFragment && <span>約 {post.minutes} 分鐘</span>}`,
    ],
  ],
  'src/pages/atom.xml.ts': [
    [
      '  const entries = posts.map(({ post, time }) => {',
      `  const changed = posts.map(({ post, time }) => {
    const modified = publishTime(post.updated ?? '');
    return { post, time, updated: Number.isFinite(modified) ? Math.max(time, modified) : time };
  });
  const entries = changed.map(({ post, time, updated }) => {`,
    ],
    [
      '<updated>${iso(time)}</updated>',
      '<published>${iso(time)}</published><updated>${iso(updated)}</updated>',
    ],
    [
      'iso(posts[0]?.time ?? 0)',
      'iso(changed.reduce((max, entry) => Math.max(max, entry.updated), 0))',
    ],
  ],
}
export const dateFiles = Object.keys(changes)
export function dateTemplate(path: string, input: string) {
  const eol = input.includes('\r\n') ? '\r\n' : '\n'
  let raw = input.replaceAll('\r\n', '\n')
  for (const [anchor, replacement] of changes[path]) {
    // The appearance version gates reading time independently of the update date.
    const matchVersion = (s: string) => {
      if (path !== 'src/pages/[...slug].astro') return s
      if (raw.includes("!isFragment && feature('minutes') &&"))
        s = s.replace('!isFragment &&', "!isFragment && feature('minutes') &&")
      if (raw.includes('<span>{t.rProtected}</span>'))
        s = s
          .replace('密碼保護', '{t.rProtected}')
          .replace('約 {post.minutes} 分鐘', "{t.rTime.replace('%',String(post.minutes))}")
          .replace('更新於 ', '{t.rUpdated} ')
      return s
    }
    const before = matchVersion(anchor)
    const after = matchVersion(replacement)
    const done = raw.split(after).length - 1
    if (done === 1) continue
    if (done || raw.split(before).length !== 2) throw Error('無法確認版面位置，已停止套用 · ' + path)
    raw = raw.replace(before, () => after)
  }
  return raw.replaceAll('\n', eol)
}
export function dateEdits(files: Opened[]) {
  return dateFiles.flatMap((path) => {
    const file = files.find((f) => f.path === path)
    if (!file) throw Error('缺少 ' + path + '，仍會在 Markdown 儲存更新時間')
    const raw = dateTemplate(path, file.raw)
    return raw === file.raw ? [] : [{ path, version: file.version, raw, before: file.raw }]
  })
}
