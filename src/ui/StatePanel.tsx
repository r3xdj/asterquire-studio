import { askStudio } from './Confirm'
import { Comparison } from './Changes'
import { Cloud, CloudOff, RefreshCw, CheckCircle2, Clock3 } from 'lucide-react'
import './cloud.css'
import { tr, isEnglish } from './i18n'
import { wantsPreferences } from '../shared/state'
import { useState } from 'react'
import type { Choices, SyncConfig } from '../shared/state'
import { useStudio } from './studio'
import { RepairLink } from './RepairLink'
import { stages } from '../shared/planning'
function label(key: string) {
  const names: Record<string, string> = {
    card: '計畫卡',
    title: '同步名稱',
    caption: '卡片題目',
    memo: '私人備忘',
    category: '計畫分類',
    hiddenNav: '隱藏入口',
    categoryOrder: '分類順序',
    light: '主題',
    layout: '目前寫作版面',
    layouts: '我的版面',
    font: '字級',
    spacing: '行距',
    article: '關聯文章',
    stage: '階段',
    rank: '排序',
    due: '到期日',
    target: '目標字數',
    priority: '優先度',
  }
  return names[key] ? tr(names[key]) : key
}
function show(key: string, value: string): string {
  if (value === '刪除') return '已移除'
  if (key === 'rank') return value || '沒有卡片'
  try {
    const v = JSON.parse(value)
    if (key === 'stage') return stages[v]
    if (key === 'light') return v ? '淺色' : '深色'
    if (key === 'layouts' && Array.isArray(v))
      return (
        v.map((item) => item.name + ' · ' + item.layout.accent + ' / ' + item.layout.face).join('\n') ||
        '無'
      )
    if (Array.isArray(v)) return v.join('、') || '無'
    if (typeof v === 'object')
      return v.name
        ? v.name + '\n' + v.body
        : Object.entries(v)
            .map(([k, x]) => label(k) + ' · ' + show(k, JSON.stringify(x)))
            .join('\n')
    return String(v) || '未填寫'
  } catch {
    return value
  }
}
function repositoryName(input: string) {
  const name = input
    .trim()
    .replace(/^(?:https:\/\/github\.com\/|ssh:\/\/git@github\.com\/|git@github\.com:)/i, '')
    .replace(/\/$/, '')
    .replace(/\.git$/i, '')
  return /^[\w-]+\/[\w.-]+$/.test(name) && !/\/\.{1,2}$/.test(name) ? name : ''
}
function ConflictDiff({ before, after }: { before: string; after: string }) {
  const [open, toggle] = useState(false)
  // A missing final newline on both sides is not a change.
  const suffix = before && after && !before.endsWith('\n') && !after.endsWith('\n') ? '\n' : ''
  if (
    before === after ||
    before.length + after.length > 60000 ||
    (before + after).split('\n').length > 1500
  )
    return null
  return (
    <details className="cloudDiff" onToggle={(e) => toggle(e.currentTarget.open)}>
      <summary>{tr('比對內容差異')}</summary>
      {open && (
        <>
          <small>{tr('− 本機　＋ 遠端')}</small>
          <Comparison before={before + suffix} after={after + suffix} />
        </>
      )}
    </details>
  )
}
function SyncDetails() {
  const s = useStudio()
  const status = s.stateLink
  const locale = isEnglish() ? 'en' : 'zh-TW'
  const retry = status.retry
  const Icon = !s.online
    ? CloudOff
    : s.syncing
      ? RefreshCw
      : status.pending || retry || status.blocked || status.conflicts.length
        ? Clock3
        : CheckCircle2
  const date = status.verifiedAt && new Date(status.verifiedAt)
  const next = s.nextSync && new Date(s.nextSync)
  return (
    <div className="cloudActivity" role="status">
      <div className="row wrap">
        <Icon size={17} />
        <strong className="grow">
          {!s.online
            ? tr('離線中 · 已儲存的修改留在本機。')
            : s.syncing
              ? tr('同步中')
              : (status.recheck ? tr('同步暫停') + ' · ' : '') + tr(status.message)}
        </strong>
        <span>
          {tr('待送出')} {status.pending} {tr('組')}
        </span>
      </div>
      {!!status.changes?.length && (
        <div className="cloudQueue" title={tr('新增、修改、移除。數量依各組的項目計算。')}>
          {status.changes.map((c) => (
            <span key={c.group}>
              {tr(c.group)} ·{' '}
              {[
                c.added && '+' + c.added,
                c.edited && tr('已修改') + ' ' + c.edited,
                c.removed && '−' + c.removed,
              ]
                .filter(Boolean)
                .join(' ') || tr('首次核對')}
            </span>
          ))}
        </div>
      )}
      <div className="row wrap cloudTiming">
        <span>
          {tr('上次同步成功')}{' '}
          {date ? (
            <time className="cloudVerified" dateTime={date.toISOString()}>
              {date.toLocaleString(locale, { hour12: false })}
            </time>
          ) : (
            tr('尚無時間紀錄')
          )}
        </span>
        {status.last && <code title={status.last}>{status.last.slice(0, 10)}</code>}
        {!s.online && status.config?.auto && !status.blocked && !status.conflicts.length ? (
          <span>{tr('連線恢復後會再試。')}</span>
        ) : next && !s.syncing && !status.blocked && !status.conflicts.length ? (
          <span>
            {tr(retry ? '下次重試' : '預計同步')}{' '}
            <time className="cloudRetry" dateTime={next.toISOString()}>
              {next.toLocaleTimeString(locale, { hour12: false })}
            </time>
          </span>
        ) : null}
      </div>
    </div>
  )
}
export function StatePanel() {
  const s = useStudio()
  const active = s.stateLink.config
  const [repo, set] = useState(active?.repo || '')
  const destination = repositoryName(repo)
  const invalid = !!repo.trim() && !destination
  const [editing, edit] = useState(false)
  const [config, adjust] = useState<SyncConfig>(
    active || { repo, settings: true, pins: false, plans: false, auto: true },
  )
  const [choices, choose] = useState<Choices>({})
  const [review, mark] = useState(s.stateLink.review)
  const list = s.stateLink.conflicts
  const selected = review === s.stateLink.review ? choices : {}
  return (
    <section className="box" id="asterquire-cloud" tabIndex={-1}>
      <h3 className="row">
        <Cloud /> Asterquire Cloud · {tr('私人設定庫')}
      </h3>
      <p className="mut">
        {s.project?.appMode ? tr('請將專用私人設定庫也授權給 GitHub App。工作室自動同步設定，Blog 仍由你手動提交與推送。') : tr('用 gh 和 SSH 連接專用私人庫。工作室自動同步設定，Blog 仍由你手動提交與推送。')}
      </p>
      {!s.online && (!active || editing) && (
        <p role="status">目前離線，可繼續寫作。連線後可同步已選的項目。</p>
      )}
      <div className="row wrap">
        {!s.editable && <RepairLink to="workspace" />}
        {s.project?.appMode && <RepairLink to="grant" />}
        {(s.githubPending || s.stateLink.retry || s.stateLink.recheck) && (
          <RepairLink to="account" />
        )}
        {active?.templates && <RepairLink to="templates" />}
      </div>
      <fieldset disabled={s.syncing || !s.editable} className="statePrefs">
        {!active || editing ? (
          <>
            <label>
              GitHub 擁有者 / 設定庫
              <input
                data-repair="cloud-repo"
                placeholder="擁有者 / 設定庫名稱"
                aria-invalid={invalid}
                aria-describedby={invalid ? 'cloudError' : 'cloudFormat'}
                onBlur={() => {
                  if (destination) set(destination)
                }}
                value={repo}
                onChange={(e) => set(e.target.value)}
              />
            </label>
            {invalid ? (
              <small id="cloudError" role="alert">
                {tr('請輸入擁有者/設定庫，或貼上 GitHub 的 HTTPS、SSH 網址。')}
              </small>
            ) : (
              <small id="cloudFormat">{tr('可直接貼上 GitHub 的 HTTPS 或 SSH 網址。')}</small>
            )}
            <div className="row wrap cloudScopes">
              <button
                type="button"
                className="presetCloud"
                onClick={() => {
                  adjust({
                    repo,
                    settings: true,
                    typography: true,
                    paper: false,
                    presets: false,
                    layout: true,
                    actions: true,
                    plans: true,
                    board: true,
                    pins: true,
                    templates: true,
                    auto: true,
                  })
                }}
              >
                套用跨裝置建議勾選
              </button>
              <button
                type="button"
                onClick={() =>
                  adjust({
                    ...config,
                    settings: false,
                    typography: false,
                    layout: false,
                    actions: false,
                    paper: false,
                    presets: false,
                    pins: false,
                    plans: false,
                    board: false,
                    templates: false,
                  })
                }
              >
                清空勾選
              </button>
              <button
                type="button"
                onClick={() =>
                  adjust({
                    ...config,
                    settings: true,
                    typography: true,
                    layout: true,
                    actions: true,
                    paper: true,
                    presets: true,
                    pins: false,
                    plans: false,
                    board: false,
                    templates: false,
                  })
                }
              >
                只選工作室偏好
              </button>
            </div>
            <div className="cloudOptions">
              {(
                [
                  ['settings', '工作室明暗模式'],
                  ['typography', '編輯字級與行距'],
                  ['paper', '目前寫作版面 · 配色、排版、顯示選項與閱讀速度'],
                  ['presets', '我的版面 · 整份具名版面清單（含名稱）'],
                  ['layout', '側欄入口與分類排序'],
                  ['actions', '常用指令 · 僅同步 Ctrl+K 標星的指令'],
                  ['pins', '釘選 · 不含保護頁'],
                  [
                    'plans',
                    config.board
                      ? '寫作計畫 · 已選完整看板模式'
                      : '寫作計畫 · 預設逐卡選擇，僅傳進度與另填的名稱',
                  ],
                  [
                    'board',
                    '完整看板 · 同步手動建立的靈感、題目、計畫分類與私人備忘，排除上鎖與只留本機的卡片',
                  ],
                  ['templates', '逐份核對的正文範本 · 不自動分享本機新增或匯入的範本'],
                  ['auto', '修改後 15 秒同步，恢復連線時補送，失敗後自動重試'],
                ] as const
              ).map(([key, text]) => (
                <label className="row" key={key}>
                  <input
                    data-repair={key === 'templates' ? 'cloud-templates' : undefined}
                    type="checkbox"
                    disabled={key === 'board' && !config.plans}
                    checked={
                      key === 'typography' ? (config.typography ?? config.settings) : !!config[key]
                    }
                    onChange={(e) =>
                      adjust({
                        ...config,
                        [key]: e.target.checked,
                        ...(key === 'settings'
                          ? { typography: config.typography ?? config.settings }
                          : {}),
                        ...(key === 'plans' && !e.target.checked ? { board: false } : {}),
                      })
                    }
                  />
                  {tr(text)}
                </label>
              ))}
            </div>
            <p className="mut">
              只收送勾選項目。取消勾選不會刪除雲端舊資料。請先在兩台裝置更新
              Studio，再同步新版版面。Blog 外觀與文章由 Git 同步。
            </p>
            {config.presets && (
              <small>
                會同步 {s.prefs.layouts.length} 組版面　{s.prefs.layouts.map((x) => x.name).join('、')}
              </small>
            )}
            {config.board && (
              <p className="cloudNotice">
                首次配對會包含目前看板上的手寫內容。私人庫仍保留 Git
                歷史，請先核對備忘，兩台裝置都要使用完整看板模式。
              </p>
            )}
            <p>
              啟用後，信任並開啟工作區及正常關閉時都會嘗試同步。停用會保留兩邊既有資料。換到其他設定庫後，原本分享的卡片會改為「只留本機」，範本須重新選擇。
            </p>
            <button
              className="primary"
              disabled={
                !s.online ||
                !destination ||
                !(config.pins || wantsPreferences(config) || config.plans || config.templates)
              }
              onClick={() =>
                void s
                  .sync({ action: 'pair', config: { ...config, repo: destination } })
                  .then((ok) => {
                    if (ok) edit(false)
                  })
                  .catch(s.notice)
              }
            >
              {active ? '確認變更同步項目' : '核對私人庫並配對'}
            </button>
            {active && (
              <button
                onClick={() => {
                  adjust(active)
                  set(active.repo)
                  edit(false)
                }}
              >
                取消
              </button>
            )}
          </>
        ) : (
          <>
            <div className="row wrap">
              <strong className="grow">{active.repo}</strong>
              <button
                data-repair="cloud-edit"
                disabled={!!list.length}
                onClick={() => {
                  adjust(active)
                  set(active.repo)
                  edit(true)
                }}
              >
                變更同步項目
              </button>
            </div>
            <p>
              {[
                active.settings && '明暗模式',
                (active.typography ?? active.settings) && '字級與行距',
                active.paper && '目前寫作版面',
                active.presets && '我的版面',
                active.layout && '側欄與分類順序',
                active.pins && '釘選',
                active.actions && '常用指令',
                active.plans && (active.board ? '完整看板含備忘' : '指定的計畫卡'),
                active.templates && '指定的正文範本',
                active.auto ? '自動補送' : '開關工作區及手動同步',
              ]
                .filter((text): text is string => !!text)
                .map(tr)
                .join(' · ')}
            </p>
            <SyncDetails />
            {list.length > 0 && (
              <div className="row wrap cloudProgress">
                <strong className="grow">{tr('核對衝突')}</strong>
                <span>
                  {tr('已選')} {list.filter((item) => !!selected[item.key]).length} / {list.length}
                </span>
                <button
                  onClick={() =>
                    document
                      .querySelector<HTMLElement>(
                        '#asterquire-cloud .cloudConflict:not(:has(input:checked)) input',
                      )
                      ?.focus()
                  }
                  disabled={list.every((item) => !!selected[item.key])}
                >
                  {tr('下一個未選項目')}
                </button>
              </div>
            )}
            {list.map((item) => {
              const key = item.key.split('/')
              const card = s.prefs.cards.find((c) => c.id === key[1])
              const library = key[0] === 'templates'
              const sameItem = (name: string) => name.startsWith(key[0] + '/' + key[1] + '/')
              const canKeep =
                (library || (key[0] === 'plans' && key.length === 3)) &&
                item.local !== '刪除' &&
                item.remote !== '刪除'
              const heading = library
                ? tr('正文範本') + ' · ' + (s.stateLink.templates?.[key[1]]?.name || key[1].slice(0, 6))
                : key[0] === 'rank'
                  ? '卡片順序 · 第 ' + (Number(key[1]) + 1) + ' 位'
                  : key[0] === 'plans'
                    ? (card?.title || '計畫卡') +
                      ' · ' +
                      (key.length === 3 ? label(key[2]) : '刪除與修改')
                    : label(item.key)
              return (
                <div
                  className="box cloudConflict"
                  key={item.key}
                  data-repair={library ? 'template-conflict' : undefined}
                >
                  <strong>{heading}</strong>
                  {card?.localOnly && key[0] === 'plans' && item.local === '刪除' && (
                    <small className="cloudExplanation">
                      {tr('選本機會移除同步版。選遠端會另留本機副本，兩種選擇都會保留私人備忘。')}
                    </small>
                  )}
                  {canKeep && (library || key[2] === 'memo' || key[2] === 'caption') && (
                    <ConflictDiff
                      before={show(key.at(-1)!, item.local)}
                      after={show(key.at(-1)!, item.remote)}
                    />
                  )}
                  {(['local', 'remote', ...(canKeep ? ['both' as const] : [])] as const).map((k) => (
                    <label className="row" key={k}>
                      <input
                        type="radio"
                        name={item.key}
                        checked={selected[item.key] === k}
                        onChange={() => {
                          mark(s.stateLink.review)
                          const next = { ...selected }
                          if (key[0] === 'plans' && canKeep) {
                            for (const c of list.filter((c) => sameItem(c.key))) {
                              if (k === 'both') next[c.key] = 'both'
                              else if (next[c.key] === 'both') delete next[c.key]
                            }
                          }
                          choose({ ...next, [item.key]: k })
                        }}
                      />
                      {k === 'both' ? (
                        <span>{library ? '保留兩份範本' : '保留兩張完整卡片，副本排在最後'}</span>
                      ) : (
                        <span className="stateChoice">
                          <b>{k === 'local' ? '本機' : '遠端'}</b>
                          <span>{show(key[0] === 'rank' ? 'rank' : key.at(-1)!, item[k])}</span>
                        </span>
                      )}
                    </label>
                  ))}
                </div>
              )
            })}
            <div className="row wrap cloudControls">
              <button
                className="primary"
                disabled={
                  !s.online ||
                  (s.stateLink.blocked && !s.stateLink.recheck) ||
                  list.some((c) => !selected[c.key])
                }
                onClick={() =>
                  void s
                    .sync({ action: 'run', choices: selected, review: s.stateLink.review })
                    .catch(s.notice)
                }
              >
                {tr(
                  list.length
                    ? '套用選擇並重試'
                    : s.stateLink.recheck
                      ? '重新核對設定庫'
                      : s.stateLink.retry
                        ? '立即重試'
                        : '立即同步',
                )}
              </button>
              <button
                className="outline"
                onClick={async () => {
                  const project = s.project
                  if (
                    (await askStudio(
                      tr('停用後不再收送。未送出的變更留在本機，遠端資料也會保留。'),
                      'stopSync',
                      active.repo,
                    )) &&
                    project === s.project &&
                    s.stateLink.config?.repo === active.repo
                  )
                    await s.sync({ action: 'disable' }).catch(s.notice)
                }}
              >
                停用同步
              </button>
            </div>
          </>
        )}
      </fieldset>
    </section>
  )
}
