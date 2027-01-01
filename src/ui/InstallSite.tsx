import { useState } from 'react'
import { api } from './studio'
import { isEnglish, tr } from './i18n'
import type { Results } from '../shared/api'

type Props = {
  report: Results['inspect']
  disabled: boolean
  onBusy: (value: boolean) => void
  onResult: (report: Results['inspect']) => void | Promise<void>
}
export function InstallSite({ report, disabled, onBusy, onResult }: Props) {
  const [running, wait] = useState(false)
  const [message, say] = useState('')
  const en = isEnglish()
  if (window.studio.practice || !report.writable || (report.installed && !report.mismatch.length))
    return null
  if (report.linked || !report.hasLock)
    return (
      <small>
        {report.linked
          ? en
            ? 'This node_modules folder is a link. Check its destination before replacing it.'
            : 'node_modules 是連結。請先檢查指向的位置，再決定如何更換。'
          : en
            ? 'Restore package-lock.json from a trusted copy to install here.'
            : '請從可信任的副本還原 package-lock.json，再從這裡安裝。'}
      </small>
    )
  async function install() {
    if (running || disabled) return
    wait(true)
    say('')
    onBusy(true)
    try {
      const next = await api('installSite', report.root)
      if (next) {
        await onResult(next)
        if (!next.installed || next.mismatch.length)
          say(
            en
              ? 'Some packages still need attention. Check the versions and retry.'
              : '仍有缺少或版本不符的套件，請核對版本後重試。',
          )
      }
    } catch (e) {
      say(
        tr(
          String((e as Error).message)
            .split('Error: ')
            .at(-1)!,
        ),
      )
      try {
        await onResult(await api('inspect', report.root))
      } catch {
        /* keep the installation error */
      }
    } finally {
      wait(false)
      onBusy(false)
    }
  }
  return (
    <div className="installSite" aria-busy={running}>
      <p>
        <button type="button" className="active" disabled={disabled || running} onClick={install}>
          {running
            ? en
              ? 'Installing and checking…'
              : '正在安裝並複查…'
            : en
              ? 'Install preview dependencies'
              : '安裝預覽套件'}
        </button>
      </p>
      <small>
        {en
          ? 'Rebuilds node_modules. Only allow scripts from a site you trust.'
          : '會重建 node_modules。請只允許執行可信任網站的指令。'}
      </small>
      {message && <p role="alert">{message}</p>}
    </div>
  )
}
