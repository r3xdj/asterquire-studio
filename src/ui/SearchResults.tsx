import { ChevronUp, ChevronDown, ChevronsUp, ChevronsDown } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { Patch } from '../shared/model'
import type { Hit, Review, SearchPage } from '../shared/site-search'
import { askStudio } from './Confirm'
import { isEnglish } from './i18n'
import { locate } from './Library'
import { api, useStudio } from './studio'
import './search-context.css'

const t = (zh: string, en: string) => (isEnglish() ? en : zh)
const pendingHint = () =>
  t(
    '請先儲存未存稿、處理復原稿與衝突。',
    'Save edits and resolve recovered buffers and conflicts first.',
  )
function problem(error: unknown) {
  switch (String(error).match(/SEARCH_(\w+)/)?.[1]) {
    case 'PATTERN':
      return t('正規表示式無效。', 'Invalid regular expression.')
    case 'EMPTY':
      return t('不支援長度為零的比對。', 'Zero-length matches are unsupported.')
    case 'LIMIT':
    case 'TIMEOUT':
      return t(
        '已停止耗時或過大的搜尋，請簡化條件。',
        'Search stopped at the time or memory limit. Simplify the pattern.',
      )
    case 'LARGE':
      return t('變更過大，請縮小範圍或分批處理。', 'Change set too large. Select a smaller batch.')
    case 'PENDING':
      return pendingHint()
    case 'INVALID':
      return t(
        '變更未通過文件格式或引用檢查，請調整勾選項目。',
        'Document or reference validation failed. Adjust your selection.',
      )
    case 'SCOPE':
      return t(
        '變更涉及憑證欄位或範圍外的引用，已停止。',
        'The changes involve credential fields or references outside the selected scope.',
      )
    case 'UNCHANGED':
      return t('文件沒有變更。', 'No changes.')
    default:
      return t(
        '請確認工作區寫入權限、鎖定與文件版本，再重新搜尋。',
        'Check write access, workspace lock and file versions, then search again.',
      )
  }
}
const canChange = (hit: Hit) => hit.insert !== undefined && hit.insert !== hit.text
const expandable = (hit: Hit) =>
  hit.context.length > 0 || hit.before.length > 80 || hit.after.length > 80

