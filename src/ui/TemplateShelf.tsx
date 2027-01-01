import { useState } from 'react'
import { ArrowRight, Cloud, Undo2 } from 'lucide-react'
import { same } from '../shared/state'
import { templateProblem, type Template, type TemplateChange } from '../shared/templates'
import { useStudio } from './studio'
import { RepairLink } from './RepairLink'

type Review = TemplateChange & { cancel?: boolean }
export function TemplateShelf({ saveLocal }: { saveLocal: (item: Template) => void }) {
  const s = useStudio()
  const { config, templates: current = {}, templateBase: base = {}, conflicts } = s.stateLink
  const [pick, select] = useState<Review>()
  const [checked, check] = useState(false)
  const local = s.prefs.templates.map(({ name, body }) => ({ name, body }))
  if (!config?.templates)
    return (
      <div className="row wrap">
        <small>若想在其他裝置使用，請先到「私人設定庫」啟用範本，再逐份核對。</small>
        {!window.studio.practice && (
          <RepairLink
            to={conflicts.length ? 'cloud-conflicts' : !config ? 'cloud' : 'cloud-templates'}
          />
        )}
      </div>
    )
  const repo = config.repo
  const ids = [...new Set([...Object.keys(base), ...Object.keys(current)])]
  function preview(id: string, value: Template | null, cancel = false) {
    check(false)
    select({ repo, id, value, previous: current[id] ?? null, cancel })
  }
  const disabled = !!conflicts.length || s.syncing || !s.editable
  const stale =
    !!pick &&
    (pick.repo !== repo ||
      !same(current[pick.id] ?? null, pick.previous) ||
      (pick.cancel
        ? !same(base[pick.id] ?? null, pick.value)
        : pick.value && !local.some((v) => same(v, pick.value))))
  const problem = pick?.value && templateProblem(pick.value)
  async function submit() {
    if (!pick || stale || !checked || disabled || problem) return
    try {
      const { repo, id, previous, value } = pick
      if (await s.sync({ action: 'template', repo, id, previous, value })) select(undefined)
    } catch (error) {
      s.notice(error)
    }
  }
  const changed = ids.filter((id) => !same(current[id], base[id]))
  return (
    <section className="templateShelf">
      <div className="row wrap">
        <Cloud size={16} />
        <strong className="grow">同步範本 · {Object.keys(current).length}</strong>
        <small>{changed.length ? changed.length + ' 份待送出' : repo}</small>
      </div>
      <p className="mut">
        本機修改需重新確認才會送出。收到的範本可在新增文章和 / 選單使用。移除同步版不會清掉本機原件或
        Git 歷史。
      </p>
      {conflicts.length > 0 && (
        <p role="alert">
          請先在「私人設定庫」核對衝突。 <RepairLink to="cloud-conflicts" />
        </p>
      )}
      {pick ? (
        <div className="shareReview">
          <div className="row wrap">
            <strong>
              {pick.cancel
                ? '撤銷待送出的變更'
                : !pick.value
                  ? '移除同步版'
                  : pick.previous
                    ? '更新同步版'
                    : '新增同步版'}
            </strong>
            <ArrowRight size={14} />
            <code>{pick.repo}</code>
          </div>
          {pick.previous && (
            <>
              <small>目前 · {pick.previous.name}</small>
              <pre>{pick.previous.body}</pre>
            </>
          )}
          {pick.value && (
            <>
              <small>變更後 · {pick.value.name}</small>
              <pre>{pick.value.body}</pre>
            </>
          )}
          {problem && <p role="alert">{problem}</p>}
          {stale && <p role="alert">資料已變更，請返回清單重新核對。</p>}
          <label className="row">
            <input
              type="checkbox"
              disabled={disabled || !!problem || !!stale}
              checked={checked}
              onChange={(e) => check(e.target.checked)}
            />
            {pick.cancel
              ? '確認撤銷這次排程'
              : pick.value
                ? '已核對名稱和完整正文，不含密碼、金鑰、私人資料或完整草稿。'
                : '確認從私人設定庫及其他裝置的同步清單移除這份範本。'}
          </label>
          {!pick.cancel && <small>下次同步時會提交以上變更，包含正常結束工作室時的同步。</small>}
          <div className="row wrap">
            <button onClick={() => select(undefined)}>返回清單</button>
            <button
              className="primary"
              disabled={!checked || disabled || !!problem || !!stale}
              onClick={submit}
            >
              {pick.cancel ? '確認撤銷' : '加入待同步清單'}
            </button>
          </div>
        </div>
      ) : (
        <>
          {local
            .filter((t) => !Object.values(current).some((v) => same(v, t)))
            .map((t) => {
              const matches = Object.keys(current).filter((id) => current[id].name === t.name)
              return (
                <div className="row wrap shelfLine" key={t.name}>
                  <span className="grow">{t.name}</span>
                  {matches.map((id) => (
                    <button key={id} disabled={disabled} onClick={() => preview(id, t)}>
                      更新同步版{matches.length > 1 ? ' · ' + id.slice(0, 6) : ''}
                    </button>
                  ))}
                  <button disabled={disabled} onClick={() => preview(crypto.randomUUID(), t)}>
                    {matches.length ? '另存同步版' : '分享此範本'}
                  </button>
                </div>
              )
            })}
          {ids.map((id) => {
            const t = current[id] ?? base[id]
            const pending = changed.includes(id)
            return (
              <details key={id} className="shelfLine">
                <summary>
                  {t.name}　
                  <small>
                    {!current[id] ? '待移除' : pending ? '待送出' : '已同步'} · {id.slice(0, 6)}
                  </small>
                </summary>
                <pre>{t.body}</pre>
                <div className="row wrap">
                  {current[id] && !local.some((v) => same(v, t)) && (
                    <button disabled={disabled || local.length >= 100} onClick={() => saveLocal(t)}>
                      另存本機
                    </button>
                  )}
                  {pending ? (
                    <button disabled={disabled} onClick={() => preview(id, base[id] ?? null, true)}>
                      <Undo2 />
                      撤銷待送出變更
                    </button>
                  ) : (
                    <button disabled={disabled} onClick={() => preview(id, null)}>
                      移除同步版
                    </button>
                  )}
                </div>
              </details>
            )
          })}
          {!ids.length && !local.length && <small>先在上方新增一份本機範本。</small>}
          {changed.length > 0 && (
            <button
              className="outline"
              disabled={disabled}
              onClick={() => void s.sync().catch(s.notice)}
            >
              立即同步已選項目
            </button>
          )}
        </>
      )}
    </section>
  )
}
