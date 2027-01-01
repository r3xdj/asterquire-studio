import { imeKey, hasComposition } from './composition'
import { tr, isEnglish } from './i18n'
import { createRoot } from 'react-dom/client'
import { useLayoutEffect, useRef, useState } from 'react'
import type { RemoteReview } from '../shared/api'
import { RemoteChanges, type ReviewTarget } from './RemoteChanges'
import {
  ArrowRight,
  Camera,
  Check,
  CloudUpload,
  FilePenLine,
  FolderInput,
  History,
  Images,
  Layers3,
  Link2,
  RotateCcw,
  Trash2,
  X,
  ShieldCheck,
  Save,
  GitMerge,
  GitCompareArrows,
} from 'lucide-react'
import './confirm.css'
const actions = {
  gitUndo: ['撤銷 Git 變更', '確認撤銷', RotateCcw, true],
  closeTab: ['要儲存變更嗎？', '捨棄變更', FilePenLine, true],
  cancelRename: ['放棄這次改名？', '放棄改名', FilePenLine, true],
  discard: ['捨棄未儲存的變更', '捨棄變更', RotateCcw, true],
  move: ['移動文章與素材', '確認移動', FolderInput, false],
  date: ['更新發布時間', '儲存時間', Save, false],
  publish: ['發布草稿到本機', '確認發布', FilePenLine, false],
  unlock: ['移除閱讀保護', '移除保護', ShieldCheck, true],
  incoming: ['遠端 main 有更新，要先拉取嗎？', 'Pull --rebase', GitMerge, false],
  stopSync: ['停用 Asterquire Cloud？', '停用同步', CloudUpload, true],
  push: ['確認推送至遠端', '推送 main', CloudUpload, false],
  git: ['確認 Git 操作', '執行操作', CloudUpload, false],
  remove: ['確認移除', '移除', Trash2, true],
  progress: ['變更進度設定', '套用變更', Layers3, true],
  trash: ['移到本機回收桶', '移至回收桶', Trash2, true],
  media: ['更新圖片與引用', '套用變更', Images, false],
  importImage: ['使用網路圖片', '存入專案', Images, false],
  restore: ['還原版本', '還原', History, false],
  merge: ['確認合併方式', '繼續', GitMerge, false],
  replace: ['取代現有內容', '確認取代', FilePenLine, true],
  backup: ['更新本機備份', '更新備份', Save, false],
  batch: ['套用批次變更', '套用變更', Layers3, false],
  camera: ['允許存取攝影機', '僅本次允許', Camera, false],
  site: ['匯入網站包', '寫入檔案', FolderInput, true],
  exitFailed: ['無法完成關閉前的備份', '仍要關閉', X, true],
  category: ['變更分類路徑', '確認並儲存', FolderInput, false],
} as const
type Action = keyof typeof actions
type Decision = 'cancel' | 'accept' | 'save' | RemoteReview
type PullOptions = { expanded: boolean; blocked: boolean; repair: (target: ReviewTarget) => void }
function Question({
  message,
  action,
  subject,
  rescue,
  pull,
  done,
}: {
  message: string
  action: Action
  subject: string
  rescue?: () => void
  pull?: PullOptions
  done: (choice: Decision) => void
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const [expanded, expand] = useState(pull?.expanded ?? false)
  const [review, setReview] = useState<RemoteReview>()
  const [allowRebase, approve] = useState(false)
  const diverged = !!review && review.head !== review.base
  const [title, label, Icon, danger] = actions[action]
  useLayoutEffect(() => {
    const el = ref.current!
    el.showModal()
    el.querySelector<HTMLButtonElement>(
      danger ||
        action === 'camera' ||
        action === 'git' ||
        action === 'push' ||
        action === 'incoming' ||
        action === 'importImage'
        ? '.questionCancel'
        : '.questionAccept',
    )?.focus()
    return () => el.close()
  }, [])
  const accept = (
    <button
      className="questionAccept"
      disabled={
        !!pull && (!expanded || !review || review.dirty || pull.blocked || (diverged && !allowRebase))
      }
      onClick={() => done(review ?? 'accept')}
    >
      {action !== 'closeTab' && (danger ? <Icon size={16} /> : <Check size={16} />)}
      {pull ? (diverged ? 'Rebase' : isEnglish() ? 'Fast-forward' : '安全快轉') : tr(label)}
    </button>
  )
  return (
    <dialog
      className={
        'studioConfirm ' +
        (expanded ? 'reviewDialog ' : '') +
        (action === 'importImage' ? 'imageDecision ' : '') +
        (danger ? 'isRisk' : '')
      }
      ref={ref}
      role="alertdialog"
      aria-labelledby="decisionName"
      aria-describedby={expanded ? undefined : 'decisionDetail'}
      onKeyDown={(e) => {
        e.stopPropagation()
        if (imeKey(e.nativeEvent)) return
        if (expanded && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') {
          e.preventDefault()
          ref.current?.querySelector<HTMLInputElement>('.remoteFilter input')?.select()
        }
        if (e.key === 'Escape') {
          e.preventDefault()
          done('cancel')
        }
      }}
      onCancel={(e) => {
        e.preventDefault()
        if (!hasComposition()) done('cancel')
      }}
      onClick={(e) => {
        if (e.target === ref.current) done('cancel')
      }}
    >
      <div className="questionBody">
        <div className="questionHead">
          <span className="questionIcon">
            <Icon size={24} strokeWidth={1.8} aria-hidden />
          </span>
          <h2 id="decisionName">{tr(expanded ? '遠端差異' : title)}</h2>
          <button className="questionClose" aria-label="關閉確認視窗" onClick={() => done('cancel')}>
            <X size={18} />
          </button>
        </div>
        <div id="decisionDetail">
          {expanded ? (
            <RemoteChanges
              ready={setReview}
              blocked={!!pull?.blocked}
              repair={(target) => {
                done('cancel')
                queueMicrotask(() => pull?.repair(target))
              }}
            />
          ) : (
            <>
              {subject && (
                <div className="questionSubject">
                  {subject.split('\n').map((line, i) => (
                    <div key={i}>
                      {i === 1 && <ArrowRight size={15} />}
                      {line}
                    </div>
                  ))}
                </div>
              )}
              <p>{tr(message)}</p>
            </>
          )}
        </div>
        <div className={'questionButtons' + (action === 'closeTab' ? ' saveChoice' : '')}>
          {pull && !expanded && (
            <button
              className="questionRescue"
              onClick={() => {
                ref.current?.querySelector<HTMLButtonElement>('.questionCancel')?.focus()
                expand(true)
              }}
            >
              <GitCompareArrows />
              {tr('查看差異')}
            </button>
          )}
          {action === 'closeTab' && accept}
          <button className="questionCancel" onClick={() => done('cancel')}>
            {tr(action === 'incoming' ? '稍後再說' : '取消')}
          </button>
          {rescue && (
            <button
              className="questionRescue"
              onClick={() => {
                rescue()
                done('cancel')
              }}
            >
              {action === 'importImage' ? (
                <>
                  <Link2 size={16} />
                  {tr('直接引用')}
                </>
              ) : (
                <>
                  <Save size={16} />
                  另存原稿
                </>
              )}
            </button>
          )}
          {diverged && (
            <label>
              <input
                type="checkbox"
                checked={allowRebase}
                onChange={(e) => approve(e.target.checked)}
              />
              {isEnglish()
                ? 'Advanced · Replay local commits. Conflicts may require manual resolution.'
                : '進階 · 重放本機提交，遇到衝突需手動處理。'}
            </label>
          )}
          {action !== 'closeTab' && (!pull || expanded) && accept}
          {action === 'closeTab' && (
            <button className="primary questionSave" onClick={() => done('save')}>
              <Save size={16} />
              {tr('儲存並關閉')}
            </button>
          )}
        </div>
      </div>
    </dialog>
  )
}
let active = false
export function askToClose(title: string) {
  return decide('捨棄後會保留上次儲存的版本。', 'closeTab', title)
}

export async function askStudio(
  message: string,
  action: Exclude<Action, 'closeTab'>,
  subject = '',
  rescue?: () => void,
): Promise<boolean> {
  return (await decide(message, action, subject, rescue)) === 'accept'
}

export async function askPull(subject: string, remote: string, startup: boolean, options: PullOptions) {
  const choice = await decide(
    [
      isEnglish()
        ? 'Review origin/main first. Fast-forward updates require a clean workspace.'
        : '請先查看 origin/main 的變更。工作區乾淨且本機沒有分岔時才能安全快轉。',
      remote,
    ]
      .filter(Boolean)
      .join('\n'),
    startup ? 'incoming' : 'git',
    subject,
    undefined,
    options,
  )
  return typeof choice === 'object' ? choice : false
}

function decide(
  message: string,
  action: Action,
  subject = '',
  rescue?: () => void,
  pull?: PullOptions,
): Promise<Decision> {
  if (active) return Promise.resolve('cancel')
  active = true
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  return new Promise((resolve) => {
    let finished = false
    const done = (choice: Decision) => {
      if (finished) return
      finished = true
      queueMicrotask(() => {
        root.unmount()
        host.remove()
        active = false
        resolve(choice)
      })
    }
    root.render(<Question {...{ message, action, subject, done, rescue, pull }} />)
  })
}
