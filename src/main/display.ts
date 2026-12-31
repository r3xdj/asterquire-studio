import { app, screen, type BrowserWindow } from 'electron'
import fs from 'node:fs'
import path from 'node:path'
import { atomic } from './store'
import { zoomSteps } from '../shared/display'
import { zoomKey } from '../shared/platform'
export class DesktopScale {
  private readonly file = path.join(app.getPath('userData'), 'display.json')
  private value = 100
  private volatile = false
  constructor(private win: BrowserWindow) {
    try {
      const { percent } = JSON.parse(fs.readFileSync(this.file, 'utf8'))
      if (zoomSteps.includes(percent)) this.value = percent
    } catch {}
    const wc = win.webContents
    wc.on('did-finish-load', () => {
      wc.setZoomFactor(this.value / 100)
    })
    wc.on('before-input-event', (event, i) => {
      if (i.type !== 'keyDown' || i.isComposing || i.alt) return
      const action = zoomKey(i.key, i.control, i.meta, process.platform === 'darwin')
      if (!action) return
      event.preventDefault()
      if (i.isAutoRepeat) return
      this.change(action)
    })
    let timer: ReturnType<typeof setTimeout> | undefined
    win.on('move', () => {
      clearTimeout(timer)
      timer = setTimeout(() => {
        if (!win.isDestroyed()) wc.send('studio:change', 'display')
      }, 250)
    })
    win.once('closed', () => clearTimeout(timer))
  }
  change(action: number | 'in' | 'out' | null) {
    const percent =
      typeof action === 'string'
        ? (zoomSteps[zoomSteps.indexOf(this.value) + (action === 'in' ? 1 : -1)] ?? this.value)
        : action
    const wc = this.win.webContents
    if (percent !== null && percent !== this.value) {
      if (!zoomSteps.includes(percent)) throw Error('不支援的縮放比例')
      wc.setZoomFactor(percent / 100)
      this.value = percent
      try {
        atomic(this.file, JSON.stringify({ percent }))
        this.volatile = false
      } catch {
        this.volatile = true
      }
      wc.send('studio:change', 'display')
    }
    return {
      percent: this.value,
      volatile: this.volatile,
      system: process.platform,
      scale: Math.round(screen.getDisplayMatching(this.win.getBounds()).scaleFactor * 100),
      wayland:
        process.platform === 'linux' && app.commandLine.getSwitchValue('ozone-platform') === 'wayland',
    }
  }
}
