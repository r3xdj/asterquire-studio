import { tr } from './i18n'
import { askStudio } from './Confirm'
import { useRef, useState } from 'react'
import { ArchiveRestore, Download, FolderOpen, Save, Undo2 } from 'lucide-react'
import { groups, groupNames, maxProfileBytes, type Group, type ProfileRequest } from '../shared/profile'
import { PlanHistory } from '../shared/planning'
import type { Results } from '../shared/api'
import { intervalName } from '../shared/autosave'
import { api, useStudio, type Prefs } from './studio'

type Reply = Results['profileBackup']
type Slots = Extract<Reply, { kind: 'list' }>
type Preview = Extract<Reply, { kind: 'preview' }>
type Source = Pick<Extract<ProfileRequest, { action: 'restore' }>, 'source' | 'data'>
const date = (value: string) => new Date(value).toLocaleString('zh-TW', { hour12: false })
function describe(p: Partial<Prefs>, g: Group) {
  switch (g) {
    case 'appearance':
      return [p.light ? '淺色' : '深色', p.font + ' px', '行距 ' + p.spacing].join(' · ')
    case 'writing':
      return [
        p.autosave?.enabled ? '每 ' + intervalName(p.autosave.seconds) : '手動儲存',
        p.autosave?.scope === 'all'
          ? '含程式碼'
          : p.autosave?.scope === 'content'
            ? '含網站資料'
            : '文章',
        p.retention ? p.retention + ' 天' : '永久保留',
      ].join(' · ')
    case 'pins':
      return p.pins?.length + ' 個釘選'
    case 'planning':
      return p.cards?.length + ' 張計畫卡 · ' + p.dismissed?.length + ' 個已隱藏草稿'
    case 'templates':
      return p.templates?.length + ' 個範本'
  }
}

