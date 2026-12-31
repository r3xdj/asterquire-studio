import { useEffect, useState } from 'react'
import { Archive, HardDrive, Trash2 } from 'lucide-react'
import { api, useStudio } from './studio'
import { retentionOptions } from '../shared/retention'
import type { Results } from '../shared/api'

const size = (bytes: number) => {
  const unit = bytes < 1024 ? 0 : bytes < 1048576 ? 1 : bytes < 1073741824 ? 2 : 3
  return (
    (bytes / 1024 ** unit).toLocaleString('zh-TW', { maximumFractionDigits: 1 }) +
    ' ' +
    ['B', 'KiB', 'MiB', 'GiB'][unit]
  )
}
export function RetentionSelect({ disabled = false }: { disabled?: boolean }) {
  const s = useStudio()
  return (
    <label className="retentionSelect">
      自動版本保留期限
      <select
        disabled={disabled || !s.editable}
        value={s.prefs.retention}
        onChange={(e) => {
          s.prefs.retention = Number(e.target.value)
          s.persist()
        }}
      >
        {retentionOptions.map((n) => (
          <option key={n} value={n}>
            {n ? n + ' 天' : '永久保留'}
          </option>
        ))}
      </select>
    </label>
  )
}

export function Retention({
  items,
  reload,
  count,
}: {
  items: Results['history']
  reload: () => Promise<void>
  count: number
}) {
  const s = useStudio()
  const days = s.prefs.retention
  const [review, set] = useState<Results['retention']>()
  const [busy, wait] = useState(false)
  const [message, say] = useState('')
  const [error, fail] = useState('')
  const [checked, check] = useState(false)
  const pending = s.pending.length > 0
  useEffect(() => {
    set(undefined)
    check(false)
    say('')
    fail('')
  }, [days])
  useEffect(() => {
    if (review && (pending || review.ids.some((id) => !items.some((t) => t.id === id)))) {
      set(undefined)
      check(false)
      fail('已有新的變更，請重新預覽')
    }
  }, [pending, items, review])
  const run = async (confirm?: string) => {
    if (busy || pending) return
    wait(true)
    say('')
    fail('')
    check(false)
    set(undefined)
    try {
      const result = await api('retention', { confirm })
      await reload()
      if (confirm)
        say(
          '已清理 ' +
            result.ids.length +
            ' 筆到期紀錄與 ' +
            result.objects +
            ' 份無引用備份，合計 ' +
            size(result.bytes) +
            (result.more ? '。還有到期項目，可再次預覽。' : '。'),
        )
      else if (!result.ids.length && !result.objects) say('沒有可清理的版本或暫存備份。')
      else set(result)
    } catch (e) {
      fail(String(e).split('Error: ').pop() || '整理失敗，請重新預覽')
      await reload().catch(s.notice)
    } finally {
      wait(false)
    }
  }
  const show = review && review.days === days
  return (
    <div className="box retentionBox">
      <div className="row wrap">
        <Archive size={18} />
        <RetentionSelect disabled={busy} />
        <span className="grow mut">{days ? count + ' 筆到期' : '不會自動刪除'}</span>
        {days > 0 && !show && (
          <button className="active" disabled={busy || pending} onClick={() => void run()}>
            <HardDrive />
            {busy ? '核對中…' : '預覽清理'}
          </button>
        )}
      </div>
      <small>
        保留每份文件最新的自動版本、手動儲存、回收桶、未存稿和本機副本。到期後仍可查看與還原，確認清理才會釋放空間。
      </small>
      {pending && days > 0 && <small>請先儲存編輯中的文件，再預覽清理。</small>}
      {message && <p role="status">{message}</p>}
      {error && <p role="alert">{error}</p>}
      {show && (
        <div className="retentionReview">
          <div className="row wrap">
            <b className="grow">本次預計釋放 {size(review.bytes)}</b>
            <span>
              {review.ids.length} 筆版本紀錄 · {review.objects} 份無引用備份
            </span>
          </div>
          {review.ids.length > 0 && (
            <ul tabIndex={0} aria-label="本次清理的自動版本">
              {items
                .filter((t) => review.ids.includes(t.id))
                .map((t) => (
                  <li key={t.id}>
                    <time>{new Date(t.time).toLocaleString('zh-TW', { hour12: false })}</time>
                    <span>{t.paths.join('、')}</span>
                  </li>
                ))}
            </ul>
          )}
          <small>
            只清理本機已到期的紀錄及超過 {days}{' '}
            天、沒有其他版本使用的備份檔。包含已被取代的舊暫存檔。Blog 原稿和 Git 不受影響。
            {review.more ? '本次僅處理部分項目，完成後可再預覽。' : ''}
          </small>
          <label className="row">
            <input type="checkbox" checked={checked} onChange={(e) => check(e.target.checked)} />
            我已核對清單，了解清理後無法復原
          </label>
          <div className="row wrap">
            <button
              onClick={() => {
                set(undefined)
                check(false)
              }}
            >
              取消清理
            </button>
            <button
              className="purge"
              disabled={!checked || pending || busy}
              onClick={() => void run(review.token)}
            >
              <Trash2 />
              確認永久清理
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
