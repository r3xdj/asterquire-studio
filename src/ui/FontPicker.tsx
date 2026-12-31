import { tr } from './i18n'
import { useEffect, useRef, useState } from 'react'
import { webFontSource } from '../shared/appearance-schema'
import CreatableSelect from 'react-select/creatable'
import { askStudio } from './Confirm'
import type { SelectInstance } from 'react-select'
import { catalog, findFont, groups, specimenURL, stockGoogle } from '../shared/font-catalog'
import { api, useStudio } from './studio'
import { itemCommands } from './design-actions'
import type { Appearance } from '../shared/appearance-schema'
type Files = Appearance['webFonts']
const defaults = [...stockGoogle, 'LXGW WenKai TC']
const valid = (name: string) => /^[\p{L}\p{M}\p{N} ._-]{1,72}$/u.test(name) && !!name.trim()
let installed: Promise<string[]> | undefined
const load = () =>
  api('fonts', null).then((list) => list.filter(valid).sort((a, b) => a.localeCompare(b, 'zh-Hant')))
const alias = (name: string) => 'Asterquire Preview ' + name
export function sampleFace(name?: string, files?: Files) {
  if (!name) return
  return files?.some((f) => f.family === name && !/^https:/i.test(f.file)) ? alias(name) : name
}

type Choice = { value: string; label: string; source: string; keywords: string; google?: boolean }
const common = [
  'Microsoft JhengHei',
  'Microsoft JhengHei UI',
  'Noto Sans CJK TC',
  'Noto Serif CJK TC',
  'Source Han Sans TC',
  'Source Han Serif TC',
  'PMingLiU',
  'DFKai-SB',
  'Segoe UI',
  'Georgia',
  'Arial',
  'Consolas',
  'Cascadia Mono',
  'Fira Code',
  'JetBrains Mono',
]
export function FontPicker({
  value,
  change,
  files,
  editor = false,
  label = '選擇字型',
  compact = false,
  google,
  enabled = true,
}: {
  value?: string
  change: (v?: string, google?: boolean) => void
  files?: Files
  editor?: boolean
  label?: string
  compact?: boolean
  google?: boolean
  enabled?: boolean
}) {
  const s = useStudio()
  const capable = !editor && s.entries.some((e) => e.path === 'src/lib/font-catalog.ts')
  const [filter, choose] = useState('全部')
  const [local, update] = useState<string[]>([])
  const [note, notice] = useState('')
  const [open, toggle] = useState(false)
  const [text, write] = useState('')
  async function scan(force = false) {
    if (force) installed = undefined
    try {
      const list = await (installed ??= load())
      if (!list.length) throw Error()
      update(list)
      notice(tr('已讀取 {count} 種本機字型').replace('{count}', String(list.length)))
    } catch {
      notice(tr('系統無法列出字型，可輸入字型名稱。'))
    }
  }
  useEffect(() => {
    void scan()
  }, [])
  const entries: Choice[] = []
  const add = (value: string, source: string, keywords = '', google?: boolean) => {
    entries.push({ value, label: value, source, keywords, google })
  }
  const taken = new Set(files?.map((f) => f.family.toLowerCase()))
  if (!editor) {
    files?.forEach((f) => add(f.family, /^https:/i.test(f.file) ? '外部 WOFF' : '網站自帶', '自訂'))
    if (!taken.has('lxgw wenkai tc'))
      add('LXGW WenKai TC', 'Fontsource', '繁中 中文 霞鶩文楷 手寫 楷書')
    for (const spec of catalog) {
      const stock = stockGoogle.includes(spec.family)
      if ((!stock && !capable) || taken.has(spec.family.toLowerCase())) continue
      add(
        spec.family,
        'Google Fonts',
        spec.group + ' ' + spec.keywords + (spec.group === '等寬' ? ' 程式碼' : ''),
        stock ? undefined : true,
      )
    }
  }
  const occupied = new Set(entries.filter((x) => !x.google).map((x) => x.value.toLowerCase()))
  // Website fonts can target a different OS. Keep exact common family names
  // ahead of partial matches (e.g. Georgia vs Noto Sans Georgian on Linux).
  const system = new Set(local.map((name) => name.toLowerCase()))
  for (const name of common) {
    const key = name.toLowerCase()
    if (occupied.has(key) || (editor && !system.has(key))) continue
    add(name, system.has(key) ? '本機常用' : '指定')
    occupied.add(key)
  }
  for (const name of local) {
    if (!occupied.has(name.toLowerCase())) add(name, '本機')
  }
  if (!editor) for (const n of ['system-ui', 'sans-serif', 'serif', 'monospace']) add(n, '通用')
  const current = !value
    ? null
    : (entries.find((o) => o.value === value && !!o.google === !!google) ??
      entries.find((o) => o.value === value && !o.google) ?? {
        value,
        label: value,
        source: '指定',
        keywords: '',
      })
  const options = entries.filter(
    (o) =>
      filter === '全部' ||
      (filter === '本機' ? o.source.startsWith('本機') : o.keywords.includes(filter)),
  )
  const specimen = current?.source === 'Google Fonts' && specimenURL(value!)
  const input = useRef<SelectInstance<Choice, false>>(null)
  const id = (o: Choice) => o.value + (o.google ? '@web' : '')
  const matches = (o: Choice, q: string) =>
    [o.value,o.keywords,o.source,tr(o.source),tr(findFont(o.value)?.group || '')].join(' ')
      .toLocaleLowerCase()
      .includes(q.trim().toLocaleLowerCase())
  return (
    <div
      className="fontSelect"
      {...itemCommands({
        rename: () => {
          write(value || '')
          toggle(true)
        },
        renameTitle: '輸入字型名稱',
        remove: value ? () => change() : undefined,
        removeTitle: '還原預設字型',
      })}
    >
      {capable && !compact && (
        <div className="typeFilters" role="group" aria-label="篩選字型">
          {['全部', ...groups, '本機'].map((g) => (
            <button
              type="button"
              key={g}
              aria-pressed={filter === g}
              onClick={() => {
                choose(g)
                requestAnimationFrame(() => {
                  input.current?.focus()
                  input.current?.openMenu('first')
                })
              }}
            >
              {tr(g)}
            </button>
          ))}
        </div>
      )}
      <CreatableSelect<Choice, false>
        ref={input}
        classNamePrefix="family"
        aria-label={tr(label)}
        isClearable
        unstyled
        placeholder={editor ? '搜尋已安裝的系統字型…' : '搜尋字型、思源、手寫、程式碼…'}
        noOptionsMessage={() =>
          tr(filter === '全部' ? '搜尋字型或手動輸入名稱' : '這個分類沒有符合的字型，請切回全部')
        }
        options={options}
        value={current}
        getOptionValue={id}
        filterOption={(o, input) => matches(o.data, input)}
        isValidNewOption={(q) => filter === '全部' && valid(q) && !entries.some((o) => matches(o, q))}
        getNewOptionData={(q) => ({ label: q.trim(), value: q.trim(), source: '指定', keywords: '' })}
        onChange={(v) => {
          if (!v || valid(v.value)) change(v?.value.trim(), v?.google)
          else notice(tr('請使用中英文、數字、空格、點、底線或連字號。'))
        }}
        formatOptionLabel={(item) => (
          <span className="typeOption">
            <span style={{ fontFamily: editor ? item.value : sampleFace(item.value, files) }}>
              {item.label}
            </span>
            <small>
              {!compact && item.source === 'Google Fonts' ? tr(findFont(item.value)?.group || '') + ' · ' : ''}
              {tr(item.source)}
            </small>
          </span>
        )}
        maxMenuHeight={238}
        menuPlacement="auto"
      />
      {specimen && (
        <div className="typeInfo">
          <small>
            {enabled
              ? '網站連線載入，表單使用本機替代字型。'
              : '已關閉 Google Fonts，網站沿用本機替代字型。'}
          </small>
          <button
            type="button"
            title="在預設瀏覽器查看 Google Fonts"
            onClick={() => void api('browse', specimen).catch(() => notice(tr('無法開啟官方字樣')))}
          >
            官方字樣 ↗
          </button>
        </div>
      )}
      {!compact && (
        <div className="row wrap">
          <button type="button" onClick={() => scan(true)}>
            列出本機字型
          </button>
          <small>{note}</small>
        </div>
      )}
      {editor &&
        value &&
        local.length > 0 &&
        !local.some((n) => n.toLowerCase() === value.toLowerCase()) && (
          <p role="status">此裝置未列出「{value}」。保留這個設定，若未安裝會自動改用系統替代字型。</p>
        )}
      {open && (
        <input
          autoFocus
          aria-label="輸入字型名稱"
          value={text}
          onChange={(e) => write(e.target.value)}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing) return
            if (e.key === 'Escape' || e.key === 'Enter') {
              e.preventDefault()
              e.stopPropagation()
              if (e.key === 'Enter') {
                if (!valid(text)) {
                  notice(tr('請輸入有效的字型名稱'))
                  return
                }
                if (text.trim() !== value) change(text.trim())
              }
              toggle(false)
            }
          }}
          onBlur={() => toggle(false)}
        />
      )}
    </div>
  )
}
export function useFaces(files: Files) {
  const ids = JSON.stringify((files || []).filter((f) => !/^https:/i.test(f.file)))
  const [missing, setMissing] = useState<string[]>([])
  useEffect(() => {
    let live = true
    const loaded: FontFace[] = []
    setMissing([])
    async function read() {
      // Avoid keeping several base64 IPC transfers in memory at the same time.
      for (const { file, family } of JSON.parse(ids) as NonNullable<Files>) {
        if (!live) return
        try {
          const data = await api('readFont', file)
          if (!live) return
          const font = await new FontFace(
            alias(family),
            'url(data:font/' + file.split('.').pop() + ';base64,' + data + ')',
          ).load()
          if (!live) return
          loaded.push(font)
          document.fonts.add(font)
        } catch {
          if (live) setMissing((prev) => [...prev, family])
        }
      }
    }
    void read()
    return () => {
      live = false
      for (const f of loaded) document.fonts.delete(f)
    }
  }, [ids])
  return missing
}
export function WebFontPanel({
  data,
  change,
}: {
  data: Appearance
  change: (p: Partial<Appearance>) => void
}) {
  const [name, set] = useState(''),
    [file, pick] = useState<File>(),
    [note, tell] = useState(''),
    [working, busy] = useState(false)
  const files = data.webFonts || []
  const [remote, mode] = useState(false),
    [url, link] = useState('')
  const [editing, choose] = useState('')
  const family = name.trim()
  const conflict =
    files.some((x) => x.family !== editing && x.family.toLowerCase() === family.toLowerCase()) ||
    [...defaults, 'serif', 'sans-serif', 'monospace', 'system-ui', 'Ink'].some(
      (f) => family.toLowerCase() === f.toLowerCase(),
    )
  function reset() {
    set('')
    pick(undefined)
    choose('')
    link('')
  }
  async function attach() {
    if (working) return
    if (remote) {
      if (!webFontSource(url) || !/^https:/i.test(url))
        return tell('請貼上 HTTPS 的 .woff 或 .woff2 直連，不能使用 CSS 網址。')
      change({ webFonts: [...files, { family, file: url }] })
      tell('已登記 ' + family + '。請在上方選取字型，並於 Astro 實景核對跨來源載入。')
      reset()
      return
    }
    if (!file) return
    busy(true)
    try {
      if (!/\.woff2?$/i.test(file.name) || file.size > 12582912)
        throw Error('支援最大 12 MB 的 WOFF 和 WOFF2。')
      await new FontFace('StudioTest', await file.arrayBuffer()).load()
      if (
        !(await askStudio(
          '請確認具備網站散布授權。字型檔會立即加入 assets/fonts 並進入版本紀錄。套用表單才會啟用，復原表單會保留檔案。',
          'media',
          file.name,
        ))
      )
        return
      const encoded = await new Promise<string>((resolve, reject) => {
        const r = new FileReader()
        r.onload = () => resolve(String(r.result).split(',')[1])
        r.onerror = () => reject(Error('無法讀取字型'))
        r.readAsDataURL(file)
      })
      const path = await api('writeFont', encoded)
      change({ webFonts: [...files, { family, file: path }] })
      tell('已加入 ' + family + '。請在上方選取要套用的文字，並將檔案一起提交。')
      reset()
    } catch (e) {
      tell(e instanceof Error ? e.message : '無法加入字型。')
    } finally {
      busy(false)
    }
  }
  async function modify(old: string, next?: string) {
    const refs =
      Object.values(data.fonts).filter((f) => f?.family === old).length +
      data.overrides.filter((f) => f.family === old).length
    if (
      !next &&
      !(await askStudio(
        '解除網站字型並還原 ' + refs + ' 處文字設定。保留檔案。自訂 CSS 需自行核對。',
        'remove',
        old,
      ))
    )
      return
    const updated = files.flatMap((x) =>
      x.family !== old ? [x] : next ? [{ ...x, family: next }] : [],
    )
    change({
      webFonts: updated.length ? updated : undefined,
      fonts: Object.fromEntries(
        Object.entries(data.fonts).map(([k, v]) => [k, v?.family === old ? { ...v, family: next } : v]),
      ),
      overrides: data.overrides.map((v) => (v.family === old ? { ...v, family: next } : v)),
    })
    tell('已更新 ' + refs + ' 處文字設定，請另外核對自訂 CSS。')
    reset()
  }
  return (
    <details className="designPane">
      <summary>網站自帶字型 · WOFF / WOFF2（{files.length}）</summary>
      <p>讀者不必安裝。請只加入取得網站授權的字型，最大 12 MB。</p>
      <fieldset disabled={working} style={{ border: 0, padding: 0 }}>
        <div className="paperChips">
          {files.map((x) => (
            <button
              key={x.family}
              style={{ fontFamily: sampleFace(x.family, files) }}
              aria-pressed={editing === x.family}
              {...itemCommands({
                rename: () => {
                  choose(x.family)
                  set(x.family)
                },
                remove: () => modify(x.family),
              })}
              onClick={() => {
                choose(x.family)
                set(x.family)
              }}
            >
              {x.family}
            </button>
          ))}
        </div>
        {!editing && (
          <div className="paperChips">
            <button
              aria-pressed={!remote}
              onClick={() => {
                mode(false)
                reset()
                tell('')
              }}
            >
              本機檔案
            </button>
            <button
              aria-pressed={remote}
              onClick={() => {
                mode(true)
                reset()
                tell('')
              }}
            >
              外部 WOFF 連結
            </button>
          </div>
        )}
        {!editing && remote && (
          <>
            <input
              type="url"
              aria-label="字型直連"
              placeholder="https://example.org/type.woff2"
              value={url}
              onChange={(e) => link(e.target.value.trim())}
            />
            <p>
              使用提供跨來源授權的字型直連。套用此字型的網站與實景會連線至對方，Studio
              表單不會抓取外部檔案。
            </p>
          </>
        )}
        {!editing && !remote && (
          <input
            type="file"
            aria-label="選擇網站字型檔"
            accept=".woff,.woff2"
            onChange={(e) => {
              const f = e.target.files?.[0]
              pick(f)
              set(f?.name.replace(/\.woff2?$/i, '') || '')
              tell('')
            }}
          />
        )}
        <div className="row wrap">
          <input
            aria-label="網站字型名稱"
            placeholder="網站字型名稱"
            maxLength={72}
            value={name}
            onChange={(e) => set(e.target.value)}
          />
          <button
            type="button"
            disabled={
              !valid(family) ||
              conflict ||
              (!editing && ((remote ? !url : !file) || files.length >= 32))
            }
            onClick={() => (editing ? modify(editing, family) : attach())}
          >
            {editing ? '儲存字型名稱' : '加入網站字型'}
          </button>
          {editing && (
            <>
              <button onClick={() => modify(editing)}>移除字型設定</button>
              <button onClick={reset}>取消</button>
            </>
          )}
        </div>
      </fieldset>
      <small role="status">
        {conflict
          ? '這個名稱已經使用，請換一個。'
          : name && !valid(family)
            ? '請用文字、數字、空格、點、底線或連字號。'
            : note}
      </small>
    </details>
  )
}
