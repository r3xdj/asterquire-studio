import { useEffect, useRef, useState } from 'react'
import Cropper, { type Area } from 'react-easy-crop'
import { RotateCcw } from 'lucide-react'

const ratios = [
  ['16:9', '橫幅 16:9', 16 / 9],
  ['cardRatio', '散文 · 首頁 3.4:1', 3.4],
  ['fullRatio', '散文 · 全文 2.6:1', 2.6],
  ['narrowRatio', '散文 · 窄版 2:1', 2],
  ['4:3', '橫圖 4:3', 4 / 3],
  ['1:1', '正方形', 1],
  ['3:4', '直圖 3:4', 3 / 4],
  ['9:16', '直圖 9:16', 9 / 16],
] as const
function output(area: Area) {
  const scale = Math.min(1, 4096 / Math.max(area.width, area.height))
  return {
    width: Math.max(1, Math.round(area.width * scale)),
    height: Math.max(1, Math.round(area.height * scale)),
  }
}
export function CoverCrop({
  source,
  ratio,
  done,
  cancel,
}: {
  source: string
  ratio: string
  done: (file: File) => void
  cancel: () => void
}) {
  const [preset, choose] = useState(ratio || '16:9')
  const [point, move] = useState({ x: 0, y: 0 })
  const [zoom, scale] = useState(1)
  const [area, select] = useState<Area>()
  const [format, convert] = useState('webp')
  const [busy, working] = useState(false)
  const [error, fail] = useState('')
  const stage = useRef<HTMLDivElement>(null)
  useEffect(() => {
    stage.current?.scrollIntoView({ block: 'nearest' })
    stage.current?.querySelector<HTMLElement>('[tabindex]')?.focus({ preventScroll: true })
  }, [])
  function reset() {
    move({ x: 0, y: 0 })
    scale(1)
  }
  const size = area && output(area)
  async function apply() {
    if (!area || busy || !size) return
    working(true)
    fail('')
    try {
      const img = new Image()
      img.src = source
      await img.decode()
      const canvas = document.createElement('canvas')
      canvas.width = size.width
      canvas.height = size.height
      const ctx = canvas.getContext('2d')
      if (!ctx) throw Error()
      ctx.imageSmoothingEnabled = true
      ctx.imageSmoothingQuality = 'high'
      ctx.drawImage(img, area.x, area.y, area.width, area.height, 0, 0, size.width, size.height)
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, 'image/' + format, 0.94),
      )
      if (!blob || blob.type !== 'image/' + format) throw Error()
      if (blob.size > 24 * 1024 * 1024) {
        fail('裁切副本超過 24 MB，請改用 WebP 或縮小範圍。')
        return
      }
      if (stage.current?.isConnected) done(new File([blob], 'cover.' + format, { type: blob.type }))
    } catch {
      fail('無法建立裁切副本，原圖已保留。')
    } finally {
      working(false)
    }
  }
  return (
    <div className="coverCrop">
      <div className="row wrap">
        <select
          aria-label="取景比例"
          disabled={busy}
          value={preset}
          onChange={(e) => {
            choose(e.target.value)
            select(undefined)
            reset()
          }}
        >
          {ratios.map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
        <select
          aria-label="副本格式"
          disabled={busy}
          value={format}
          onChange={(e) => convert(e.target.value)}
        >
          <option value="webp">WebP</option>
          <option value="png">PNG</option>
        </select>
        <button type="button" disabled={busy} onClick={reset}>
          <RotateCcw />
          重設取景
        </button>
      </div>
      <div className="cropStage" ref={stage}>
        <Cropper
          key={preset}
          image={source}
          aspect={ratios.find(([name]) => preset === name)?.[2]}
          crop={point}
          zoom={zoom}
          maxZoom={4}
          keyboardStep={2}
          onCropChange={move}
          onZoomChange={scale}
          onCropAreaChange={(_, px) => select(px)}
          mediaProps={{ alt: '配圖原圖', onError: () => fail('無法解碼這張圖片') }}
          cropperProps={{ 'aria-label': '拖曳或按方向鍵移動圖片' }}
        />
      </div>
      <label className="row">
        縮放
        <input
          aria-label="取景縮放"
          type="range"
          min={1}
          max={4}
          step={0.01}
          value={zoom}
          disabled={busy}
          onChange={(e) => scale(Number(e.target.value))}
        />
        {zoom.toFixed(2)}×
      </label>
      <small>拖曳或按方向鍵取景。只將靜態副本加入文章，保留來源檔。最長邊 4096 px。</small>
      {error && <p role="alert">{error}</p>}
      <div className="row wrap">
        <span className="grow">{size && size.width + ' × ' + size.height + ' px'}</span>
        <button type="button" onClick={cancel}>
          取消裁切
        </button>
        <button type="button" className="primary" disabled={!area || busy} onClick={apply}>
          使用裁切副本
        </button>
      </div>
    </div>
  )
}
