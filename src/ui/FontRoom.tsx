import { tr } from './i18n'
import { CategoryFilter } from './CategoryFilter'
import { categoryOptions } from '../shared/library'
import { TypeRecipes } from './TypeRecipes'
import { useState } from 'react'
import { FontPicker, WebFontPanel, sampleFace } from './FontPicker'
import { itemCommands } from './design-actions'
import { useStudio } from './studio'
import { type Appearance, fontNames } from '../shared/appearance-schema'

const keys = Object.keys(fontNames) as (keyof typeof fontNames)[]
export function FontRoom({
  data,
  change,
}: {
  data: Appearance
  change: (next: Partial<Appearance>) => void
}) {
  const s = useStudio()
  const capable = s.entries.some((e) => e.path === 'src/lib/font-catalog.ts')
  const [index, pick] = useState<string>('body')
  const [sample, trial] = useState(() => tr('微光落在紙上，像一句未完成的詩。'))
  const [by, scope] = useState<'category' | 'page'>('category')
  const [target, aim] = useState('')
  const categories = categoryOptions(s.articles)
  const categoryButton = (raw: string, set: (value: string) => void, label: string) => (
    <CategoryFilter
      matches={s.articles}
      options={categories}
      label={tr(label)}
      placeholder={tr('所有分類')}
      triggerText={tr('選擇分類')}
      value={raw
        .split('/')
        .map((x) => x.trim())
        .join(' / ')}
      choose={(v) => set(v.replaceAll(' / ', '/'))}
    />
  )
  function updateTarget(target: string) {
    change({ overrides: data.overrides.map((r, n) => (n === i ? { ...r, target } : r)) })
  }
  const pages = [
    ...new Set([
      '/',
      ...data.pages.filter((p) => p.id !== 'articles').map((p) => '/' + p.id + '/'),
      ...s.entries
        .filter((e) => e.kind === 'post')
        .map((e) => '/' + e.slug + '/'),
    ]),
  ]
  const i = Number(index)
  const base = keys.find((k) => k === index)
  const rule = base ? (data.fonts[base] ?? {}) : data.overrides[i]
  const update = (v: Partial<typeof rule>) => {
    if (base) change({ fonts: { ...data.fonts, [base]: { ...rule, ...v } } })
    else change({ overrides: data.overrides.map((r, n) => (n === i ? { ...r, ...v } : r)) })
  }
  const canAdd = target.trim() && !data.overrides.some((r) => r.by === by && r.target === target.trim())
  const add = () => {
    if (!canAdd) return
    change({ overrides: [...data.overrides, { by, target: target.trim() }] })
    pick(String(data.overrides.length))
    aim('')
  }
  if (!rule) return <button onClick={() => pick('body')}>回到全站文字</button>
  return (
    <>
      <div className="paperChips">
        {keys.map((k) => (
          <button key={k} aria-pressed={base === k} onClick={() => pick(k)}>
            {tr(fontNames[k])}
          </button>
        ))}
        {data.overrides.map((r, n) => (
          <button
            key={n}
            {...itemCommands({
              renameTitle: '修改規則目標',
              rename: () => {
                pick(String(n))
                requestAnimationFrame(() =>
                  document.querySelector<HTMLInputElement>('[data-font-target]')?.select(),
                )
              },
              remove: () => {
                change({ overrides: data.overrides.filter((_, idx) => idx !== n) })
                pick('body')
              },
            })}
            aria-pressed={n === i}
            onClick={() => pick(String(n))}
          >
            {r.target}
          </button>
        ))}
      </div>
      <section className="designPane">
        <div className="row">
          <b>{base ? tr(fontNames[base]) : data.overrides[i].target}</b>
          <div className="grow" />
          <button
            onClick={() => {
              if (base) {
                const next = { ...data.fonts }
                delete next[base]
                change({ fonts: next })
              } else {
                change({ overrides: data.overrides.filter((_, n) => n !== i) })
                pick('body')
              }
            }}
          >
            {base ? '恢復繼承' : '移除規則'}
          </button>
        </div>
        {!base && (
          <div className="typeCategoryTarget">
            <input
              data-font-target="" aria-label="目前規則目標"
              value={data.overrides[i].target}
              onChange={(e) => updateTarget(e.target.value)}
            />
            {data.overrides[i].by === 'category' &&
              categoryButton(data.overrides[i].target, updateTarget, '更換規則分類')}
          </div>
        )}
        <div
          className="fontSample"
          style={{
            fontFamily: sampleFace(rule.family, data.webFonts),
            fontSize: rule.size || 20,
          }}
        >
          {sample}
          <small style={{ fontSize: rule.mobile || rule.size || 17 }}>
            Aa 0123　春夏秋冬　「寫在星光下」
          </small>
        </div>
        <input aria-label="試排文字" value={sample} onChange={(e) => trial(e.target.value)} />
        <FontPicker
          key={index}
          value={rule.family}
          google={rule.google}
          enabled={data.googleFonts !== false}
          change={(family, google) => update({ family, google })}
          files={data.webFonts}
        />
        {capable ? (
          <div className="typeDelivery">
            <label>
              <input
                type="checkbox"
                checked={data.googleFonts !== false}
                onChange={(e) => change({ googleFonts: e.target.checked ? undefined : false })}
              />
              全站載入 Google Fonts
            </label>
            <small>
              含網站原有的三套字型。關閉後保留選擇，仍可載入自訂 WOFF 直連。實際效果請看 Astro 實景。
            </small>
          </div>
        ) : (
          <small>目前網站支援原有字型。請更新 Blog 後再選用更多 Google Fonts。</small>
        )}
        <div className="lookGrid">
          {(['size', 'mobile'] as const).map((k) => (
            <label key={k}>
              {k === 'size' ? '桌面字級' : '手機字級'}（px）
              <input
                type="number"
                min={12}
                max={36}
                placeholder="繼承"
                value={rule[k] ?? ''}
                onChange={(e) => update({ [k]: e.target.value ? Number(e.target.value) : undefined })}
              />
            </label>
          ))}
        </div>
      </section>
      {capable && <TypeRecipes data={data} change={change} />}
      <WebFontPanel data={data} change={change} />
      <h4>新增例外</h4>
      <div className="row fontTargetRow">
        <select
          aria-label="規則範圍"
          value={by}
          onChange={(e) => {
            scope(e.target.value as typeof by)
            aim('')
          }}
        >
          <option value="category">分類</option>
          <option value="page">頁面路徑</option>
        </select>
        <input
          aria-label="規則目標"
          className="grow"
          list={by === 'page' ? 'fontTargets' : undefined}
          value={target}
          placeholder={by === 'page' ? '/about/' : 'Math 或 Math/Algebra'}
          onChange={(e) => aim(e.target.value)}
        />
        {by === 'category' && categoryButton(target, aim, '選擇規則分類')}
        <datalist id="fontTargets">
          {pages.map((x) => (
            <option key={x} value={x} />
          ))}
        </datalist>
        <button disabled={!canAdd} onClick={add}>
          ＋ 新增規則
        </button>
      </div>
      <small>單頁優先，其次是子分類、父分類、全站。留空的欄位沿用上一層。</small>
    </>
  )
}