export function SearchResults({ query }: { query: string }) {
  const s = useStudio()
  const [replace, edit] = useState(false)
  const [replacement, type] = useState('')
  const [regex, pattern] = useState(false)
  const [exact, matchCase] = useState(false)
  const [includeCode, code] = useState(false)
  const [personal, include] = useState(false)
  const [receipt, undo] = useState('')
  const [retry, reload] = useState(0)
  const [working, busy] = useState(false)
  const [error, report] = useState('')
  const [selected, pick] = useState<number[]>([])
  const [expanded, expand] = useState<number[]>([])
  const [review, show] = useState<Review>()
  const project = s.project
  const entries = s.entries
  // Tabs are mutable. Compare only the search inputs, without serializing full drafts on each render.
  const snapshot = useRef<Patch[]>([])
  const dirty = s.pending
  if (
    snapshot.current.length !== dirty.length ||
    snapshot.current.some(
      (p, i) => p.path !== dirty[i].path || p.version !== dirty[i].version || p.raw !== dirty[i].raw,
    )
  )
    snapshot.current = dirty.map(({ path, version, raw }) => ({ path, version, raw }))
  const pending = snapshot.current
  const blocked = () => !!(s.pending.length || s.conflict.size || s.project?.buffers.length)
  const hasPending = blocked()
  const request = useMemo(
    () => ({
      root: project!.root,
      patches: pending,
      options: {
        query,
        regex,
        exact,
        code: !replace || includeCode,
        private: personal,
        replacement: replace ? replacement : null,
      },
    }),
    [
      project,
      entries,
      query,
      regex,
      exact,
      includeCode,
      personal,
      replace,
      replacement,
      pending,
      retry,
    ],
  )
  const active = useRef<typeof request | undefined>(request)
  const [result, load] = useState<{ request: typeof request; page: SearchPage }>()
  const page = result?.request === request ? result.page : undefined
  const hits = page?.hits ?? []
  const eligible = hits.flatMap((hit, i) => (canChange(hit) ? [i] : []))
  const contextual = hits.flatMap((hit, i) => (expandable(hit) ? [i] : []))
  const allOpen = contextual.every((i) => expanded.includes(i))
  useEffect(() => {
    active.current = request
    pick([])
    expand([])
    show(undefined)
    load(undefined)
    report('')
    if (!query) return
    if (query.length > 1000) {
      report(t('搜尋字串最多 1,000 字元。', 'Search is limited to 1,000 characters.'))
      return
    }
    let live = true,
      started = false
    const timer = setTimeout(async () => {
      try {
        started = true
        const page = await api('findText', request)
        if (live) load({ request, page })
      } catch (err) {
        if (live) report(problem(err))
      }
    }, 200)
    return () => {
      live = false
      if (started && s.project === project) void api('cancelText', null).catch(() => {})
      active.current = undefined
      clearTimeout(timer)
    }
  }, [request])
  async function act(action: 'preview' | 'apply' | 'undo') {
    if (working || blocked() || !s.editable) return
    busy(true)
    report('')
    try {
      if (action === 'preview') {
        if (!page?.token || !selected.length) return
        const next = await api('previewText', { token: page.token, indices: selected })
        if (active.current === request && !blocked()) show(next)
        return
      }
      const reverting = action === 'undo'
      if (!reverting && !review) return
      const message = reverting
        ? t(
            '整批復原上次跨檔取代？若文件已改動，將停止復原。',
            'Undo the last replacement batch? Any subsequent file changes will stop the undo.',
          )
        : t(
            '將寫入已預覽的 ' +
              review!.files.length +
              ' 份文件，取代 ' +
              selected.length +
              ' 筆。繼續？',
            'Write the reviewed changes to ' +
              review!.files.length +
              ' files for ' +
              selected.length +
              ' matches?',
          )
      if (!(await askStudio(message, reverting ? 'restore' : 'replace'))) return
      if (
        active.current !== request ||
        project !== s.project ||
        entries !== s.entries ||
        query !== s.fullText ||
        blocked() ||
        !s.editable ||
        s.view !== 'search'
      )
        return
      if (reverting) {
        await api('undoText', receipt)
        undo('')
      } else undo(await api('applyText', review!.token))
      show(undefined)
      pick([])
      reload((n) => n + 1)
      await s.refresh()
      s.notice(
        reverting
          ? t('已整批復原。', 'Batch restored.')
          : t('已完成跨檔取代。', 'Replacement complete.'),
      )
    } catch (err) {
      show(undefined)
      report(problem(err))
    } finally {
      busy(false)
    }
  }
  return (
    <>
      <div className="contextTools searchOptions">
        {s.editable && (
          <button
            disabled={working}
            onClick={() => {
              edit(!replace)
              matchCase(!replace)
              code(false)
            }}
          >
            {replace ? t('返回搜尋', 'Back to search') : t('跨檔取代', 'Replace across files')}
          </button>
        )}
        <label>
          <input
            type="checkbox"
            disabled={working}
            checked={regex}
            onChange={(e) => pattern(e.target.checked)}
          />
          {t('正規表示式', 'Regular expression')}
        </label>
        <label>
          <input
            type="checkbox"
            disabled={working}
            checked={exact}
            onChange={(e) => matchCase(e.target.checked)}
          />
          {t('區分大小寫', 'Match case')}
        </label>
        <label>
          <input
            type="checkbox"
            disabled={working}
            checked={personal}
            onChange={(e) => include(e.target.checked)}
          />
          {t('含草稿、上鎖原稿與便利貼', 'Include drafts, locked originals and stickies')}
        </label>
        {replace && (
          <label>
            <input
              type="checkbox"
              disabled={working}
              checked={includeCode}
              onChange={(e) => code(e.target.checked)}
            />
            {t('含原始碼', 'Include source code')}
          </label>
        )}
        {receipt && (
          <button disabled={working || hasPending || !s.editable} onClick={() => act('undo')}>
            {t('整批復原', 'Undo batch')}
          </button>
        )}
      </div>
      {replace && (
        <div className="row">
          <input
            className="grow"
            maxLength={1000}
            disabled={working}
            placeholder={t('取代為（留空刪除）', 'Replace with (empty to delete)')}
            value={replacement}
            onChange={(e) => type(e.target.value)}
          />
          {!review && (
            <button
              className="primary"
              disabled={!page?.token || working || hasPending || !selected.length}
              onClick={() => act('preview')}
            >
              {t('預覽差異', 'Preview changes')} · {selected.length}
            </button>
          )}
        </div>
      )}
      <p className="mut">
        {replace
          ? t(
              '逐筆勾選。超過 1,000 字元的行僅供搜尋。',
              'Select individual matches. Lines over 1,000 characters are read-only.',
            )
          : t(
              '搜尋本機收錄的檔案及未存內容，略過密碼表與偵測到憑證欄位的文件。',
              'Search indexed local files and unsaved edits. Password lists and documents with detected credentials are skipped.',
            )}
        {regex &&
          t(
            ' 逐行比對，不能匹配空字串。',
            ' Matches one line at a time. Empty matches are unsupported.',
          )}
        {regex && replace && t(' 可用 $1、$<name>、$&、$$。', ' Use $1, $<name>, $& or $$.')}
      </p>
      {(replace || receipt) && hasPending && <p>{pendingHint()}</p>}
      {error && (
        <p role="alert">
          {error} <button onClick={() => reload((n) => n + 1)}>{t('重新搜尋', 'Search again')}</button>
        </p>
      )}
      {query && !error && !hits.length && (
        <p className="mut">{page ? t('查無符合內容', 'No matches') : t('正在搜尋…', 'Searching…')}</p>
      )}
      {page && review ? (
        <div className="searchReview">
          <div className="contextTools">
            <strong>
              {t('寫入前核對（含自動更新）', 'Review all edits, including automatic changes')} ·{' '}
              {review.files.length}
            </strong>
            <button disabled={working} onClick={() => show(undefined)}>
              {t('返回勾選', 'Back to selection')}
            </button>
            <button className="primary" disabled={working || hasPending} onClick={() => act('apply')}>
              {t('確認取代', 'Confirm replacement')}
            </button>
          </div>
          {review.files.map((file) => (
            <section key={file.path} className="searchHit">
              <strong>{file.path}</strong>
              {file.lines.map((line, i) => (
                <div key={i} className={'contextLine ' + (line.added ? 'added' : 'removed')}>
                  <small>{line.line}</small>
                  <span>
                    {line.added ? '+ ' : '− '}
                    {line.text}
                  </span>
                </div>
              ))}
            </section>
          ))}
        </div>
      ) : (
        <>
          {page?.truncated && (
            <p>
              {t(
                '只列前 250 筆，請縮小搜尋範圍。',
                'Only the first 250 matches are shown. Narrow the search.',
              )}
            </p>
          )}
          {!!hits.length && (
            <div className="contextTools">
              <span>
                {hits.length}
                {t(' 筆相符 · ', ' matches · ')}
                {new Set(hits.map((r) => r.path)).size}
                {t(' 份文件', ' files')}
              </span>
              {replace && !!eligible.length && (
                <button
                  disabled={working || hasPending}
                  onClick={() => pick(selected.length === eligible.length ? [] : eligible)}
                >
                  {selected.length === eligible.length
                    ? t('取消全選', 'Clear selection')
                    : t('全選可取代項目', 'Select all replaceable matches')}
                </button>
              )}
              {!!contextual.length && (
                <button onClick={() => expand(allOpen ? [] : contextual)}>
                  {allOpen ? <ChevronsUp /> : <ChevronsDown />}
                  {allOpen
                    ? t('收合所有前後文', 'Collapse all context')
                    : t('展開所有前後文', 'Expand all context')}
                </button>
              )}
            </div>
          )}
          {hits.map((hit, i) => (
            <Occurrence
              key={i}
              hit={hit}
              replace={replace}
              open={expanded.includes(i)}
              toggle={() =>
                expand(expanded.includes(i) ? expanded.filter((j) => j !== i) : [...expanded, i])
              }
              disabled={working || hasPending || !page?.token}
              checked={selected.includes(i)}
              select={() =>
                pick(selected.includes(i) ? selected.filter((j) => j !== i) : [...selected, i])
              }
            />
          ))}
        </>
      )}
    </>
  )
}

