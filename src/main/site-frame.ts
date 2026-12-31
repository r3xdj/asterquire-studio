import path from 'node:path'
import { dialog, shell, type BrowserWindow } from 'electron'
import type { Preview } from './preview'
import type { Input } from '../shared/api'

// All commands are fixed operations on the direct, studio-owned HTTP child only.
// No caller-supplied JavaScript, form values, article content or URL is accepted.
const commands = {
  theme: "document.querySelector('.theme-toggle')?.click()",
  setup: `(() => {
    if (window.__studioPositionTracking) return;
    window.__studioPositionTracking=true;
    // Only the embedded preview needs to hand keyboard focus back to Studio.
    if (parent !== window) addEventListener('keydown', e => {
      if (!e.isTrusted || e.key !== 'F6' || e.ctrlKey || e.altKey || e.metaKey || e.isComposing || e.keyCode === 229) return;
      e.preventDefault();
      if (!e.repeat) parent.postMessage(e.shiftKey ? 'studio:previous-pane' : 'studio:next-pane', '*');
    },true);
    const key='asterquire-y/'+location.pathname;
    try{
      const top=Number(sessionStorage.getItem(key));
      if(!location.search.includes('studio-chapter') && !location.hash && top>0 && !document.querySelector('[data-locked-post]'))
        window.scrollTo({top,behavior:'instant'});
      let task=false;
      function remember() {
        task=false;
        try{sessionStorage.setItem(key,String(Math.round(scrollY)))}catch{}
      }
      addEventListener('scroll',()=>{
        if(!task){task=true;requestAnimationFrame(remember)}
      },{passive:true});
    }catch{}
  })()`,
}
export async function siteAction(win: BrowserWindow, preview: Preview, action: Input['siteAction']) {
  const base = preview.origin
  if (!base) return
  const frame = win.webContents.mainFrame.frames.find((f) => f.url.startsWith(base + '/'))
  if (!frame || frame.detached) return
  await frame.executeJavaScript(commands[action])
}
export function setupScroll(frame: Electron.WebFrameMain) {
  return frame.executeJavaScript(commands.setup)
}
export function installPreviewNavigation(
  win: BrowserWindow,
  current: () => Preview | undefined,
  reader = false,
) {
  // The user can tab into a readable document while images are still loading.
  // Install F6 at DOM readiness. The iframe load handler is an idempotent fallback.
  if (!reader) {
    win.webContents.on('frame-created', (_, { frame }) => {
      frame?.on('dom-ready', () => {
        const base = current()?.origin
        if (!base || frame.detached || frame.parent !== win.webContents.mainFrame) return
        if (frame.url.startsWith(base + '/')) void setupScroll(frame).catch(() => {})
      })
    })
  }
  let asking = false
  async function external(raw: string) {
    if (asking || !current()?.origin || !URL.canParse(raw)) return
    const url = new URL(raw)
    if (
      !['https:', 'http:'].includes(url.protocol) ||
      url.username ||
      url.password ||
      url.href.length > 2048
    )
      return
    if (['127.0.0.1', 'localhost', '[::1]', '0.0.0.0'].includes(url.hostname)) return
    asking = true
    try {
      const result = await dialog.showMessageBox(win, {
        icon: path.join(__dirname, 'asterquire.png'),
        type: 'question',
        title: '預覽外部連結',
        message: '使用系統瀏覽器開啟 ' + url.hostname + '？',
        detail: url.href,
        buttons: ['取消', '開啟連結'],
        defaultId: 0,
        cancelId: 0,
      })
      if (result.response === 1) await shell.openExternal(url.href)
    } catch {
    } finally {
      asking = false
    }
  }
  win.webContents.setWindowOpenHandler(({ url, referrer }) => {
    const base = current()?.origin
    if (base && referrer.url.startsWith(base + '/')) void external(url)
    return { action: 'deny' }
  })
  if (reader)
    win.webContents.on('will-redirect', (e) => {
      const base = current()?.origin
      if (e.isMainFrame && (!base || !e.url.startsWith(base + '/'))) e.preventDefault()
    })
  win.webContents.on('will-frame-navigate', (e) => {
    if (e.isMainFrame) {
      const base = current()?.origin
      if (reader && base && e.url.startsWith(base + '/')) return
      if (reader && base) void external(e.url)
      e.preventDefault()
      return
    }
    const base = current()?.origin
    if (!base || e.frame?.parent !== win.webContents.mainFrame || !e.frame.url.startsWith(base + '/'))
      return
    if (e.url.startsWith(base + '/')) return
    e.preventDefault()
    void external(e.url)
  })
}
