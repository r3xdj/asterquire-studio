import type { Results } from '../shared/api'
import { isEnglish } from './i18n'
const t = (zh: string, en: string) => (isEnglish() ? en : zh)
type Report = NonNullable<Results['starter']['compatibility']>
export function ThemeReview({ report, conflict }: { report: Report; conflict: boolean }) {
  const names = {
    timelineGroups: t('自訂經歷群組', 'Experience groups'),
    timelineFilters: t('經歷篩選', 'Experience filters'),
    projectIcons: t('專案圖示', 'Project icons'),
    projectArticles: t('專案文章關聯', 'Related articles'),
  }
  const warnings = {
    timeline: t(
      '檢查 timeline.yml。保留備份，選擇支援現用群組、類別與篩選的版本。',
      'Check timeline.yml. Keep a backup and choose a release supporting the current groups, categories and filters.',
    ),
    projects: t(
      '檢查 projects.yml。選擇支援現用圖示與文章關聯的版本。',
      'Review projects.yml and choose a release supporting your icons and related articles.',
    ),
    updated: t(
      '目標版本不支援現有更新日期，請核對文章與訂閱摘要。',
      'The target lacks update dates. Check article dates and feeds.',
    ),
    locked: t(
      '無法確認目標主題會排除上鎖草稿。請先將帶草稿標記的原稿移到上鎖草稿區，避免標題外露。',
      'The target may publish marked private drafts. Move them to locked drafts first to avoid exposing titles.',
    ),
    invalid: t(
      '部分原稿無法檢查。請核對連結路徑和 Markdown 標頭。',
      'Some files could not be reviewed. Check linked paths and Markdown headers.',
    ),
  }
  const c = report.count
  const surfaces = {
    site: t('全站版面', 'Site layout'),
    home: t('首頁', 'Home'),
    articles: t('文章與上鎖頁', 'Posts and locked pages'),
    about: t('關於我與個人經歷', 'About and experience'),
    library: t('文庫與作品集', 'Library and books'),
    projects: t('專案', 'Projects'),
    feed: t('訂閱與網站地圖', 'Feeds and sitemap'),
    stickies: t('便利貼', 'Sticky board'),
  }
  const blocked = conflict || report.blocked
  const fields = (title: string, keys: string[]) =>
    keys.length > 0 && (
      <p>
        {title} · {keys.join(', ')}
      </p>
    )
  return (
    <section className="starterNext">
      <strong>
        {t('主題相容性', 'Theme compatibility')} ·{' '}
        {blocked
          ? t('需要處理', 'Needs attention')
          : report.warnings.length ||
              report.lost.length ||
              report.settingsDiff.some((row) => row.types.length)
            ? t('請先核對', 'Review first')
            : t('相容於格式 1', 'Compatible with format 1')}
      </strong>
      <p>
        {t(
          '套用只更換主題核心。設定和原稿會保留，建議先另存完整網站。',
          'Only theme files are replaced. Settings and content stay in place. Back up the entire site first.',
        )}
      </p>
      {conflict && (
        <p role="alert">
          {t(
            '請先備份衝突檔案，將客製變更移出核心，還原原版本後再預覽。',
            'Back up conflicting files, preserve custom changes outside the theme core, restore the original files and review again.',
          )}
        </p>
      )}
      {report.blocked && (
        <p role="alert">
          {t(
            '先修正下列設定或內容，再預覽差異。',
            'Resolve the setting or content issues below, then review again.',
          )}
        </p>
      )}
      {report.warnings.map((key) => (
        <p key={key} role="alert">
          {warnings[key]}
        </p>
      ))}
      <p>
        {t('原稿範圍', 'Content reviewed')} · {t('文章', 'Posts')} {c.posts} · {t('作品', 'Works')}{' '}
        {c.works} · {t('上鎖', 'Locked')} {c.locked} · {t('個人經歷', 'Experience')} {c.timeline} ·{' '}
        {t('專案', 'Projects')} {c.projects}
      </p>
      {fields(
        t('套用後請優先預覽', 'Check these affected areas first'),
        report.affected.map((k) => surfaces[k]),
      )}
      {fields(
        t('新增支援', 'New support'),
        report.gained.map((k) => names[k]),
      )}
      {fields(
        t('不再支援', 'No longer supported'),
        report.lost.map((k) => names[k]),
      )}
      {report.schemaChanged && (
        <p>
          {t(
            '內容格式有差異。請在副本檢查文章頁、個人經歷及專案，再執行發布前檢查。',
            'Content formats differ. Preview articles, experience and projects on a copy and run Preflight.',
          )}
        </p>
      )}
      {report.settingsDiff.length ? (
        <details open>
          <summary>
            {t('目前設定與候選預設值', 'Current settings vs candidate defaults')} ·{' '}
            {report.settingsDiff.length}
          </summary>
          <p>
            {t(
              '只列欄位，不顯示值。僅本機有的欄位可能是自訂項目。請按需手動合併，勿整檔覆蓋。',
              'Only field names are shown. Local-only fields may be custom. Merge desired defaults individually.',
            )}
          </p>
          {report.settingsDiff.map((row) => (
            <details key={row.file} open={row.absent || row.invalid || row.types.length > 0}>
              <summary>
                {row.file} ·{' '}
                {row.newDefault
                  ? t('預設已變動', 'Defaults changed')
                  : t('本機差異', 'Local difference')}
              </summary>
              {row.absent || row.invalid ? (
                <p role="alert">
                  {t(
                    '設定缺失或格式不符。請核對這份設定。',
                    'Missing or invalid settings. Check this file first.',
                  )}
                </p>
              ) : (
                <>
                  {!row.different && <p>{t('已符合新預設。', 'Already matches the new defaults.')}</p>}
                  {fields(t('本機未設定', 'Missing locally'), row.missing)}
                  {fields(t('類型不同', 'Type mismatch'), row.types)}
                  {fields(t('值不同', 'Different values'), row.changed)}
                  {!!row.extra && (
                    <p>
                      {t('僅本機有', 'Local only')} · {row.extra}
                    </p>
                  )}
                  {row.different &&
                    !row.extra &&
                    !row.changed.length &&
                    !row.missing.length &&
                    !row.types.length && (
                      <p>
                        {t(
                          '文字、順序或格式不同，請自行核對檔案。',
                          'Text, order or formatting differs. Compare files manually.',
                        )}
                      </p>
                    )}
                </>
              )}
            </details>
          ))}
        </details>
      ) : (
        <p>{t('目前設定與候選預設值一致。', 'Current settings match the candidate defaults.')}</p>
      )}
      {report.dependencies && (
        <p>
          Node {report.node.join(' → ')} · Astro {report.astro.join(' → ')}
          <br />
          {t(
            '套用後重新安裝相依套件並在本機建置。回退只還原核心，請依還原的鎖檔重新安裝。',
            'Reinstall dependencies and build locally after applying. Rollback restores theme files only. Reinstall from the restored lockfile.',
          )}
        </p>
      )}
    </section>
  )
}
