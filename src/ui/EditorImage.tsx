import { useEffect, useRef, useState } from 'react'
import { isEnglish } from './i18n'
import type { ImageTarget } from '../shared/editor-links'
import './editor-image.css'

export function EditorImage({
  image,
  path,
  close,
  locate,
}: {
  image: ImageTarget
  path: string
  close: () => void
  locate?: (name: string) => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [source, setSource] = useState(image.inline)
  const [failed, fail] = useState(false)
  const [zoom, enlarge] = useState(false)
  const en = isEnglish()
  const label = image.name || (en ? 'Embedded image' : '內嵌圖片')
  useEffect(() => {
    const modal = dialog.current!
    modal.showModal()
    let alive = true
    if (!image.inline)
      void window.studio.invoke('image', { path, name: image.name, global: image.global }).then(
        (value) => {
          if (alive) setSource(value)
        },
        () => {
          if (alive) fail(true)
        },
      )
    return () => {
      alive = false
      modal.close()
    }
  }, [path, image])
  return (
    <dialog
      ref={dialog}
      className="editorImage"
      aria-label={en ? 'Image preview' : '圖片預覽'}
      onCancel={close}
      onKeyDown={(e) => e.stopPropagation()}
      onClick={(e) => {
        if (e.target === dialog.current) close()
      }}
    >
      <div className="row wrap">
        <strong className="grow" dir="auto">
          {label}
        </strong>
        {source && !failed && (
          <button type="button" aria-pressed={zoom} onClick={() => enlarge(!zoom)}>
            {zoom ? (en ? 'Fit to window' : '適合視窗') : en ? 'Actual size' : '原始大小'}
          </button>
        )}
        {locate && image.name && (
          <button
            type="button"
            onClick={() => {
              close()
              locate((image.global ? '/img/' : '') + image.name)
            }}
          >
            {en ? 'Show in media library' : '在素材庫定位'}
          </button>
        )}
        <button type="button" className="primary" onClick={close}>
          {en ? 'Close' : '關閉'}
        </button>
      </div>
      <div className="editorImagePane">
        {failed ? (
          <p role="alert">
            {en
              ? 'Cannot preview this image. Check its path, format and size.'
              : '無法預覽圖片，請檢查檔案路徑、格式與大小。'}
          </p>
        ) : source ? (
          <img className={zoom ? 'actual' : ''} src={source} alt={label} onError={() => fail(true)} />
        ) : (
          <p role="status">{en ? 'Loading…' : '讀取中…'}</p>
        )}
      </div>
    </dialog>
  )
}
