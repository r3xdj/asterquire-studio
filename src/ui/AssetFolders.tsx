import { useRef, useState, useEffect } from 'react'
import { createPortal } from 'react-dom'
import { FolderOpen, FolderPlus, Upload, X } from 'lucide-react'
import { api, useStudio } from './studio'
import { imeKey } from './composition'
import { transferredFiles } from './image-input'
import { dragSource, importWebDrop } from './image-drop'
import './asset-folders.css'

export const inFolder = (name: string, dir: string) =>
  !dir || (dir === '.' ? !name.includes('/') : name.startsWith(dir + '/'))
export const folderOf = (name: string) => name.split('/').slice(0, -1).join('/')
export const uploadDir = (value: string) => (value === '.' ? '' : value)

export function FolderBar({
  path,
  global,
  value,
  onChange,
  disabled = false,
  move = false,
  compact = false,
}: {
  path: string
  global: boolean
  value: string
  onChange: (v: string) => void
  disabled?: boolean
  move?: boolean
  compact?: boolean
}) {
  const s = useStudio()
  const [folders, show] = useState<string[]>([])
  const [open, setOpen] = useState(false)
  const [busy, hold] = useState(false)
  const [name, type] = useState('')
  const [message, fail] = useState('')
  const dialog = useRef<HTMLDialogElement>(null)
  const root = global ? '/img/' : '本篇 / '
  useEffect(() => {
    let active = true
    const update = () =>
      void api('assetFolders', { path, global })
        .then((rows) => {
          if (active) show(rows)
        })
        .catch((e) => {
          if (active) fail(e.message)
        })
    update()
    window.addEventListener('studio-assets', update)
    return () => {
      active = false
      window.removeEventListener('studio-assets', update)
    }
  }, [path, global])
  useEffect(() => {
    if (open) dialog.current?.showModal()
  }, [open])
  const dir = uploadDir(value)
  const prefix = dir ? dir + '/' : ''
  async function create() {
    if (!name.trim() || busy || disabled) return
    hold(true)
    try {
      const next = prefix + name.trim().normalize('NFC')
      if (/[\\/]/.test(name)) throw Error('一次輸入一層名稱')
      const rows = await api('assetFolders', { path, global, create: next })
      if (!dialog.current?.open) return
      show(rows)
      onChange(next)
      window.dispatchEvent(new Event('studio-assets'))
      setOpen(false)
    } catch (e) {
      fail((e as Error).message)
    } finally {
      hold(false)
    }
  }
  return (
    <div className={'assetFolders' + (compact ? ' compactFolders' : '')}>
      {!compact && <FolderOpen size={16} />}
      <select
        aria-label={move ? '移至資料夾' : '素材資料夾'}
        disabled={disabled || busy}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        title={(move ? '移至 ' : '匯入至 ') + root + prefix}
      >
        {!move && <option value="">全部資料夾</option>}
        <option value={move ? '' : '.'}>{global ? '/img/' : '本篇根目錄'}</option>
        {dir && !folders.includes(dir) && <option value={dir}>{dir}</option>}
        {folders.map((f) => (
          <option value={f} key={f}>
            {f}
          </option>
        ))}
      </select>
      {!move && s.editable && (
        <button
          type="button"
          title="新增子資料夾"
          aria-label="新增子資料夾"
          disabled={disabled || busy}
          onClick={() => {
            type('')
            fail('')
            setOpen(true)
          }}
        >
          <FolderPlus size={16} />
          {!compact && '新增子資料夾'}
        </button>
      )}
      {open &&
        createPortal(
          <dialog
            ref={dialog}
            className="folderPrompt"
            aria-labelledby="new-dir"
            onClose={() => setOpen(false)}
            onCancel={(e) => {
              if (busy) e.preventDefault()
            }}
            onKeyDown={(e) => {
              e.stopPropagation()
              if (imeKey(e.nativeEvent)) return
              if (e.key === 'Enter' && e.target instanceof HTMLInputElement) {
                e.preventDefault()
                void create()
              }
            }}
          >
            <section>
              <div className="row">
                <FolderPlus />
                <h3 id="new-dir" className="grow">
                  新增子資料夾
                </h3>
                <button
                  type="button"
                  aria-label="取消新增"
                  disabled={busy}
                  onClick={() => setOpen(false)}
                >
                  <X size={16} />
                </button>
              </div>
              <p>{root + prefix}</p>
              <input
                autoFocus
                aria-label="資料夾名稱"
                placeholder="例如 活動照片"
                disabled={busy}
                value={name}
                maxLength={60}
                onChange={(e) => {
                  type(e.target.value)
                  fail('')
                }}
              />
              <p className="mut">建立後會切換到新資料夾。空資料夾不會隨 Git 同步。</p>
              {message && <p role="alert">{message}</p>}
              <div className="row">
                <button type="button" onClick={() => setOpen(false)} disabled={busy}>
                  取消
                </button>
                <button
                  type="button"
                  className="primary"
                  onClick={() => void create()}
                  disabled={busy || !name.trim()}
                >
                  建立資料夾
                </button>
              </div>
            </section>
          </dialog>,
          document.body,
        )}
    </div>
  )
}

export function FriendUpload({ saved }: { saved: (url: string) => void }) {
  const s = useStudio()
  const input = useRef<HTMLInputElement>(null)
  const done = useRef(saved)
  done.current = saved
  const [busy, setBusy] = useState(false)
  async function upload(item: File | string) {
    if (busy || !s.editable || !item) return
    const project = s.project
    const active = () => s.project === project && !!input.current?.isConnected
    setBusy(true)
    try {
      const file =
        typeof item === 'string' ? await importWebDrop(item, '全站公開 /img/friends/', active) : item
      if (!file) return
      if ('url' in file) {
        done.current(file.url)
        return
      }
      const files = await s.decodeImages([file], active)
      if (!active()) return
      const [url] = await api('upload', {
        path: '',
        global: true,
        cover: false,
        directory: 'friends',
        files,
      })
      if (!active()) return
      done.current(url)
      window.dispatchEvent(new Event('studio-assets'))
      s.notice('已存到 ' + url + '，請套用並儲存友站資料')
    } catch (e) {
      if (active()) s.notice(e)
    } finally {
      setBusy(false)
    }
  }
  return (
    <div
      className="friendUpload"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault()
        e.stopPropagation()
        const files = transferredFiles(e.dataTransfer)
        if (files.length > 1) return s.notice('一次只能選一張友站頭像')
        void upload(dragSource(e.dataTransfer, files, true) || files[0])
      }}
    >
      <button type="button" disabled={busy || !s.editable} onClick={() => input.current?.click()}>
        <Upload size={15} />
        {busy ? '上傳中…' : '上傳頭像'}
      </button>
      <small>拖圖可存到 /img/friends/，網路圖片也可直接引用</small>
      <input
        hidden
        type="file"
        ref={input}
        aria-label="選擇友站頭像"
        accept="image/png,image/jpeg,image/gif,image/webp"
        onChange={(e) => {
          const file = e.target.files?.[0]
          e.target.value = ''
          if (file) void upload(file)
        }}
      />
    </div>
  )
}
