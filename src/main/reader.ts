import { BrowserWindow } from 'electron'
import path from 'node:path'
import { installPreviewNavigation, setupScroll } from './site-frame'
import type { Preview } from './preview'

// Static placeholder while the last verified origin is offline. Never put
// article text, local paths or diagnostic output in a data URL.
const waiting =
  'data:text/html;charset=utf-8,' +
  encodeURIComponent(`
<!doctype html><html lang="zh-Hant"><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none';style-src 'unsafe-inline'">
<title>等待本機頁面</title>
<style>
body{margin:0;min-height:100vh;display:grid;place-content:center;text-align:center;color:#ddd8f7;background:radial-gradient(ellipse at 50% 100%,#25213e,#10121e 75%);font:15px/2 system-ui,sans-serif;letter-spacing:.05em}
b{font:600 24px Georgia,serif;letter-spacing:.04em}
p{margin:12px 0 0;color:#b4b2d2}
@media(prefers-color-scheme:light){body{background:#f5f4fb;color:#292d46}p{color:#535376}}
</style><b>✦ Asterquire</b><p>等待本機預覽更新</p></html>`)
// A separate renderer with no preload or studio bridge. It only accepts URLs
// belonging to the currently verified, local Astro process.
export class ReaderWindow {
  private window?: BrowserWindow
  private version = 0
  constructor(
    private current: () => Preview | undefined,
    private notify: (event: string) => void,
  ) {}
  close() {
    this.window?.destroy()
  }
  suspend(error = false) {
    if (!this.window) return
    ++this.version
    const display = error
      ? waiting.replace(
          encodeURIComponent('等待本機預覽更新'),
          encodeURIComponent('更新未完成，請回到工作室重新整理預覽'),
        )
      : waiting
    if (this.window.webContents.getURL() !== display) void this.window.loadURL(display).catch(() => {})
  }
  // Chromium can partition the embedded site's storage from the top-level
  // reader. Only copy the public theme preference, never storage or form values.
  async syncDisplay(parent: BrowserWindow) {
    const win = this.window,
      base = this.current()?.origin,
      version = this.version
    if (!win || !base || parent.isDestroyed() || win.isDestroyed()) return
    const frame = parent.webContents.mainFrame.frames.find((f) => f.url.startsWith(base + '/'))
    if (!frame || frame.detached) return
    const theme: unknown = await frame.executeJavaScript('document.documentElement.dataset.theme')
    if (theme !== 'dark' && theme !== 'light') return
    if (
      this.window !== win ||
      this.version !== version ||
      this.current()?.origin !== base ||
      win.isDestroyed() ||
      win.webContents.isLoadingMainFrame() ||
      !win.webContents.getURL().startsWith(base + '/')
    )
      return
    await win.webContents.mainFrame.executeJavaScript(`(() => {
      if (document.documentElement.dataset.theme !== ${JSON.stringify(theme)}) document.querySelector('.theme-toggle')?.click()
    })()`)
  }
  async show(parent: BrowserWindow, url: string, open: boolean) {
    const origin = this.current()?.origin
    if (!origin || !url.startsWith(origin + '/') || new URL(url).origin !== origin)
      throw Error('本機預覽已變更，請等待更新')
    if (!this.window && !open) return
    if (!this.window) {
      const child = new BrowserWindow({
        icon: path.join(__dirname, process.platform === 'win32' ? 'asterquire.ico' : 'asterquire.png'),
        width: 1120,
        height: 864,
        minWidth: 320,
        minHeight: 400,
        backgroundColor: '#10121e',
        show: false,
        autoHideMenuBar: true,
        webPreferences: {
          sandbox: true,
          contextIsolation: true,
          nodeIntegration: false,
          webSecurity: true,
          webviewTag: false,
        },
      })
      this.window = child
      if (process.platform !== 'darwin') child.removeMenu()
      child.on('page-title-updated', (e, title) => {
        e.preventDefault()
        child.setTitle('本機預覽 · ' + title)
      })
      const cleanup = () => this.close()
      parent.once('closed', cleanup)
      child.once('closed', () => {
        parent.removeListener('closed', cleanup)
        if (this.window !== child) return
        this.window = undefined
        this.version++
        this.notify('readerClosed')
      })
      installPreviewNavigation(child, this.current, true)
      let syncedVersion = -1
      child.webContents.on('did-finish-load', () => {
        if (syncedVersion !== this.version) {
          syncedVersion = this.version
          void this.syncDisplay(parent).catch(() => {})
        }
        const base = this.current()?.origin
        if (base && child.webContents.getURL().startsWith(base + '/'))
          void setupScroll(child.webContents.mainFrame).catch(() => {})
      })
    }
    const win = this.window,
      token = ++this.version
    if (open) win.show()
    // A concurrent reload may cancel an in-flight route change.
    const current = () =>
      this.version === token &&
      this.window === win &&
      !win.isDestroyed() &&
      this.current()?.origin === origin
    for (let attempt = 0; current(); attempt++) {
      try {
        await win.loadURL(url)
        return
      } catch (err) {
        if (!current()) return
        const failure = err as { code?: string; errno?: number }
        if (failure.code === 'ERR_ABORTED' || failure.errno === -3) {
          // Astro can interrupt more than one navigation while restarting.
          // Keep the window attached for the next update if retries run out.
          if (attempt >= 3) return this.suspend(true)
          await new Promise((resolve) => setTimeout(resolve, 120 * 2 ** attempt))
          continue
        }
        this.close()
        throw Error('獨立預覽無法載入，請重新開啟')
      }
    }
  }
}
