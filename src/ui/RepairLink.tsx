import type { ReactNode } from 'react'
import { ArrowRight } from 'lucide-react'
import { services } from '../shared/site-settings'
import { app, useStudio } from './studio'
import { isEnglish } from './i18n'

// Each destination identifies a control, independent of translated copy or
// backend error text. Fallbacks handle older sites and disabled controls.
const targets = {
  environment: ['[data-repair="environment"]'],
  dependencies: ['.environment .installSite button', '[data-repair="dependencies"]'],
  runtime: ['[data-repair="runtime"]'],
  npm: ['[data-repair="npm"]'],
  workspace: ['[data-repair="workspace"]'],
  account: ['[data-repair="account"]', '.githubAccount'],
  grant: ['[data-repair="grant"]', '.githubAccount'],
  cloud: ['[data-repair="cloud-repo"]', '[data-repair="cloud-edit"]', '#asterquire-cloud'],
  'cloud-templates': [
    '[data-repair="cloud-templates"]',
    '[data-repair="cloud-edit"]',
    '#asterquire-cloud',
  ],
  'cloud-conflicts': [
    '[data-repair="template-conflict"]:not(:has(input:checked)) input',
    '.cloudConflict:not(:has(input:checked)) input',
    '.cloudControls .primary',
    '#asterquire-cloud',
  ],
  templates: ['.templateEditor summary'],
  autosave: ['#autosave input[type="checkbox"]', '#autosave'],
  'site-url': ['[data-service="siteUrl"]', '[data-repair="site-error"]'],
}
export type RepairTarget = keyof typeof targets
const labels: Record<RepairTarget, [string, string]> = {
  environment: ['查看本機環境', 'Review local environment'],
  dependencies: ['檢查預覽套件', 'Review preview dependencies'],
  runtime: ['核對 Node.js 版本', 'Review Node.js version'],
  npm: ['檢查 npm', 'Check npm'],
  workspace: ['查看工作區權限', 'Review workspace access'],
  account: ['檢查 GitHub 登入', 'Review GitHub sign-in'],
  grant: ['查看 GitHub App 授權', 'Review GitHub App access'],
  cloud: ['前往私人設定庫', 'Review private settings repository'],
  'cloud-templates': ['查看範本同步設定', 'Review template sync'],
  'cloud-conflicts': ['核對同步衝突', 'Review sync conflicts'],
  templates: ['前往正文範本', 'Go to writing templates'],
  autosave: ['前往自動儲存設定', 'Go to autosave settings'],
  'site-url': ['核對正式網址', 'Review site URL'],
}

// Reveal and focus only. Never activate a control or change a form value.
export function revealControl(element: HTMLElement | null) {
  if (!element?.isConnected) return
  for (let parent = element.parentElement; parent; parent = parent.parentElement) {
    if (parent instanceof HTMLDetailsElement) parent.open = true
  }
  element.focus({ preventScroll: true })
  element.scrollIntoView({ block: 'center', inline: 'nearest' })
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches)
    element.animate(
      [
        { outline: '3px solid var(--accent)', outlineOffset: '4px' },
        { outline: '3px solid transparent', outlineOffset: '4px' },
      ],
      { duration: 1800 },
    )
}

export async function openRepair(to: RepairTarget) {
  const project = app.project
  if (!project || app.sheet) return
  if (to === 'site-url') {
    if (!app.entries.some((e) => e.path === services)) return
    await app.open(services, 'compose')
  } else if (app.view !== 'settings') app.go('settings')
  const current = () =>
    app.project === project &&
    (to === 'site-url'
      ? app.sheet === 'compose' && app.current?.path === services
      : !app.sheet && app.view === 'settings')
  requestAnimationFrame(() => {
    if (!current()) return
    const find = () => {
      for (const selector of targets[to]) {
        const target = document.querySelector<HTMLElement>(selector)
        if (target && !target.matches(':disabled')) return target
      }
    }
    const target = find()
    if (target) return revealControl(target)
    // Account controls mount after a status request. Stop waiting if the
    // user moves elsewhere in the meantime.
    if (to === 'account' || to === 'grant') {
      const anchor = document.activeElement
      const observer = new MutationObserver(() => {
        if (!current() || document.activeElement !== anchor) return observer.disconnect()
        const account = find()
        if (account) {
          observer.disconnect()
          revealControl(account)
        }
      })
      observer.observe(document.getElementById('stage')!, { childList: true, subtree: true })
      window.setTimeout(() => observer.disconnect(), 1800)
    } else if (to !== 'site-url') revealControl(document.querySelector('[data-repair="environment"]'))
  })
}

export function RepairLink({ to, children }: { to: RepairTarget; children?: ReactNode }) {
  return (
    <button type="button" onClick={() => void openRepair(to).catch(app.notice)}>
      {children ?? labels[to][isEnglish() ? 1 : 0]} <ArrowRight size={14} aria-hidden="true" />
    </button>
  )
}

export function previewRepair(): RepairTarget | undefined {
  const p = app.project
  if (!p) return
  if (!app.editable) return 'workspace'
  if (!p.nodeMatches) return 'runtime'
  if (!p.npm || p.npm === '未找到') return 'npm'
  if (!p.installed || p.mismatch.length || p.linked) return 'dependencies'
}

export function PreviewRepair() {
  const s = useStudio()
  const to = previewRepair()
  if (!to || !s.project) return null
  return <RepairLink to={to} />
}

export function PendingLink() {
  const s = useStudio()
  const doc = s.pending[0]
  if (!doc) return null
  return (
    <button type="button" onClick={() => void s.open(doc.path).catch(s.notice)}>
      {isEnglish() ? 'Review unsaved tab' : '查看未存稿'} · {doc.title || doc.path}{' '}
      <ArrowRight size={14} />
    </button>
  )
}
