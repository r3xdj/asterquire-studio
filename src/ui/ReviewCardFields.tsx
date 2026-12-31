import { tr, isEnglish } from './i18n'
import { Bookmark, Clapperboard, FileText, Headphones, Play, Sparkles, X } from 'lucide-react'

const reviews = [
  {
    key: 'Music',
    name: '聽歌',
    label: '聽歌心得',
    title: '歌曲名稱',
    creator: '演唱者',
    sources: ['歌曲', '歌詞'],
    icon: Headphones,
  },
  {
    key: 'Film',
    name: '電影',
    label: '觀影心得',
    title: '電影名稱',
    creator: '導演',
    sources: ['預告片', '電影介紹'],
    icon: Clapperboard,
  },
  {
    key: 'Reading',
    name: '閱讀',
    label: '閱讀心得',
    title: '書名或篇名',
    creator: '作者',
    sources: ['原文', '書籍介紹'],
    icon: Bookmark,
  },
  {
    key: 'Web',
    name: '網路文章',
    label: '網路文章',
    title: '文章標題',
    creator: '作者或網站',
    sources: ['原文', '作者專頁'],
    icon: FileText,
  },
  {
    key: 'Video',
    name: '影片',
    label: '影片心得',
    title: '影片標題',
    creator: '頻道或創作者',
    sources: ['影片', '頻道'],
    icon: Play,
  },
  {
    key: 'Other',
    name: '其他',
    label: '作品心得',
    title: '作品名稱，例如展覽或節目',
    creator: '創作者或單位',
    sources: ['原作', '介紹'],
    icon: Sparkles,
  },
]
export type Review = {
  title: string
  creator?: string
  label?: string
  links?: Record<string, string>
}
type Pair = [string, string]
export function ReviewCardFields({
  templates,
  kind,
  select,
  path,
  review,
  change,
  links,
  setLinks,
  preview,
  pick,
  locked,
}: {
  templates: boolean
  kind: string
  select: (key: string) => void
  path: string
  review: Review
  change: (value: Review) => void
  links: Pair[]
  setLinks: (rows: Pair[]) => void
  preview: string
  pick: () => void
  locked: boolean
}) {
  const available = templates ? reviews : reviews.slice(0, 3)
  const preset = available.find((item) => item.key === kind) || reviews[5]
  const Icon = preset.icon
  return (
    <>
      <div className="reviewKinds" role="group" aria-label="心得種類">
        {available.map(({ key, name, icon: Symbol }) => (
          <button type="button" key={key} aria-pressed={kind === key} onClick={() => select(key)}>
            <Symbol size={16} aria-hidden />
            {tr(name)}
          </button>
        ))}
      </div>
      <small role="status">{path || '選擇心得種類，自動套用分類與散文版型'}</small>
      {locked && <p>上鎖時只顯示受保護的正文，解除上鎖後才會顯示作品卡。</p>}
      {templates && (
        <div className="reviewSample" aria-label="作品卡預覽">
          <button
            type="button"
            onClick={pick}
            disabled={locked}
            aria-label="選擇作品封面"
            title="從電腦選圖，或在配圖區指定圖片網址"
          >
            {preview ? <img alt="" src={preview} /> : <Icon size={24} aria-hidden />}
          </button>
          <div>
            <small>
              {review.label?.trim() || tr(preset.label)}
              {review.creator?.trim() && ' · ' + review.creator.trim()}
            </small>
            <strong>{review.title.trim() || tr(preset.title)}</strong>
            <div>
              {links.map(([caption], i) => caption.trim() && <span key={i}>{caption.trim()} ↗</span>)}
            </div>
          </div>
        </div>
      )}
      {templates && (
        <input
          name="workLabel"
          maxLength={40}
          aria-label="心得卡標示"
          placeholder={'卡片標示（留空顯示「' + tr(preset.label) + '」）'}
          value={review.label ?? ''}
          onChange={(e) => change({ ...review, label: e.target.value })}
        />
      )}
      <input
        name="work"
        required
        aria-label="作品名稱"
        placeholder={tr(preset.title)}
        value={review.title}
        onChange={(e) => change({ ...review, title: e.target.value })}
      />
      <input
        name="creator"
        aria-label="創作者"
        placeholder={tr(preset.creator)}
        value={review.creator ?? ''}
        onChange={(e) => change({ ...review, creator: e.target.value })}
      />
      <div className="row wrap">
        {preset.sources.map((label) => (
          <button
            type="button"
            key={label}
            disabled={links.some(([l]) => l.trim() === label)}
            onClick={() => setLinks([...links, [label, '']])}
          >
            ＋ {tr(label)}
            {isEnglish() ? ' ' : ''}
            {tr('連結')}
          </button>
        ))}
        <button type="button" onClick={() => setLinks([...links, ['', '']])}>
          ＋ 相關連結
        </button>
      </div>
      {links.map(([label, url], i) => (
        <div key={i} className="workLink">
          <input
            value={label}
            aria-label={'連結名稱 ' + (i + 1)}
            placeholder="連結名稱"
            onChange={(e) => setLinks(links.map((l, n) => (n === i ? [e.target.value, url] : l)))}
          />
          <input
            value={url}
            type="url"
            aria-label={'連結網址 ' + (i + 1)}
            placeholder="https://"
            onChange={(e) => setLinks(links.map((l, n) => (n === i ? [label, e.target.value] : l)))}
          />
          <button
            type="button"
            aria-label={'移除連結 ' + (label || i + 1)}
            onClick={() => setLinks(links.filter((_, n) => n !== i))}
          >
            <X />
          </button>
        </div>
      ))}
    </>
  )
}