export function ProfileBackup() {
  const s = useStudio()
  const file = useRef<HTMLInputElement>(null)
  const [slots, set] = useState<Slots>()
  const [selected, pick] = useState<Group[]>(['appearance', 'writing', 'pins'])
  const [preview, show] = useState<Preview>()
  const [checking, checkingGroups] = useState<Group[]>()
  const [source, choose] = useState<Source>()
  const [busy, wait] = useState(false)
  const [message, report] = useState('')
  const [error, fail] = useState('')
  const [agree, accept] = useState(false)
  const [name, filename] = useState('')
  const disabled = !s.editable || busy || s.syncing
  const load = async () => {
    const result = await api('profileBackup', { action: 'list' })
    if (result.kind === 'list') set(result)
  }
  const reset = () => {
    show(undefined)
    choose(undefined)
    accept(false)
    filename('')
  }
  const run = async (fn: () => Promise<void>) => {
    wait(true)
    report('')
    fail('')
    try {
      await fn()
    } catch (e) {
      fail(String(e).split('Error: ').pop() || '請重新檢查備份')
      accept(false)
    } finally {
      wait(false)
    }
  }
  const save = async (local: boolean) => {
    if (
      local &&
      slots?.local &&
      !(await askStudio('取代上次手動建立的本機設定備份？需要保留多份時，可先匯出目前設定。', 'backup'))
    )
      return
    const reply = await api(
      'profileBackup',
      local
        ? { action: 'local', groups: selected, replace: slots?.local?.version }
        : { action: 'export', groups: selected },
    )
    if (reply.kind === 'list') {
      set(reply)
      report('已建立本機備份')
    }
    if (reply.kind === 'export') report(reply.saved ? '已匯出設定備份' : '已取消匯出')
  }
  const review = async (input: Source, selection: Group[]) => {
    accept(false)
    checkingGroups(selection)
    try {
      const result = await api('profileBackup', { ...input, action: 'restore', groups: selection })
      if (result.kind === 'preview') {
        show(result)
        choose(input)
      }
    } finally {
      checkingGroups(undefined)
    }
  }
  const restore = async () => {
    if (!source || !preview || !agree || s.pending.length || disabled) return
    const project = s.project
    const result = await api('profileBackup', {
      ...source,
      action: 'restore',
      groups: preview.selected,
      confirm: preview.preview,
    })
    if (result.kind !== 'applied' || project !== s.project) return
    Object.assign(s.prefs, result.prefs)
    if (result.prefs.cards) s.planHistory = new PlanHistory()
    if (result.prefs.autosave) s.autoResult = { skips: [] }
    document.body.classList.toggle('light', s.prefs.light)
    s.persist()
    reset()
    await load()
    report('已還原所選設定。可從「還原前的設定」切回。')
  }
  return (
    <details
      className="box profileBackup"
      onToggle={(e) => {
        if (e.currentTarget.open && s.editable) void run(load)
      }}
    >
      <summary>本機設定備份與還原</summary>
      <p className="mut">
        保存在這台電腦，或匯出 JSON 帶到另一台。備份不含 Blog 原稿、閱讀密碼表、未存稿、Git
        或設定庫的連線資料。
      </p>
      <input
        hidden
        type="file"
        ref={file}
        accept=".json,application/json"
        aria-label="選擇設定備份檔"
        onChange={(e) => {
          const input = e.currentTarget.files?.[0]
          e.currentTarget.value = ''
          if (!input) return
          void run(async () => {
            if (input.size > maxProfileBytes) throw Error('設定備份超過 24 MiB')
            filename(input.name)
            await review({ source: 'file', data: await input.text() }, groups)
          })
        }}
      />
      {preview && source ? (
        <div className="profileRestore">
          <h3>還原預覽 · {name || (source.source === 'local' ? '本機備份' : '還原前的設定')}</h3>
          <p className="mut">{date(preview.created)}　勾選的群組會整組替換，包含排序與刪減。</p>
          <fieldset disabled={disabled}>
            {preview.available.map((g) => {
              const on = preview.selected.includes(g)
              return (
                <label key={g} className="profileGroup">
                  <input
                    type="checkbox"
                    checked={checking ? checking.includes(g) : on}
                    disabled={on && preview.selected.length === 1}
                    onChange={() =>
                      void run(() =>
                        review(
                          source,
                          on ? preview.selected.filter((x) => x !== g) : [...preview.selected, g],
                        ),
                      )
                    }
                  />
                  <span>{tr(groupNames[g])}</span>
                  <span>
                    {!on
                      ? '保留目前設定'
                      : preview.changed.includes(g)
                        ? describe(s.prefs, g) + ' → ' + describe(preview.prefs, g)
                        : '內容相同'}
                  </span>
                </label>
              )
            })}
          </fieldset>
          {preview.prefs.cards?.length ? (
            <details>
              <summary>核對將載入的計畫卡</summary>
              <ul>
                {preview.prefs.cards.map((c) => (
                  <li key={c.id}>
                    {c.title} · {c.date || '未排程'}
                    {c.notes ? ' · 含備忘' : ''}
                  </li>
                ))}
              </ul>
            </details>
          ) : null}
          {preview.prefs.templates?.length ? (
            <details>
              <summary>核對將載入的範本</summary>
              <ul>
                {preview.prefs.templates.map((t) => (
                  <li key={t.name}>
                    <details>
                      <summary>{t.name}</summary>
                      <pre>{t.body}</pre>
                    </details>
                  </li>
                ))}
              </ul>
            </details>
          ) : null}
          {!!preview.missing && (
            <p role="alert">
              有 {preview.missing} 個連結無法唯一對應。識別資料會保留，請先拉取原稿或重新連結。
            </p>
          )}
          {s.stateLink.config && (
            <p role="alert">
              已配對私人設定庫。還原外觀、釘選或已分享的計畫後，下次同步會反映變更。匯入不會新增分享授權。
            </p>
          )}
          {s.pending.length > 0 ? <p>請先儲存未存稿，再還原設定。</p> : null}
          {preview.changed.length > 0 ? (
            <label className="row">
              <input type="checkbox" checked={agree} onChange={(e) => accept(e.target.checked)} />
              我已核對變更，先備份目前設定再替換
            </label>
          ) : (
            <p>所選設定沒有差異。</p>
          )}
          <div className="row wrap">
            <button
              disabled={busy}
              onClick={() => {
                reset()
                fail('')
              }}
            >
              取消還原
            </button>
            <button
              className="active"
              disabled={disabled || !agree || !preview.changed.length || !!s.pending.length}
              onClick={() => void run(restore)}
            >
              <ArchiveRestore />
              確認還原設定
            </button>
          </div>
        </div>
      ) : (
        <>
          <fieldset disabled={disabled}>
            {groups.map((g) => (
              <label key={g} className="profileGroup">
                <input
                  type="checkbox"
                  checked={selected.includes(g)}
                  onChange={(e) =>
                    pick(e.target.checked ? [...selected, g] : selected.filter((n) => n !== g))
                  }
                />
                <span>{tr(groupNames[g])}</span>
                <span>{describe(s.prefs, g)}</span>
              </label>
            ))}
          </fieldset>
          {(selected.includes('planning') || selected.includes('templates')) && (
            <p>備忘或範本會以可讀文字保存。請將檔案放在私人資料夾。</p>
          )}
          <div className="row wrap">
            <button
              disabled={disabled || !selected.length || !slots}
              onClick={() => void run(() => save(true))}
            >
              <Save />
              {slots?.local ? '更新本機備份' : '建立本機備份'}
            </button>
            <button disabled={disabled || !selected.length} onClick={() => void run(() => save(false))}>
              <Download />
              匯出設定 JSON
            </button>
            <button disabled={disabled} onClick={() => file.current?.click()}>
              <FolderOpen />
              從檔案還原
            </button>
          </div>
          {(['local', 'previous'] as const).map((key) => {
            const slot = slots?.[key]
            return (
              slot && (
                <div key={key} className="profileSlot row wrap">
                  <div className="grow">
                    <b>{key === 'local' ? '本機備份' : '還原前的設定'}</b> · {date(slot.created)}
                    <small>{slot.groups.map((g) => tr(groupNames[g])).join('、')}</small>
                  </div>
                  <button
                    disabled={disabled}
                    onClick={() => void run(() => review({ source: key }, slot.groups))}
                  >
                    <Undo2 />
                    {key === 'local' ? '預覽本機備份' : '預覽還原前設定'}
                  </button>
                </div>
              )
            )
          })}
        </>
      )}
      {message && <p role="status">{message}</p>}
      {error && <p role="alert">{error}</p>}
    </details>
  )
}
