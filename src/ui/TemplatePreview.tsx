import type { Template } from '../shared/templates'
import { isEnglish } from './i18n'
import { revealControl } from './RepairLink'
import './template-preview.css'

export const changedWarning = () =>
  isEnglish()
    ? 'The selected template changed or was removed. Choose Default body, then select the template again to review its current text.'
    : '範本已變更或移除。請先選「預設正文」，再重新選取範本並核對內容。'

export function TemplatePreview({ template, changed }: { template?: Template; changed: boolean }) {
  if (changed)
    return (
      <p role="alert">
        {changedWarning()}{' '}
        <button
          type="button"
          onClick={(event) =>
            revealControl(
              event.currentTarget.closest('dialog')?.querySelector('[data-repair="template-picker"]') ??
                null,
            )
          }
        >
          {isEnglish() ? 'Review template selection' : '前往範本選單'}
        </button>
      </p>
    )
  if (!template) return null
  return (
    <details className="templatePreview" open>
      <summary>{isEnglish() ? 'Template preview · Markdown' : '範本預覽 · Markdown'}</summary>
      <pre tabIndex={0}>{template.body}</pre>
      <small>
        {isEnglish()
          ? 'Check private details and image links. Only the text is copied.'
          : '請檢查私人資訊和圖片連結。僅複製文字，不會複製附件。'}
      </small>
    </details>
  )
}
