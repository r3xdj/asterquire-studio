import { resolveAuthor } from '../shared/author'
import { useStudio } from './studio'
import type { Appearance } from '../shared/appearance-schema'

type Identity = NonNullable<Appearance['identity']>
type Props = { data: Appearance; change: (patch: Partial<Appearance>) => void }

export function IdentityRoom({ data, change }: Props) {
  const current = data.identity ?? {}
  const { profile } = useStudio()
  const base = resolveAuthor(undefined, profile)
  const writer = resolveAuthor(current, profile)
  function update(patch: Identity) {
    const next = Object.fromEntries(
      Object.entries({ ...current, ...patch }).filter(([, value]) =>
        typeof value === 'string' ? !!value.trim() : !!value,
      ),
    )
    change({ identity: Object.keys(next).length ? next : undefined })
  }

  return (
    <section className="designPane">
      <div className="row">
        <h3 className="grow">作者與筆名</h3>
        <button type="button" disabled={!data.identity} onClick={() => change({ identity: undefined })}>
          還原署名與訂閱
        </button>
      </div>
      <div className="lookGrid">
        <label>
          文章作者
          <input
            aria-label="文章作者"
            aria-describedby="author-hint"
            maxLength={48}
            placeholder={base.author}
            value={current.author ?? ''}
            onChange={(e) => update({ author: e.target.value })}
          />
          <small id="author-hint">留空沿用 About 名稱。文章與 Atom 共用，保留客座署名。</small>
        </label>
        <label>
          文學筆名
          <input
            aria-label="文學筆名"
            aria-describedby="pen-hint"
            maxLength={36}
            placeholder={writer.author}
            value={current.penName ?? ''}
            onChange={(e) => update({ penName: e.target.value })}
          />
          <small id="pen-hint">
            留空跟隨文章作者。適用於詩、散文、小說與文庫，保留作品集自訂作者。
          </small>
        </label>
      </div>
      <div className="fontSample" aria-live="polite">
        <small>文章　{writer.author}</small>
        <strong>{writer.penName}　／　LIBRARY</strong>
      </div>
      <label>
        GitHub 個人帳號
        <input
          placeholder={base.github || 'GitHub 帳號'}
          data-repair="github-name"
          maxLength={39}
          spellCheck={false}
          value={current.github ?? ''}
          onChange={(e) => update({ github: e.target.value.replace(/^@/, '') })}
        />
        <small>
          留空沿用 About 的 GitHub 連結。圖檔來源請到「GitHub 貢獻圖」設定，社群圖示由 About
          編輯室管理。
        </small>
      </label>
      <h3>訂閱頻道</h3>
      <label>
        <input
          type="checkbox"
          checked={!!current.useBrand}
          onChange={(e) => update({ useBrand: e.target.checked })}
        />
        RSS 和 Atom 標題跟隨導覽品牌
      </label>
      <p>品牌請到「品牌、首頁與閱讀版面」修改。取消勾選後，各頻道恢復原有標題。</p>
      <label>
        共用頻道說明
        <input
          placeholder="留空沿用 RSS 說明，Atom 省略副標題"
          maxLength={240}
          value={current.feedDescription ?? ''}
          onChange={(e) => update({ feedDescription: e.target.value })}
        />
      </label>
    </section>
  )
}
