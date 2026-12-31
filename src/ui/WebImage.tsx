import { useState, useRef, useEffect } from 'react'
import { hasComposition, imeKey } from './composition'
import { createPortal } from 'react-dom'
import { Globe, X, Bookmark, Trash2, Copy, Download } from 'lucide-react'
import { api, useStudio } from './studio'
import { imageReference, imageMarkdown, type ImageReference } from '../shared/image-reference'
import './web-image.css'
import { fileData, inlineSource, localImage } from './inline-image'
import { remoteFile } from './image-drop'

type Props = {
  path?: string
  global?: boolean
  directory?: string
  owner?: string
  initial?: string
  label?: string
  compact?: boolean
  restricted?: boolean
  disabled?: boolean
  onUse?: (url: string, alt: string) => void
  onSaved: (url: string, alt: string) => void
}
export function WebImage(props: Props) {
  const [visible, open] = useState(false)
  const title = props.label || '網路圖片'
  return (
    <>
      <button
        type="button"
        title={title}
        aria-label={title}
        disabled={props.disabled}
        onClick={() => open(true)}
      >
        <Globe />
        {!props.compact && title}
      </button>
      {visible && createPortal(<ImageDialog {...props} close={() => open(false)} />, document.body)}
    </>
  )
}

function ImageDialog({
  path = '',
  global = true,
  directory,
  owner,
  initial = '',
  label,
  restricted,
  onUse,
  onSaved,
  close,
}: Props & { close: () => void }) {
  const s = useStudio()
  const dialog = useRef<HTMLDialogElement>(null)
  const [source, write] = useState(/^(https:\/\/|data:image\/)/i.test(initial) ? initial : '')
  const [alt, describe] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, fail] = useState('')
  const [info, tell] = useState('')
  const [query, find] = useState('')
  const [preview, display] = useState<{
    url: string
    bytes: Uint8Array<ArrayBuffer>
    embedded?: string
  }>()
  const [saving, commit] = useState(false)
  const saved = s.prefs.webImages ?? []
  const list = saved.filter((v) => (v.alt + ' ' + v.url).toLowerCase().includes(query.toLowerCase()))
  const avatar = label === '網路頭像'
  const project = s.project
  useEffect(() => {
    const el = dialog.current!
    el.showModal()
    return () => el.close()
  }, [])
  useEffect(
    () => () => {
      if (preview) URL.revokeObjectURL(preview.url)
    },
    [preview],
  )
  const inline = inlineSource(source)
  let url = '',
    invalid = ''
  try {
    if (!inline) url = imageReference(source).url
  } catch (e) {
    invalid = (e as Error).message
  }
  const active = () => !!dialog.current?.open && s.project === project
  function fill(raw: string, stored?: ImageReference) {
    write(raw)
    display(undefined)
    fail('')
    tell('')
    try {
      describe(inlineSource(raw) ? '' : (stored?.alt ?? imageReference(raw).alt))
    } catch {
      describe('')
    }
  }
  function save(links: ImageReference[]) {
    s.prefs.webImages = links
    s.persist()
  }
  async function fetchImage(importing: boolean) {
    if ((!url && !inline) || busy || !active()) return
    setBusy(true)
    fail('')
    tell('')
    try {
      let data = preview?.bytes
      if (!data && inline) {
        const { file, vector } = await localImage(inline)
        ;[data] = await s.decodeImages([file], active)
        const embedded =
          avatar && vector ? vector : file.size <= 1024 * 1024 ? await fileData(file) : ''
        if (!active()) return
        display({ bytes: data, url: URL.createObjectURL(file), embedded })
        if (!embedded) tell('大圖請存入素材庫，避免原稿過長。')
      } else if (!data) {
        const file = await remoteFile(url)
        if (!active()) return
        ;[data] = await s.decodeImages([file], active)
        display({ bytes: data, url: URL.createObjectURL(file) })
      }
      if (!importing || !active() || !s.editable) return
      commit(true)
      const [value] = await api('upload', {
        path,
        global,
        owner,
        directory,
        files: [data],
        cover: false,
      })
      if (!active()) return
      window.dispatchEvent(new Event('studio-assets'))
      s.schedule()
      close()
      onSaved(value, alt)
    } catch (e) {
      fail((e as Error).message)
    } finally {
      commit(false)
      setBusy(false)
    }
  }
  return (
    <dialog
      ref={dialog}
      aria-label="網路圖片"
      className="webPicture"
      onCancel={(e) => {
        e.preventDefault()
        if (!saving && !hasComposition()) close()
      }}
      onKeyDown={(e) => {
        e.stopPropagation()
        if (e.key === 'Escape' && !imeKey(e.nativeEvent)) {
          e.preventDefault()
          if (!saving) close()
        }
      }}
      onClick={(e) => e.stopPropagation()}
      onPaste={(e) => e.stopPropagation()}
    >
      <div className="webPictureBody">
        <header>
          <Globe />
          <strong>{label || '網路圖片'}</strong>
          <button type="button" title="關閉" disabled={saving} onClick={close}>
            <X />
          </button>
        </header>
        <label>
          網址或嵌入語法 · SVG / Base64 / data URI
          <textarea
            disabled={busy}
            rows={3}
            autoFocus
            placeholder={'https://…　或　![說明](網址)　或　<img src="…" alt="…">'}
            value={source}
            onChange={(e) => fill(e.target.value)}
          />
        </label>
        {url && source !== url && <small className="webResolved">{url}</small>}
        {!avatar && (
          <label>
            圖片說明
            <input
              disabled={busy}
              value={alt}
              maxLength={300}
              onChange={(e) => describe(e.target.value)}
            />
          </label>
        )}
        <div className="webActions">
          <button
            type="button"
            disabled={(!url && !inline) || busy || !!preview}
            onClick={() => void fetchImage(false)}
          >
            {busy ? '讀取中…' : preview ? '已載入' : '預覽圖片'}
          </button>
          {!inline && (
            <button
              type="button"
              disabled={!url || busy}
              onClick={() => {
                save([{ url, alt }, ...saved.filter((v) => v.url !== url)])
                find('')
                tell('已收藏於此裝置')
              }}
            >
              <Bookmark />
              {saved.some((v) => v.url === url) ? '更新收藏' : '收藏網址'}
            </button>
          )}
          {(!inline || !avatar) && (
            <button
              type="button"
              disabled={(!url && !preview?.embedded) || busy}
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(imageMarkdown(preview?.embedded || url, alt))
                  tell('已複製圖片語法')
                } catch {
                  fail('無法寫入剪貼簿')
                }
              }}
            >
              <Copy />
              複製 Markdown
            </button>
          )}
        </div>
        {preview && <img className="webPreview" src={preview.url} alt={alt} />}
        {error || (source.trim() && invalid) ? (
          <span role="alert">{error || invalid}</span>
        ) : (
          info && <small role="status">{info}</small>
        )}
        {!!saved.length && (
          <details open={!source}>
            <summary>本機收藏 · {saved.length}</summary>
            <input
              type="search"
              placeholder="搜尋網址或說明"
              value={query}
              onChange={(e) => find(e.target.value)}
            />
            <div className="webLinks">
              {list.map((v) => (
                <div key={v.url}>
                  <button type="button" disabled={busy} title={v.url} onClick={() => fill(v.url, v)}>
                    {v.alt || v.url}
                    <small>{v.alt && v.url}</small>
                  </button>
                  <button
                    type="button"
                    title="移除收藏"
                    onClick={() => save(saved.filter((item) => item.url !== v.url))}
                  >
                    <Trash2 />
                  </button>
                </div>
              ))}
            </div>
          </details>
        )}
        <small>
          {inline
            ? '貼上後按「預覽圖片」。' +
              (onUse ? '可直接內嵌 1 MB 以內的小圖。' : '') +
              '頭像支援向量 SVG，存成素材或用在文章時轉為 PNG。'
            : restricted
              ? '解鎖後，讀者會向圖床取圖。外站原圖不受文章密碼保護。'
              : '直接引用會讓讀者連到圖床。請勿使用含私人憑證的網址。'}{' '}
          預覽與匯入支援公開 HTTPS 圖片，PNG、JPEG、GIF、WebP，限 24 MB、4,000 萬像素。
          {global ? '全站素材將公開。' : ''}
        </small>
        <footer>
          <button
            type="button"
            className={restricted || !onUse ? 'primary' : ''}
            disabled={(!url && !inline) || busy || !s.editable}
            onClick={() => void fetchImage(true)}
          >
            <Download />
            {global ? '存到全站' : '存到本篇'}
            {avatar ? '並套用' : ''}
          </button>
          {onUse && (
            <button
              type="button"
              className="primary"
              disabled={(!url && !preview?.embedded) || busy || !s.editable}
              onClick={() => {
                close()
                onUse(preview?.embedded || url, alt)
              }}
            >
              {inline ? '直接內嵌' : avatar ? '使用網址' : '直接引用'}
            </button>
          )}
        </footer>
      </div>
    </dialog>
  )
}
