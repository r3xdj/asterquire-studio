import { tr } from './i18n'
import { useState, useRef, useLayoutEffect } from 'react'
import { Plus, Copy, Trash2, ArrowUp, ArrowDown, ScanSearch, RotateCcw } from 'lucide-react'
import { api, useStudio } from './studio'
import type { Results } from '../shared/api'
import { blockNames, resolveModules, type BlockModule, type Appearance } from '../shared/appearance-schema'
import { formatModuleTitle } from '../shared/module-rules'
import { Styles } from './StyleRoom'
import { menuAt } from './Desk'
import { imeKey } from './composition'
import './preference-controls.css'

const builtins = resolveModules()
const tokens = (m: BlockModule) => [m.command, ...m.aliases]
export function vocabulary(data: Appearance) {
  return JSON.stringify(
    resolveModules(data)
      .map((m) => [m.id, m.command, ...[...m.aliases].sort()])
      .sort(([a], [b]) => a.localeCompare(b)),
  )
}
const displayName = (b: Pick<BlockModule,'id'|'name'>) => blockNames[b.id as keyof typeof blockNames]===b.name ? tr(b.name) : b.name
type Report = Results['moduleScan']
type Props = {
  data: Appearance
  change: (patch: Partial<Appearance>) => void
  version: string
  disabled: boolean
}
export function ModuleRoom({ data, change, version, disabled }: Props) {
  const studio = useStudio()
  const all = resolveModules(data)
  const [selected, select] = useState('thm')
  const m = all.find((v) => v.id === selected) || all[0]
  const [pane, view] = useState<'style' | 'rules' | 'scan'>('style')
  const [filter, find] = useState('')
  const [aliasRev, resetAliases] = useState(0)
  const [sample, tryTitle] = useState('一個例子')
  const [report, setReport] = useState<Report>()
  const [message, say] = useState('')
  const [busy, wait] = useState(false)
  const [remove, request] = useState(false)
  const target = useRef<HTMLDivElement>(null)
  const focusNew = useRef('')
  const [editName, startName] = useState<{ id: string; name: string }>()
  const pattern = useRef<HTMLInputElement>(null)
  function rename(b: BlockModule) {
    focusNew.current = b.id
    startName({ id: b.id, name: b.name })
    choose(b.id, 'rules')
  }
  // Focus during React's layout pass, before the next keystroke or click.
  useLayoutEffect(() => {
    if (!focusNew.current || focusNew.current !== m?.id) return
    focusNew.current = ''
    const el = target.current?.querySelector<HTMLInputElement>('[data-module-name]')
    el?.focus()
    el?.select()
  })
  const unavailable = studio.pending.length || studio.conflict.size
  const missing = builtins.filter((b) => !all.some((v) => v.id === b.id))
  function choose(id: string, mode: typeof pane = 'style') {
    select(id)
    view(mode)
    request(false)
    say('')
    setReport(undefined)
  }
  function set(next: BlockModule[], blocks = data.blocks) {
    // Move legacy per-style labels into the module exactly once.
    const styles = { ...blocks }
    for (const [key, style] of Object.entries(styles)) {
      if (style?.label !== undefined) {
        const { label, ...rest } = style
        styles[key] = rest
      }
    }
    change({ modules: next, blocks: styles })
    setReport(undefined)
  }
  function update(patch: Partial<BlockModule>) {
    const group = patch.group ?? m.group
    const sibling = all.find((s) => s.id !== m.id && s.group === group && s.numbering !== 'none')
    const next = { ...m, ...patch }
    if (sibling && (patch.group != null || patch.numbering != null)) next.start = sibling.start
    set(
      all.map((b) =>
        b === m ? next : patch.start != null && b.group === group ? { ...b, start: patch.start } : b,
      ),
    )
  }
  function add(from?: BlockModule) {
    const base = from ? from.command.slice(0, 23) + '-copy' : 'example'
    let id = base
    for (
      let n = 2;
      all.some((b) => b.id === id || tokens(b).includes(id)) || builtins.some((b) => b.id === id);
      n++
    )
      id = base + '-' + n
    const next: BlockModule = {
      ...(from || builtins.find((b) => b.id === 'remark')!),
      id,
      command: id,
      aliases: [],
      name: from ? from.name.slice(0, 26) + ' 副本' : '範例',
      label: from?.label || '範例',
      group: id,
    }
    const blocks = { ...data.blocks }
    if (from && blocks[from.id]) blocks[id] = { ...blocks[from.id] }
    set([...all, next], blocks)
    choose(id, 'rules')
    find('')
    focusNew.current = id
  }
  function reorder(step: number, source = m) {
    const copy = [...all],
      i = all.indexOf(source)
    if (i < 0 || i + step < 0 || i + step >= copy.length) return
    copy.splice(i, 1)
    copy.splice(i + step, 0, source)
    set(copy)
    requestAnimationFrame(() => {
      target.current
        ?.querySelector<HTMLElement>('.moduleChips [aria-pressed=true]')
        ?.scrollIntoView({ block: 'nearest' })
    })
  }
  function chipKey(e: React.KeyboardEvent<HTMLButtonElement>, b: BlockModule) {
    if (imeKey(e.nativeEvent) || busy) return
    if (e.key === 'F2') rename(b)
    else if (
      e.key === 'Delete' &&
      !e.altKey &&
      !e.ctrlKey &&
      !e.metaKey &&
      !e.shiftKey &&
      !disabled &&
      !unavailable
    ) {
      select(b.id)
      void scan(true)
    } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd' && all.length < 80) add(b)
    else if (e.altKey && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
      choose(b.id, pane === 'scan' ? 'style' : pane)
      reorder(e.key === 'ArrowLeft' ? -1 : 1, b)
    } else return
    e.preventDefault()
    e.stopPropagation()
  }
  function menu(e: React.MouseEvent<HTMLButtonElement>, b: BlockModule) {
    choose(b.id, pane === 'scan' ? 'style' : pane)
    menuAt(e, [
      ['重新命名', () => rename(b), 'F2'],
      ['外觀', () => choose(b.id)],
      ['名稱與編號', () => choose(b.id, 'rules')],
      all.length < 80 && ['複製模組', () => add(b), 'Ctrl+D'],
      b !== all[0] && ['向前移', () => reorder(-1, b), 'Alt+←'],
      b !== all.at(-1) && ['向後移', () => reorder(1, b), 'Alt+→'],
      !unavailable && !disabled && ['掃描使用位置', () => scan()],
      !unavailable && !disabled && ['掃描並移除模組', () => scan(true), 'Del'],
    ])
  }
  function insertField(key: string) {
    const field = pattern.current
    if (!field) return
    const a = field.selectionStart ?? m.pattern.length,
      b = field.selectionEnd ?? a
    const next = m.pattern.slice(0, a) + key + m.pattern.slice(b)
    if (next.length > 100) return
    update({ pattern: next })
    field.focus()
    requestAnimationFrame(() => field.setSelectionRange(a + key.length, a + key.length))
  }
  async function scan(deleting = false) {
    if (!m || disabled || busy || unavailable) return
    view('scan')
    request(deleting)
    wait(true)
    say('')
    setReport(undefined)
    try {
      const result = await api('moduleScan', { raw: JSON.stringify(data, null, 2) + '\n', version })
      setReport(result)
    } catch (e) {
      say(e instanceof Error ? e.message : String(e))
    } finally {
      wait(false)
    }
  }
  const used = report?.usage.filter((u) => u.id === m?.id) ?? []
  const total = used.reduce((n, u) => n + u.lines.length, 0)
  const search = filter.trim().toLowerCase()
  return (
    <div className="moduleRoom" ref={target}>
      <div className="row moduleSearch">
        <input
          className="grow"
          type="search"
          aria-label="搜尋模組"
          placeholder="搜尋名稱、指令或別名…"
          value={filter}
          onChange={(e) => find(e.target.value)}
        />
        <button className="primary" disabled={busy || all.length >= 80} onClick={() => add()}>
          <Plus />
          新增模組
        </button>
        {missing.length > 0 && (
          <select
            aria-label="復原內建模組"
            value=""
            onChange={(e) => {
              const v = missing.find((b) => b.id === e.target.value)
              if (!v) return
              set([...all, v])
              choose(v.id, 'rules')
              find('')
            }}
          >
            <option value="">復原內建模組…</option>
            {missing.map((b) => (
              <option key={b.id} value={b.id}>
                {displayName(b)}
              </option>
            ))}
          </select>
        )}
      </div>
      <div className="paperChips moduleChips">
        {all
          .filter((b) => [b.name, displayName(b), b.label, ...tokens(b)].join(' ').toLowerCase().includes(search))
          .map((b) => (
            <button
              key={b.id}
              title={'::: ' + b.command}
              disabled={busy}
              aria-pressed={b === m}
              aria-keyshortcuts="F2 Delete Control+D Alt+ArrowLeft Alt+ArrowRight"
              onKeyDown={(e) => chipKey(e, b)}
              onDoubleClick={() => rename(b)}
              onContextMenu={(e) => menu(e, b)}
              onClick={() => choose(b.id, pane === 'scan' ? 'style' : pane)}
            >
              {displayName(b) || '未命名'}
              <code>{b.command}</code>
            </button>
          ))}
        <button
          className="moduleAdd"
          title="在末尾新增模組"
          aria-label="在末尾新增模組"
          disabled={busy || all.length >= 80}
          onClick={() => add()}
        >
          <Plus />
        </button>
      </div>
      {!m ? (
        <p>還沒有模組。按「＋ 新增模組」開始，或復原一個內建模組。</p>
      ) : (
        <>
          <div className="row moduleBar">
            <button aria-pressed={pane === 'style'} onClick={() => choose(m.id)}>
              外觀
            </button>
            <button aria-pressed={pane === 'rules'} onClick={() => choose(m.id, 'rules')}>
              名稱與編號
            </button>
            <button disabled={busy || disabled || !!unavailable} onClick={() => scan()}>
              <ScanSearch />
              掃描使用位置
            </button>
            <span className="grow" />
            <button title="向前移" disabled={busy || m === all[0]} onClick={() => reorder(-1)}>
              <ArrowUp />
            </button>
            <button title="向後移" disabled={busy || m === all.at(-1)} onClick={() => reorder(1)}>
              <ArrowDown />
            </button>
            <button title="複製模組" disabled={busy || all.length >= 80} onClick={() => add(m)}>
              <Copy />
            </button>
            <button
              title="掃描並移除模組"
              disabled={busy || disabled || !!unavailable}
              onClick={() => scan(true)}
            >
              <Trash2 />
            </button>
          </div>
          {!!unavailable && (
            <small>要掃描或更換指令，請先儲存所有分頁、處理外部變更後重新開啟設定。</small>
          )}
          {pane === 'style' && (
            <Styles
              data={data}
              change={change}
              block
              module={m}
              setTitle={data.modules ? (v) => update({ label: v }) : undefined}
            />
          )}
          {pane === 'rules' && (
            <section className="designPane moduleRules" key={m.id}>
              <div className="row">
                <strong className="grow">
                  ::: {m.command}　{displayName(m)}
                </strong>
                <small>內部代號　{m.id}</small>
                {builtins.some((b) => b.id === m.id) && (
                  <button
                    title="還原名稱與編號"
                    onClick={() => {
                      resetAliases((n) => n + 1)
                      set(all.map((b) => (b === m ? builtins.find((d) => d.id === b.id)! : b)))
                    }}
                  >
                    <RotateCcw />
                    還原規則
                  </button>
                )}
              </div>
              <div className="lookGrid">
                <label>
                  模組名稱
                  <input
                    data-module-name="" aria-label="模組名稱"
                    maxLength={32}
                    onBlur={() => startName(undefined)}
                    onKeyDown={(e) => {
                      if (imeKey(e.nativeEvent) || !['Escape', 'Enter'].includes(e.key)) return
                      e.preventDefault()
                      e.stopPropagation()
                      if (e.key === 'Escape' && editName?.id === m.id) update({ name: editName.name })
                      target.current
                        ?.querySelector<HTMLElement>('.moduleChips [aria-pressed=true]')
                        ?.focus()
                    }}
                    value={m.name}
                    onChange={(e) => update({ name: e.target.value })}
                  />
                  <small>編輯器選單的名稱</small>
                </label>
                <label>
                  Markdown 指令
                  <input
                    aria-label="Markdown 指令"
                    spellCheck={false}
                    value={m.command}
                    onChange={(e) => update({ command: e.target.value })}
                  />
                  <small>不含 :::，例 rmk</small>
                </label>
                <label>
                  預設標題
                  <input
                    aria-label="預設標題"
                    value={m.label}
                    maxLength={32}
                    onChange={(e) => update({ label: e.target.value })}
                  />
                  <small>顯示在讀者頁</small>
                </label>
                <label>
                  其他可用指令
                  <input
                    key={aliasRev}
                    aria-label="指令別名"
                    defaultValue={m.aliases.join(', ')}
                    placeholder="以空格或逗號隔開"
                    onChange={(e) =>
                      update({ aliases: e.target.value.split(/[\s,，]+/).filter(Boolean) })
                    }
                  />
                </label>
                <label>
                  呈現方式
                  <select
                    value={m.kind}
                    onChange={(e) =>
                      update(
                        e.target.value === 'proof'
                          ? { kind: 'proof', numbering: 'none' }
                          : { kind: 'box' },
                      )
                    }
                  >
                    <option value="box">一般區塊</option>
                    <option value="proof">可摺疊</option>
                  </select>
                </label>
                <label>
                  結尾符號
                  <input
                    value={m.ending}
                    maxLength={20}
                    placeholder="例如 ∎，可留空"
                    onChange={(e) => update({ ending: e.target.value })}
                  />
                </label>
                <label>
                  編號時機
                  <select
                    aria-label="編號時機"
                    disabled={m.kind === 'proof'}
                    value={m.numbering}
                    onChange={(e) => update({ numbering: e.target.value as BlockModule['numbering'] })}
                  >
                    <option value="none">不編號</option>
                    <option value="plus">寫 + 才編號</option>
                    <option value="always">自動編號</option>
                  </select>
                </label>
                {m.numbering !== 'none' && (
                  <>
                    <label>
                      數字格式
                      <select
                        aria-label="數字格式"
                        value={m.format}
                        onChange={(e) => update({ format: e.target.value as BlockModule['format'] })}
                      >
                        <option value="decimal">1、2、3</option>
                        <option value="padded">01、02、03</option>
                        <option value="roman">I、II、III</option>
                        <option value="alpha">A、B、C</option>
                        <option value="chinese">一、二、三</option>
                      </select>
                    </label>
                    <label>
                      起始編號
                      <input
                        aria-label="起始編號"
                        type="number"
                        min={1}
                        max={999}
                        value={m.start || ''}
                        onChange={(e) => update({ start: +e.target.value })}
                      />
                    </label>
                    <label>
                      共同計數組
                      <input
                        list="moduleGroups"
                        value={m.group}
                        aria-label="共同計數組"
                        onChange={(e) => update({ group: e.target.value })}
                      />
                      <datalist id="moduleGroups">
                        {Array.from(new Set(all.map((b) => b.group))).map((g) => (
                          <option key={g} value={g} />
                        ))}
                      </datalist>
                    </label>
                  </>
                )}
              </div>
              {m.numbering !== 'none' && (
                <>
                  <small>同組連續編號，每篇重新起算。起始值會一併調整到同組模組。</small>
                  <div className="row">
                    <small>同組</small>
                    {all
                      .filter((b) => b.group === m.group && b.numbering !== 'none')
                      .map((b) => (
                        <code key={b.id}>{displayName(b)}</code>
                      ))}
                  </div>
                  <div className="modulePattern">
                    <strong>編號標題格式</strong>
                    <div className="paperChips" role="group" aria-label="標題範例">
                      {[
                        '{label} {n}（{title}）',
                        '{label} {n} · {title}',
                        '第 {n} 則 {label}：{title}',
                        '{n}. {title}',
                        '{label} {n}',
                      ].map((p) => (
                        <button
                          type="button"
                          key={p}
                          title={p}
                          aria-pressed={p === m.pattern}
                          onClick={() => update({ pattern: p })}
                        >
                          {formatModuleTitle(
                            { ...m, pattern: p },
                            Math.max(1, Math.min(m.start || 1, 999)),
                            '小標',
                          )}
                        </button>
                      ))}
                    </div>
                    <details>
                      <summary>自訂排列與標點</summary>
                      <div className="paperChips">
                        {[
                          ['預設標題', '{label}'],
                          ['編號', '{n}'],
                          ['小標', '{title}'],
                        ].map(([caption, key]) => (
                          <button
                            type="button"
                            key={key}
                            onMouseDown={(e) => e.preventDefault()}
                            onClick={() => insertField(key)}
                            aria-label={'插入' + tr(caption)}
                          >
                            <Plus />
                            {tr(caption)}
                          </button>
                        ))}
                      </div>
                      <input
                        ref={pattern}
                        aria-label="編號標題格式"
                        value={m.pattern}
                        maxLength={100}
                        onChange={(e) => update({ pattern: e.target.value })}
                      />
                      <small>
                        選取文字或將游標放在輸入框內，再按上方按鈕插入欄位。請保留 {'{n}'}。
                      </small>
                    </details>
                  </div>
                </>
              )}
              <div className="designDemo">
                <label>
                  試寫小標
                  <input
                    value={sample}
                    onChange={(e) => tryTitle(e.target.value)}
                    placeholder="留空看預設標題"
                  />
                </label>
                <strong>
                  {m.numbering === 'none'
                    ? sample || m.label
                    : formatModuleTitle(m, Math.max(1, Math.min(m.start || 1, 999)), sample)}
                </strong>
                <p>
                  這裡放入你的筆記內容。<span>{m.ending}</span>
                </p>
              </div>
              <small>
                更改主指令會先掃描並預覽批次替換。已有別名若保留，可繼續使用。文章內的 - 仍可隱藏標題。
              </small>
            </section>
          )}
          {pane === 'scan' && (
            <section className="designPane" aria-live="polite">
              <strong>
                {m.name}　::: {m.command}
              </strong>
              {busy && <p>正在掃描文章、草稿與頁面…</p>}
              {message && <p role="alert">{message}</p>}
              {report && (
                <>
                  <p>
                    已掃描 {report.scanned} 份文件，找到 {total} 處使用紀錄。
                  </p>
                  {used.map((u) => (
                    <p key={u.path}>
                      <code>{u.path}</code>　行 {u.lines.join('、')}
                    </p>
                  ))}
                  {report.blockers.map((b, i) => (
                    <p role="alert" key={i}>
                      {b}
                    </p>
                  ))}
                  {remove &&
                    (total ? (
                      <p>
                        仍有使用中的內容，已阻止移除。請先改用其他模組。若只想換掉指令，請到「名稱與編號」修改。
                      </p>
                    ) : (
                      <button
                        disabled={!!report.blockers.length}
                        onClick={() => {
                          const blocks = { ...data.blocks }
                          delete blocks[m.id]
                          const rest = all.filter((v) => v !== m)
                          set(rest, blocks)
                          choose(rest[0]?.id || '')
                          find('')
                        }}
                      >
                        確認從表單移除「{m.name}」
                      </button>
                    ))}
                </>
              )}
            </section>
          )}
        </>
      )}
    </div>
  )
}
