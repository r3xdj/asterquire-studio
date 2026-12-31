import { useEffect, useState } from 'react'
import { Minus, Plus, Monitor, RotateCcw } from 'lucide-react'
import { api } from './studio'
import type { Results } from '../shared/api'
import { zoomSteps } from '../shared/display'
export function Display() {
  const [details, show] = useState<Results['display']>()
  useEffect(() => {
    let live = true
    async function update() {
      const value = await api('display', null)
      if (live) show(value)
    }
    void update()
    const off = window.studio.onChange((name) => {
      if (name === 'display') void update()
    })
    return () => {
      live = false
      off()
    }
  }, [])
  if (!details) return null
  const { percent, system, wayland, scale } = details
  const current = zoomSteps.indexOf(percent)
  const set = (n: number) => api('display', n)
  return (
    <section className="box appScale">
      <div className="row wrap">
        <Monitor />
        <strong className="grow">工作室縮放</strong>
        <button
          title="縮小 Ctrl+−"
          aria-label="縮小工作室"
          disabled={!current}
          onClick={() => set(zoomSteps[current - 1])}
        >
          <Minus />
        </button>
        <select aria-label="工作室縮放" value={percent} onChange={(e) => set(Number(e.target.value))}>
          {zoomSteps.map((z) => (
            <option value={z} key={z}>
              {z}%
            </option>
          ))}
        </select>
        <button
          title="放大 Ctrl++"
          aria-label="放大工作室"
          disabled={current === zoomSteps.length - 1}
          onClick={() => set(zoomSteps[current + 1])}
        >
          <Plus />
        </button>
        <button title="還原 Ctrl+0" disabled={percent === 100} onClick={() => set(100)}>
          <RotateCcw />
          還原
        </button>
      </div>
      <small>
        {system === 'win32'
          ? 'Windows'
          : system === 'linux'
            ? wayland
              ? 'Linux · 已要求原生 Wayland'
              : 'Linux'
            : system === 'darwin' ? 'macOS' : system}{' '}
        · 系統縮放 {scale}%　只套用在這台裝置。Ctrl + 加減號調整，Ctrl + 0 還原。
      </small>
      {details.volatile && <p role="alert">偏好寫入失敗，這次縮放只會保留到程式關閉。</p>}
    </section>
  )
}
