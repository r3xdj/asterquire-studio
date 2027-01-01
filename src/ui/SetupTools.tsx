import { useState } from 'react'
import { Download, ExternalLink } from 'lucide-react'
import { isEnglish } from './i18n'
import { api } from './studio'
import type { Input, Results } from '../shared/api'

type Tool = Input['setupTool']
type Props = { report: Results['startup']; disabled: boolean; onRetry: () => Promise<void> }
const t = (zh: string, en: string) => (isEnglish() ? en : zh)
export function SetupTools({ report, disabled, onRetry }: Props) {
  const [working, setWorking] = useState<Tool>()
  const [status, setStatus] = useState<'opened' | 'installed' | 'failed' | 'cancelled'>()
  const missing: Tool[] = []
  if (!report.git) missing.push('git')
  if (!report.appMode && !report.gh) missing.push('gh')
  if (!report.compatible || !report.npm) missing.push('node')
  if (!missing.length) return null
  const names = { git: 'Git', gh: 'GitHub CLI', node: 'Node.js 24 + npm' }
  const messages = {
    opened: t(
      '已開啟官方頁面。完成安裝後請按「重新檢查」。',
      'Official page opened. Choose Check again after installing.',
    ),
    installed: t(
      '已重新檢查。若仍未找到工具，請重新啟動 Studio，或依上方指令核對 PATH。',
      'Checked again. If the tool is still missing, restart Studio or review PATH with the commands above.',
    ),
    failed: t(
      '未能完成設定。請重新檢查版本、網路或安裝權限，亦可依上方指令手動安裝。',
      'Could not finish setup. Check versions, connectivity and installation permissions, or use the commands above.',
    ),
    cancelled: t('已取消或無需變更。', 'Cancelled or no change needed.'),
  }
  async function run(tool: Tool) {
    if (working || disabled) return
    setWorking(tool)
    setStatus(undefined)
    try {
      const result = await api('setupTool', tool)
      if (result === 'installed') await onRetry()
      setStatus(result)
    } catch {
      setStatus('failed')
    } finally {
      setWorking(undefined)
    }
  }
  return (
    <section className="githubAccount" aria-busy={!!working}>
      <strong>{t('補齊寫作工具', 'Set up missing tools')}</strong>
      <p>
        {report.win || report.mac
          ? t(
              '選擇一項查看來源與操作。確認後才會安裝。已有其他版本或無法核對來源時，會引導你查看官方說明。',
              'Select a tool to review the source and confirm installation. For existing versions or unverified sources, Studio offers the official instructions.',
            )
          : t(
              '選擇一項開啟官方安裝說明。Studio 不會執行系統套件指令。',
              'Choose a tool for official installation instructions. Studio will not run system package commands.',
            )}
      </p>
      <div className="row wrap">
        {missing.map((tool) => {
          const guide =
            (!report.win && !report.mac) || (tool === 'node' && !!(report.systemNode || report.npm))
          return (
            <button
              key={tool}
              type="button"
              disabled={disabled || !!working}
              onClick={() => void run(tool)}
            >
              {guide ? <ExternalLink size={16} /> : <Download size={16} />}
              {guide ? t('安裝說明', 'Guide') : t('設定', 'Set up')} · {names[tool]}
            </button>
          )
        })}
      </div>
      <small role={status === 'failed' ? 'alert' : 'status'}>
        {working
          ? names[working] +
            ' · ' +
            t('處理中，請留意系統確認視窗…', 'Working. Watch for system prompts…')
          : status && messages[status]}
      </small>
    </section>
  )
}
