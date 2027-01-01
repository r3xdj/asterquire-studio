import { FeedLanguage } from './FeedLanguage'
import { Fragment } from 'react'
import { tr, isEnglish } from './i18n'
import { serviceSchema } from '../shared/service-schema'
import { revealControl } from './RepairLink'
import { rss, atom, siteConfig, services } from '../shared/site-settings'
import { ContributionSetup } from './ContributionSetup'
import { DesignRoom } from './DesignRoom'
import { custom } from '../shared/site-settings'
import { useMemo, useState } from 'react'
import {
  appearance,
  presentation,
  look,
  changeSiteFields,
  hints,
  readSiteFields,
  titles,
} from '../shared/site-settings'
import type { Opened } from '../shared/model'
import { useStudio } from './studio'
import { Comparison } from './Sheets'
import { contrast } from './studio-colors'
import './site-settings.css'

export function SiteSettings({ doc }: { doc: Opened }) {
  if (doc.path === custom) return <DesignRoom doc={doc} />
  return <StandardSettings doc={doc} />
}
function invalidServiceField(values: Record<string, string>, original: Record<string, string>) {
  const data = Object.fromEntries(Object.entries(values).map(([key, value]) => [key, value.trim()]))
  if (!URL.canParse(data.siteUrl)) return 'siteUrl'
  const ids = ['giscus.repo', 'giscus.repoId', 'giscus.categoryId']
  const giscus = Object.fromEntries(
    Object.entries(data)
      .filter(([k]) => k.startsWith('giscus.'))
      .map(([k, value]) => [k.slice(7), value]),
  )
  const parsed = serviceSchema.safeParse({ ...data, giscus })
  if (!parsed.success) {
    const field = parsed.error.issues[0].path.join('.')
    return field === 'giscus' ? (ids.find((key) => !data[key]) ?? ids[0]) : field
  }
  if (data[ids[0]] && original[ids[0]] && data[ids[0]] !== original[ids[0]])
    return ids.slice(1).find((key) => data[key] === original[key])
}
function StandardSettings({ doc }: { doc: Opened }) {
  const s = useStudio()
  const [src] = useState(doc.raw)
  const [review, setReview] = useState('')
  const [mode, setMode] = useState('light')
  const fields = useMemo(() => {
    try {
      return readSiteFields(doc.path, src)
    } catch {
      return []
    }
  }, [src, doc.path])
  const original = useMemo(() => Object.fromEntries(fields.map((f) => [f.key, f.value])), [fields])
  const [v, edit] = useState<Record<string, string>>(original)
  const change = (key: string, value: string) => {
    edit({ ...v, [key]: value })
    setReview('')
  }
  const color = doc.path === appearance
  const swatch = (k: string) => (/^#[a-f0-9]{6}$/i.test(v[k]) ? v[k] : original[k])
  const palette = (key: string) => swatch(mode + '-' + key)
  if (!fields.length)
    return (
      <p role="alert" data-repair="site-error" tabIndex={-1}>
        目前原稿的結構不同，請直接編輯原始碼。沒有修改任何欄位。
      </p>
    )
  let error = '',
    out = ''
  try {
    out = changeSiteFields(doc.path, src, v)
  } catch (e) {
    error = (e as Error).message
  }
  const dirty = src !== out
  const invalid = error && doc.path === services ? invalidServiceField(v, original) : undefined
  const problem = fields.find((f) => f.key === invalid)
  const stale = doc.raw !== src || s.conflict.has(doc.id) || s.current !== doc
  return (
    <div className="settingsDraft">
      <h3>{tr(titles[doc.path])}</h3>
      <code>{doc.path}</code>
      <p className="mut">{tr(hints[doc.path])}</p>
      {color && (
        <>
          <div className="row">
            {[
              ['light', '淺色'],
              ['dark', '深色'],
            ].map(([k, label]) => (
              <button
                key={k}
                aria-pressed={k === mode}
                className={mode === k ? 'active' : ''}
                onClick={() => setMode(k)}
              >
                {tr(label)}
              </button>
            ))}
            <div className="grow" />
            <small>兩組色票會一起套用</small>
          </div>
          <section
            className="siteSwatch"
            style={{
              background: palette('paper'),
              color: palette('body'),
              borderColor: palette('line'),
            }}
          >
            <strong style={{ color: palette('ink') }}>星光下的筆記</strong>
            <p>
              把未完成的想法留給明天。　<span style={{ color: palette('accent') }}>繼續閱讀 ↗</span>
            </p>
            <small style={{ color: palette('muted') }}>
              背景與文字對比　{'　'}
              {[
                ['內文', 'body'],
                ['連結', 'accent'],
                ['次要文字', 'muted'],
              ]
                .map(([label, key]) => {
                  const n = contrast(palette('paper'), palette(key))
                  return tr(label) + ' ' + n.toFixed(2) + (n < 4.5 ? tr('（偏低）') : '')
                })
                .join('　')}
            </small>
          </section>
        </>
      )}
      {doc.path === presentation ? (
        <PresentationForm
          v={v}
          change={change}
          edit={(bundle) => {
            edit({ ...v, ...bundle })
            setReview('')
          }}
        />
      ) : (
        <div className={color ? 'siteColors' : 'siteInputs'}>
          {fields
            .filter((f) => !color || f.key.startsWith(mode + '-'))
            .map((f) => (
              <Fragment key={f.key}>
                {doc.path === siteConfig && f.key === 'homeTitle' && <h4>{tr('首頁')}</h4>}
                {doc.path === siteConfig && f.key === 'feedTitle' && <h4>RSS / Atom</h4>}
                {doc.path === siteConfig && f.key === 'titles.articles' && <h4>{tr('頁面標題')}</h4>}
                {doc.path === siteConfig && f.key === 'language' ? (
                  <label key={f.key}>
                    {tr(f.label)}
                    <select value={v.language} onChange={(e) => change('language', e.target.value)}>
                      <option value="zh-TW">繁體中文（台灣）</option>
                      <option value="en">English</option>
                    </select>
                  </label>
                ) : doc.path === siteConfig && f.key === 'feedLanguage' ? (
                  <FeedLanguage
                    key={f.key}
                    inherit
                    initial={original[f.key]}
                    value={v[f.key]}
                    change={(code) => change(f.key, code)}
                  />
                ) : doc.path === services && ['giscus.lang', 'giscus.mapping'].includes(f.key) ? (
                  <label>
                    {tr(f.label)}
                    <select
                      data-service={f.key}
                      aria-invalid={invalid === f.key}
                      value={v[f.key]}
                      onChange={(e) => change(f.key, e.target.value)}
                    >
                      {(f.key === 'giscus.lang'
                        ? ['auto', 'zh-TW', 'en']
                        : ['pathname', 'url', 'title']
                      ).map((key) => (
                        <option key={key} value={key}>
                          {key}
                        </option>
                      ))}
                    </select>
                  </label>
                ) : f.key === 'language' && (doc.path === rss || doc.path === atom) ? (
                  <FeedLanguage
                    key={f.key}
                    initial={original[f.key]}
                    value={v[f.key]}
                    change={(code) => change(f.key, code)}
                  />
                ) : f.kind === 'flag' ? (
                  <label key={f.key} className="row">
                    <input
                      type="checkbox"
                      checked={v[f.key] === '1'}
                      onChange={(e) => change(f.key, e.target.checked ? '1' : '0')}
                    />
                    {tr(f.label)}
                  </label>
                ) : f.reset !== undefined ? (
                  <div key={f.key} className={v[f.key] !== original[f.key] ? 'touched' : ''}>
                    <div className="row">
                      <label className="grow" htmlFor={'intro-' + f.key}>
                        {tr(f.label)}
                      </label>
                      <button type="button" disabled={!v[f.key]} onClick={() => change(f.key, '')}>
                        清空
                      </button>
                      <button
                        type="button"
                        disabled={v[f.key] === f.reset}
                        onClick={() => change(f.key, f.reset!)}
                      >
                        還原預設
                      </button>
                    </div>
                    <input
                      id={'intro-' + f.key}
                      type="text"
                      style={{ width: '100%' }}
                      maxLength={500}
                      value={v[f.key]}
                      placeholder="留空即可隱藏"
                      onChange={(e) => change(f.key, e.target.value)}
                    />
                  </div>
                ) : color ? (
                  <div
                    key={f.key}
                    className={'colorPair ' + (v[f.key] !== original[f.key] ? 'touched' : '')}
                  >
                    <div className="row">
                      <span className="grow">{tr(f.label)}</span>
                      <button
                        type="button"
                        className="resetPref"
                        aria-label={tr('還原{color}').replace('{color}', tr(f.label))}
                        title={tr('還原{color}至開啟時的色碼').replace('{color}', tr(f.label))}
                        disabled={v[f.key] === original[f.key]}
                        onClick={() => change(f.key, original[f.key])}
                      >
                        ↺
                      </button>
                    </div>
                    <input
                      type="color"
                      aria-label={tr(f.label)}
                      value={swatch(f.key)}
                      onChange={(e) => change(f.key, e.target.value)}
                    />
                    <input
                      type="text"
                      spellCheck={false}
                      aria-label={tr('{color}色碼').replace('{color}', tr(f.label))}
                      aria-invalid={swatch(f.key) !== v[f.key]}
                      value={v[f.key]}
                      onChange={(e) => change(f.key, e.target.value)}
                    />
                  </div>
                ) : (
                  <label key={f.key} className={v[f.key] !== original[f.key] ? 'touched' : ''}>
                    {tr(f.label)}
                    <input
                      data-service={doc.path === services ? f.key : undefined}
                      aria-invalid={invalid === f.key}
                      type={f.kind}
                      placeholder={f.key.startsWith('titles.') ? tr('依網站語言或原稿顯示') : undefined}
                      aria-label={tr(f.label)}
                      value={v[f.key]}
                      onChange={(e) => change(f.key, e.target.value)}
                    />
                  </label>
                )}
              </Fragment>
            ))}
        </div>
      )}
      {doc.path === services && (
        <ContributionSetup
          prefix={v.contributions.split('{theme}')[0]}
          fill={(next) => change('contributions', next + '{theme}.svg')}
        />
      )}
      {stale ? (
        <p role="alert">原始碼已變動，請關閉再重新開啟設定。</p>
      ) : (
        error && (
          <p role="alert">
            {error}{' '}
            {problem && (
              <button
                type="button"
                onClick={(e) =>
                  revealControl(
                    e.currentTarget
                      .closest('.settingsDraft')
                      ?.querySelector<HTMLElement>(
                        '[data-service="' + CSS.escape(problem.key) + '"]',
                      ) ?? null,
                  )
                }
              >
                {isEnglish() ? 'Go to ' : '前往'}
                {tr(problem.label)} →
              </button>
            )}
          </p>
        )
      )}
      {review && review === out && <Comparison before={src} after={out} />}
      <div className="row siteApply">
        <button
          disabled={!dirty}
          onClick={() => {
            edit(original)
            setReview('')
          }}
        >
          {tr('重設表單')}
        </button>
        <div className="grow" />
        <button
          disabled={!dirty || !s.editable || !!error || stale}
          className="primary"
          onClick={() => {
            if (review !== out) return setReview(out)
            s.formEdit(out)
            s.show('')
          }}
        >
          {tr(review && review === out ? '套用到未存稿' : '預覽差異')}
        </button>
      </div>
    </div>
  )
}

const groups = [
  [
    '全站',
    '保留讀者切換過的明暗模式。首頁與封面標題請到網站設定調整。',
    'brand',
    'footer',
    'theme',
    'sky',
  ],
  [
    '首頁捷徑',
    '留空即可隱藏單一入口，網址維持不變。',
    'articleLink',
    'mapLink',
    'fragmentsLink',
    'libraryLink',
  ],
  [
    '首頁資訊卡',
    '手機版的左右側欄都會排到文章上方。讀者偏好減少動態時，輪播會先暫停。',
    'sidebar',
    'statistics',
    'board',
    'shelf',
    'autoplay',
    'seconds',
  ],
  [
    '一般文章',
    '不影響詩文、小說、程式碼字型或工作室。無目錄時正文欄可再寬 50px。',
    'desktopSize',
    'mobileSize',
    'lineHeight',
    'tracking',
    'paragraphGap',
    'articleWidth',
    'contentsWidth',
  ],
]
function PresentationForm({
  v,
  change,
  edit,
}: {
  v: Record<string, string>
  change: (k: string, x: string) => void
  edit: (bundle: Record<string, string>) => void
}) {
  const [section, choose] = useState(0)
  const [heading, note, ...keys] = groups[section]
  const [mobile, phone] = useState(false)
  const safe = (key: string) => {
    const [min, max] = look[key].range!
    return Math.min(max, Math.max(min, Number(v[key]) || min))
  }
  return (
    <section className="lookEditor">
      <div className="paperChips">
        {groups.map(([name], i) => (
          <button
            type="button"
            key={tr(name)}
            data-repair={i === 2 ? 'home-cards' : undefined}
            className={i === section ? 'active' : ''}
            aria-pressed={i === section}
            onClick={() => choose(i)}
          >
            {tr(name)}
          </button>
        ))}
      </div>
      <p>{tr(note)}</p>
      {section === 3 && (
        <>
          <div className="paperChips">
            <button
              onClick={() =>
                edit({
                  desktopSize: '19',
                  mobileSize: '18',
                  lineHeight: '2',
                  tracking: '4.5',
                  paragraphGap: '1.16',
                  articleWidth: '1050',
                  contentsWidth: '285',
                })
              }
            >
              原站排版
            </button>
            <button
              onClick={() =>
                edit({
                  desktopSize: '20',
                  mobileSize: '19',
                  lineHeight: '2.1',
                  tracking: '5',
                  paragraphGap: '1.25',
                  articleWidth: '850',
                  contentsWidth: '255',
                })
              }
            >
              長文舒讀
            </button>
            <button
              onClick={() =>
                edit({
                  desktopSize: '18',
                  mobileSize: '17',
                  lineHeight: '1.85',
                  tracking: '3',
                  paragraphGap: '1',
                  articleWidth: '1160',
                  contentsWidth: '300',
                })
              }
            >
              寬幅筆記
            </button>
            <button onClick={() => phone(!mobile)}>{mobile ? '看桌面字級' : '看手機字級'}</button>
          </div>
          <div
            className="lookPreview"
            style={{
              fontSize: safe(mobile ? 'mobileSize' : 'desktopSize'),
              letterSpacing: safe('tracking') / 100 + 'em',
              lineHeight: safe('lineHeight'),
              maxWidth: mobile ? 320 : '100%',
            }}
          >
            方程式的兩邊各有一個世界。
            <div style={{ marginTop: safe('paragraphGap') + 'em' }}>
              在紙的另一面，我寫下今天的筆記。
            </div>
          </div>
        </>
      )}
      <div className="lookGrid" role="group" aria-label={tr(heading)}>
        {keys.map((k) => {
          const o = look[k]
          const disabled = (k === 'autoplay' && v.shelf === '0') || (k === 'seconds' && v.shelf === '0')
          if (o.flag)
            return (
              <label key={k} className="lookCheck">
                <input
                  type="checkbox"
                  disabled={disabled}
                  checked={v[k] === '1'}
                  onChange={(e) => change(k, e.target.checked ? '1' : '0')}
                />
                {tr(o.label)}
              </label>
            )
          return (
            <label key={k}>
              {tr(o.label)}
              {o.choices ? (
                <select
                  aria-label={tr(o.label)}
                  value={v[k]}
                  onChange={(e) => change(k, e.target.value)}
                >
                  {Object.entries(o.choices).map(([value, label]) => (
                    <option key={value} value={value}>
                      {tr(label)}
                    </option>
                  ))}
                </select>
              ) : o.range ? (
                <div className="lookRange">
                  <input
                    type="range"
                    disabled={disabled}
                    aria-label={o.label + '滑桿'}
                    min={o.range[0]}
                    max={o.range[1]}
                    step={o.range[2]}
                    value={v[k]}
                    onChange={(e) => change(k, e.target.value)}
                  />
                  <input
                    type="number"
                    disabled={disabled}
                    aria-label={tr(o.label)}
                    min={o.range[0]}
                    max={o.range[1]}
                    step={o.range[2]}
                    value={v[k]}
                    onChange={(e) => change(k, e.target.value)}
                  />
                </div>
              ) : (
                <input
                  type="text"
                  aria-label={tr(o.label)}
                  maxLength={o.max}
                  value={v[k]}
                  onChange={(e) => change(k, e.target.value)}
                />
              )}
            </label>
          )
        })}
      </div>
      {section === 3 && <small>上方只試排字級和間距。請在地端預覽查看實際欄寬與字型。</small>}
    </section>
  )
}