function Occurrence({
  hit,
  replace,
  open,
  toggle,
  disabled,
  checked,
  select,
}: {
  hit: Hit
  replace: boolean
  open: boolean
  toggle: () => void
  disabled: boolean
  checked: boolean
  select: () => void
}) {
  const label = hit.path + ' · ' + hit.line + ':' + hit.column
  const rows = (side: number) =>
    open &&
    hit.context
      .filter((v) => (v.line - hit.line) * side > 0)
      .map((v) => (
        <button key={v.line} className="contextLine" onClick={() => locate(hit.path, v.line)}>
          <small>{v.line}</small>
          <span>{v.text}</span>
        </button>
      ))
  const before = !open && hit.before.length > 80 ? '…' + hit.before.slice(-80) : hit.before
  const after = !open && hit.after.length > 80 ? hit.after.slice(0, 80) + '…' : hit.after
  return (
    <section className={'searchHit' + (open ? ' open' : '')}>
      <div className="contextHeading">
        {replace && (
          <input
            type="checkbox"
            aria-label={label}
            disabled={disabled || !canChange(hit)}
            checked={checked}
            onChange={select}
          />
        )}
        <small title={hit.path}>
          {hit.sensitive && t('私人 · ', 'Private · ')}
          {label}
        </small>
        {expandable(hit) && (
          <button className="contextToggle" aria-expanded={open} onClick={toggle}>
            {open ? <ChevronUp /> : <ChevronDown />}
            {open ? t('收合', 'Collapse') : t('前後文', 'Context')}
          </button>
        )}
      </div>
      {rows(-1)}
      <button
        className="box result grow contextLine matchLine"
        onClick={() => locate(hit.path, hit.line, hit.column, hit.text)}
      >
        <small>{hit.line}</small>
        <span>
          {before}
          <mark>{hit.text}</mark>
          {after}
          {canChange(hit) && (
            <span className="added">
              {before}
              <ins>{hit.insert || t('〔刪除〕', '[delete]')}</ins>
              {after}
            </span>
          )}
        </span>
      </button>
      {rows(1)}
    </section>
  )
}
