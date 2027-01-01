import { LayoutPanel, Statistics } from './WritingTools'
import { UpdatePanel } from './Updates'
import { askStudio } from './Confirm'
import { hasComposition, imeKey } from './composition'
import { transferredFiles } from './image-input'
import { dragSource, importWebDrop } from './image-drop'
import { ChapterIdeas } from './ChapterIdeas'
import { NovelSettings, type Novel } from './NovelSettings'
import { ArticleOutline } from './ArticleOutline'
import { TemplatePreview, changedWarning } from './TemplatePreview'
import { templateChanged, templateSelection } from '../shared/template-preview'
import { CoverCrop } from './CoverCrop'
import { ReviewCardFields, type Review } from './ReviewCardFields'
import { MergePanel } from './MergePanel'
import { vacant, nextNumber, type Plan } from '../shared/reservations'
import { CategoryField } from './CategoryField'
import { categoryParts, validateBranch } from '../shared/categories'
import { articleView } from '../shared/library'
import { BlockBuilder } from './BlockBuilder'
import { aliases, moduleSearch, mathTemplate } from '../shared/blocks'
import { Pictures } from './Pictures'
import { titles as siteTitles } from '../shared/site-settings'
import { Composer } from './Composer'
import { ArticlePdf } from './ArticlePdf'
import { TableForm } from './EditingForms'
import { TreePicker } from './Desk'
import { DataForm, PageForm } from './Structured'
import { moveResult, restoreCaret } from './keyboard'
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { isEnglish, tr } from './i18n'
import { usePostTags, PostTags } from './PostTags'
import { actionNames, actionIds, type ActionId } from '../shared/state'
import { X, Plus, Image, Search, Star } from 'lucide-react'
import { Comparison } from './Changes'
export { Comparison } from './Changes'
import { app, api, useStudio, labels, modes, type Sheet } from './studio'
import { Connect } from './index'
import { citation, wikiAllowed, compareChapters } from '../shared/notes'
import {
  allowedEntries,
  format,
  blockSelection,
  insertImage,
  insertModule,
  jump,
  tools,
} from './TextEditor'
import {
  article,
  articlePath,
  checkSlug,
  validate,
  publicationDate,
  noteSlug,
  pageURL,
  type Entry,
  type Opened,
  assetDir,
  categories,
  locked,
  ignoredDraftWarning,
  split,
  taipeiNow,
  updateFields,
  type Fields,
} from '../shared/model'
import type { Input, Results } from '../shared/api'
declare const __STUDIO_VERSION__: string
type Creation = Input['create']
const names: Record<Sheet, string> = {
  '': '',
  compose: '編排版面',
  fields: '編輯欄位',
  new: '新增文章',
  attributes: '文章設定',
  artwork: '作品配圖',
  tools: '插入區塊',
  block: '設定 Markdown 區塊',
  link: '引用文章',
  photo: '插入圖片',
  move: '移動與發布',
  rename: '重新命名檔案與網址',
  password: '設定閱讀密碼',
  palette: '快速操作',
  idea: '記下靈感',

  pdf: '匯出 PDF',
  table: '表格編輯器',
  credits: '關於 Asterquire Studio',
  layout: '寫作版面',
  statistics: '寫作進度',
  keys: '鍵盤操作',
  connect: '切換工作區',
  outline: '文章大綱',
  captureTemplate: '另存文章範本',
  duplicate: '複製成草稿',
  conflict: '磁碟版本不同',
  compare: '對照原稿',
}
import { isDraft } from '../shared/model'
const titleSlug = (value: string) =>
  value
    .trim()
    .replace(/[^\p{L}\p{N}\p{M}_-]+/gu, '-')
    .replace(/^[^\p{L}\p{N}]+|-+$/gu, '')
const kinds: Creation['kind'][] = ['draft', 'locked-draft', 'post', 'locked', 'private-page']
function DuplicateDraft({ doc }: { doc: Opened }) {
  const s = useStudio()
  const [source] = useState(() => ({ path: doc.path, raw: doc.raw, version: doc.version }))
  const [title, setTitle] = useState(() => String(s.fields.title || doc.title) + '（副本）')
  const [slug, setSlug] = useState(() => doc.slug + '-copy')
  const [plan, review] = useState<Results['duplicate']>()
  const [busy, wait] = useState(false)
  const [error, fail] = useState('')
  const stale = () =>
    s.current !== doc ||
    doc.path !== source.path ||
    doc.raw !== source.raw ||
    doc.version !== source.version ||
    s.conflict.has(doc.id)
  if (!s.editable || !article(doc.kind) || locked(doc.kind))
    return <p role="alert">無法建立一般草稿。</p>
  if (stale()) return <p role="alert">原稿已變更，請先核對並重新開啟。</p>
  async function submit() {
    if (busy || stale() || !title.trim() || !slug.trim()) return
    wait(true)
    fail('')
    const project = s.project
    try {
      const result = await api('duplicate', {
        patch: source,
        title,
        slug: slug.trim(),
        confirm: plan?.token,
      })
      if (s.project !== project) return
      if (!plan) {
        review(result)
        return
      }
      await s.refresh()
      if (s.project === project && s.sheet === 'duplicate' && s.current === doc)
        await s.open(result.name)
      s.notice('已建立獨立草稿 · ' + result.name)
    } catch (e) {
      review(undefined)
      fail(
        String(e instanceof Error ? e.message : e)
          .split('Error: ')
          .at(-1)!,
      )
    } finally {
      wait(false)
    }
  }
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        void submit()
      }}
    >
      <p className="mut">
        複製目前分頁的文字與單篇素材，包含未儲存內容。保留創作日期與分類，移除發布與更新時間、原網址欄位和系列篇序。全站圖片仍共用。
      </p>
      <label>
        副本標題
        <input
          id="title"
          value={title}
          required
          disabled={busy}
          onChange={(e) => {
            setTitle(e.target.value)
            review(undefined)
            fail('')
          }}
        />
      </label>
      <label>
        副本網址代稱
        <input
          value={slug}
          required
          disabled={busy}
          onChange={(e) => {
            setSlug(e.target.value)
            review(undefined)
            fail('')
          }}
        />
      </label>
      {error && <p role="alert">{error}</p>}
      {plan && (
        <>
          <p>
            {plan.name} · {plan.assets.length} 個素材
          </p>
          {plan.assets.length > 0 && (
            <details>
              <summary>核對單篇素材</summary>
              {plan.assets.map((x) => (
                <p key={x}>{x}</p>
              ))}
            </details>
          )}
          <Comparison before={split(source.raw).header} after={split(plan.raw).header} />
        </>
      )}
      <button type="submit" className="primary submit" disabled={busy || !title.trim() || !slug.trim()}>
        {plan ? '確認建立草稿副本' : '預覽草稿副本'}
      </button>
    </form>
  )
}
function ArticleForm({ fresh }: { fresh: boolean }) {
  const s = useStudio(),
    d = s.current
  const base = useRef({ project: s.project, sheet: s.sheet, doc: d, raw: d?.raw })
  const f: Fields = fresh ? {} : s.fields
  const tagState = usePostTags(f.tags)
  const reservation = fresh ? s.reservation : undefined
  const selected = fresh ? s.planRequest?.pending : undefined
  const pre = fresh ? s.template : ''
  const [selection, selectTemplate] = useState(() =>
    templateSelection(s.templates, pre.startsWith('template:') ? pre.slice(9) : ''),
  )
  const snippet = selection.name
  const preset = selection.template?.preset
  const staleTemplate = fresh && templateChanged(selection, s.templates)
  const autoLayout = useRef(!!preset)
  const previous =
    fresh && s.continueSeries
      ? s.articles
          .filter((e) => !locked(e.kind) && e.series === s.continueSeries)
          .sort(compareChapters)
          .at(-1)
      : undefined
  const [title, setTitle] = useState(String(f.title || reservation?.title || selected?.title || '')),
    [slug, setSlug] = useState(titleSlug(title)),
    [custom, auto] = useState(false)
  const [kind, choose] = useState<Creation['kind']>(kinds.find((k) => k === pre) ?? 'draft')
  const [mode, change] = useState(String(f.fragment || preset?.mode || (pre === 'poem' ? 'poem' : '')))
  const [cat, setCat] = useState(
    categories(f.categories).join(' / ') ||
      (!fresh && d?.kind === 'work' ? (f.novel ? 'Fiction' : f.fragment ? 'Fragments' : '') : '') ||
      previous?.categories.join(' / ') ||
      preset?.category || (fresh ? selected?.category : '') ||
      (pre === 'poem' ? 'Fragments' : pre === 'math' ? 'Math' : pre === 'dev' ? 'Dev' : ''),
  )
  const [cover, picture] = useState(String(f.cover || '')),
    [preview, show] = useState(''),
    [file, setFile] = useState<File>()
  const pick = useRef<HTMLInputElement>(null)
  const [busy, wait] = useState(false),
    [error, fail] = useState('')
  const [series, setSeries] = useState(
    String(f.series || (fresh && s.continueSeries) || previous?.series || ''),
  )
  const [order, rank] = useState(
    String(
      f.order ??
        reservation?.order ??
        (previous
          ? Math.max(
              0,
              ...s.articles
                .filter((x) => !locked(x.kind) && x.series === previous.series)
                .map((x) => x.order ?? 0),
            ) + 1
          : ''),
    ),
  )
  const [plans, setPlans] = useState<Plan[]>([])
  useEffect(() => {
    let live = true
    if (s.sheet !== 'artwork')
      void api('shelf', null)
        .then((data) => {
          if (live) setPlans(data.plans)
        })
        .catch(s.notice)
    return () => {
      live = false
    }
  }, [s.entries])
  const seriesMembers = (name: string) => s.articles.filter((a) => !locked(a.kind) && a.series === name)
  const slots = (name: string) => plans.find((p) => p.name === name)?.slots || []
  const available = vacant(slots(series.trim()), seriesMembers(series.trim()))
  const occupied =
    series.trim() &&
    order !== '' &&
    s.articles.find(
      (e) =>
        !locked(e.kind) &&
        (fresh || e.id !== d?.id) &&
        e.series === series.trim() &&
        e.order === Number(order),
    )
  const templates = Boolean(s.project?.schema.includes('作品心得'))
  const work = f.work as Review | undefined
  const [review, setReview] = useState<Review>(work ?? { title: '' })
  const [written, setWritten] = useState(String(f.writtenAt ?? ''))
  const [links, setLinks] = useState(Object.entries(work?.links || {}))
  const [workMode, showWork] = useState(!!work)
  const artOnly = s.sheet === 'artwork'
  const [ratio, crop] = useState('')
  const [framing, frame] = useState(false)
  const [original, remember] = useState<{ file?: File; cover: string }>()
  const [decoding, checking] = useState(false)
  const last = useRef(0)
  const exclusive = !fresh && d?.kind === 'work'
  const standalone = (fresh ? kind : d?.kind) === 'private-page'
  const parts = categoryParts(cat)
  const fragment = !standalone && parts[0] === 'Fragments'
  const extended = Boolean(s.project?.schema.includes('小說'))
  const [pin, setPin] = useState(f.pinned === true)
  const [book, setBook] = useState<Novel>((f.novel as Novel) || { status: 'complete' })
  const showTags = tagState.visible && !exclusive && !standalone && !locked(fresh ? kind : d!.kind)
  const fiction = extended && !standalone && parts[0] === 'Fiction' && !locked(fresh ? kind : d!.kind)
  const literary = fragment && (mode === 'poem' || mode === 'essay')
  const priorCat = useRef(fragment || fiction ? '' : cat)
  const reviewKind = fragment ? parts[1] || '' : ''
  function selectReview(key: string) {
    if (!fragment) priorCat.current = cat
    setCat('Fragments / ' + key)
    change('essay')
  }
  function layout(next: string) {
    if (next && !fragment) {
      if (!fiction) priorCat.current = cat
      setCat('Fragments')
    }
    if (!next && (fragment || fiction)) {
      setCat(priorCat.current)
      showWork(false)
    }
    change(next)
  }
  const notes: Record<string, string> = {
    poem: '長詩在首頁自動翻頁。用空行分節，可搭配直式圖片，文末依網站設定署名。',
    essay: '首頁顯示短摘，全文保留段落和署名。可搭配作品圖片或心得卡。',
    carousel: '每一頁用一個 > 引用區塊，區塊間留空行。可先寫一段引言。',
    photo: '在正文插入照片，再寫下當時的片段。封面與內文圖片分開設定。',
    postcard: '適合一兩句話或短篇笑話。網站會加上明信片郵戳。',
  }
  async function dropCover(data: DataTransfer) {
    if (!s.editable || busy || locked(fresh ? kind : d!.kind)) return
    const files = transferredFiles(data)
    const source = dragSource(data, files, true)
    if (!source) return attachOne(files)
    const id = ++last.current
    const active = () =>
      id === last.current &&
      !!pick.current?.isConnected &&
      s.editable &&
      s.project === base.current.project &&
      s.sheet === base.current.sheet
    checking(true)
    fail('')
    try {
      const pic = await importWebDrop(source, '本篇配圖，儲存文章設定時才寫入', active)
      if (pic && 'url' in pic) {
        frame(false)
        remember(undefined)
        setFile(undefined)
        picture(pic.url)
      } else if (pic) await attach(pic)
    } catch (error) {
      if (active()) fail((error as Error).message)
    } finally {
      if (active()) checking(false)
    }
  }
  function attachOne(files: File[]) {
    if (files.length > 1) {
      ++last.current
      checking(false)
      fail('配圖一次只能選一張，已保留原本配圖')
    } else if (files.length) void attach(files[0])
  }
  async function attach(pic: File) {
    if (!pic || locked(fresh ? kind : d!.kind)) return
    const id = ++last.current
    checking(true)
    fail('')
    try {
      if (
        !(pic.type
          ? /^image\/(png|jpeg|webp|gif)$/.test(pic.type)
          : /\.(png|webp|gif|jpe?g)$/i.test(pic.name)) ||
        pic.size > 24 * 1024 * 1024
      )
        throw Error()
      const img = await createImageBitmap(pic)
      img.close()
      if (id === last.current) {
        frame(false)
        remember(undefined)
        setFile(pic)
        picture('')
      }
    } catch {
      if (id === last.current) fail('圖片解碼失敗或超過 24 MB，已保留原本配圖')
    } finally {
      if (id === last.current) checking(false)
    }
  }
  useEffect(() => {
    if (file) {
      const url = URL.createObjectURL(file)
      show(url)
      return () => URL.revokeObjectURL(url)
    }
    if (!cover || ((fresh || !d) && !cover.startsWith('/img/')) || /^(?:https?:)?\/\//.test(cover)) {
      show('')
      return
    }
    let live = true
    void api('image', {
      path: fresh ? '' : d?.path || '',
      name: cover.replace(/^\/img\//, ''),
      global: cover.startsWith('/img/'),
    })
      .then((src) => {
        if (live) show(src)
      })
      .catch(() => {
        if (live) show('')
      })
    return () => {
      live = false
    }
  }, [file, cover])
  useEffect(() => {
    const paste = (e: ClipboardEvent) => {
      const files = transferredFiles(e.clipboardData)
      if (files.length) {
        e.preventDefault()
        attachOne(files)
      }
    }
    document.addEventListener('paste', paste)
    return () => document.removeEventListener('paste', paste)
  }, [kind])
  const [library, expand] = useState(false)
  async function save(form: HTMLFormElement, chapter = 0, protection = '') {
    if (busy || decoding || framing) return
    const active = () =>
      form.isConnected &&
      s.sheet === base.current.sheet &&
      s.project === base.current.project &&
      (fresh || (s.current === base.current.doc && s.current?.raw === base.current.raw))
    const check = () => {
      if (!active()) throw Error('原稿已變更，請重新開啟設定')
    }

    wait(true)
    fail('')
    try {
      check()
      const input = new FormData(form),
        val = (key: string) => String(input.get(key) || '').trim()
      if (artOnly) {
        const url = file ? (await s.images([file], false, true, active))[0] : cover.trim()
        if (/^data:/i.test(url)) throw Error('請選擇檔案或填入圖片路徑')
        check()
        s.attrs({ cover: url || undefined })
        return
      }
      if (/^data:/i.test(cover.trim())) throw Error('請選擇檔案或填入圖片路徑')

      const cats = categoryParts(cat)
      if (fresh || JSON.stringify(categories(f.categories)) !== JSON.stringify(cats))
        validateBranch(cats, others)
      if (occupied && (fresh || series !== f.series || Number(order) !== f.order))
        throw Error('該篇序已有人使用，請改用其他數字或從星圖與系列重新排序')
      if (
        !cats.length &&
        (fresh || categories(f.categories).length > 0) &&
        (fresh ? kind : d?.kind) !== 'private-page'
      )
        throw Error('請選擇或新建分類')
      if (mode && cats[0] !== 'Fragments') throw Error('碎片的第一層分類需為 Fragments')

      const fields: Fields = { title: title.trim(), categories: cats }
      if (showTags && tagState.dirty) {
        if (tagState.values.some((t) => t.length > 32)) throw Error('每個文章標籤最多 32 字元')
        fields.tags = tagState.values.length ? tagState.values : undefined
      }
      if (extended && !standalone) {
        if (pin !== (f.pinned === true)) fields.pinned = pin || undefined
        if (fiction) {
          const next = book.status === 'serial' ? book.next?.trim() : ''
          const novel = {
            status: book.status,
            ...(next ? { next } : {}),
            ...(book.scenes?.length ? { scenes: book.scenes } : {}),
          }
          if (JSON.stringify(novel) !== JSON.stringify(f.novel)) fields.novel = novel
        } else if (f.novel) fields.novel = undefined
      }
      if (exclusive && !categories(f.categories).length) delete fields.categories
      if (!fresh && title === f.title) delete fields.title
      if (!fresh && JSON.stringify(categories(f.categories)) === JSON.stringify(cats))
        delete fields.categories
      for (const [key, v] of Object.entries({
        description: val('description'),
        cover,
        fragment: mode,
        writtenAt: val('writtenAt'),
        series: series.trim(),
        order: series.trim() && order !== '' ? Number(order) : undefined,
        date: val('date'),
        message: val('message'),
      })) {
        if (!input.has(key) && !['cover', 'fragment', 'order', 'series'].includes(key)) continue
        if (typeof f[key] === 'string' && typeof v === 'string' && v === f[key].trim()) continue
        if (v === f[key] || v === String(f[key] ?? '')) continue
        if (v !== undefined && v !== '') fields[key] = v
        else if (!fresh) fields[key] = undefined
      }
      if (fields.date) publicationDate(String(fields.date))
      if (workMode && !standalone) {
        if (!fragment && (!work || categories(f.categories)[0] === 'Fragments'))
          throw Error('選擇碎片分類才會顯示心得卡。若只想寫一般文章，請先取消作品心得。')
        const normalized = links.map(([label, url]) => [label.trim(), url.trim()])
        if (
          normalized.some(([name, url]) => !name || !url || name === '__proto__') ||
          new Set(normalized.map(([k]) => k)).size !== links.length
        )
          throw Error('請填妥連結並避免重複名稱和保留字')
        if (!val('work')) throw Error('請填入作品名稱')
        if (normalized.some(([, link]) => !/^https?:\/\//i.test(link) || !URL.canParse(link)))
          throw Error('作品連結需使用 http 或 https')
        const label = templates ? val('workLabel') : work?.label
        if (
          !work ||
          review.title !== work.title ||
          review.creator !== work.creator ||
          (label || '') !== (work.label || '') ||
          JSON.stringify(links) !== JSON.stringify(Object.entries(work.links || {}))
        ) {
          fields.work = {
            title: val('work'),
            ...(templates && (label || work?.label) ? { label: label || undefined } : {}),
            ...(val('creator') ? { creator: val('creator') } : {}),
            ...(normalized.length || work?.links ? { links: Object.fromEntries(normalized) } : {}),
          }
        }
      } else if (work && !standalone) fields.work = undefined
      if (fresh) {
        const body = fiction
          ? book.status === 'serial'
            ? '## 第一章\n\n'
            : ''
          : pre === 'math'
            ? mathTemplate(s.modules)
            : pre === 'dev'
              ? '## 前言\n\n## 實作\n\n'
              : ''
        const artwork = file ? await s.imageBytes(file) : undefined
        check()
        if (templateChanged(selection, s.templates)) throw Error(changedWarning())
        await s.create({
          slug: slug.trim() || titleSlug(title),
          kind,
          fields,
          body: selection.template?.body ?? body,
          artwork,
          password: input.has('password') ? String(input.get('password')) : undefined,
        })
      } else {
        validate(d!.path, d!.kind, updateFields(d!.raw, fields))
        if (file) fields.cover = (await s.images([file], false, true, active))[0]
        check()
        s.attrs(fields)
        if (d && protection === 'password') s.show('password')
        if (d && protection === 'changeLock')
          s.show(
            'move',
            locked(d.kind)
              ? isDraft(d.kind)
                ? 'draft'
                : 'post'
              : isDraft(d.kind)
                ? 'locked-draft'
                : 'locked',
          )
        if (chapter && fiction && d) {
          s.writingFocus = false
          s.showPreview = true
          s.preview.mode = '全文'
          s.preview.chapter = chapter
          if (d.kind === 'draft' || d.unpublished) s.preview.draft = true
          if (s.preview.busy) s.schedule()
          else void s.runPreview().catch(s.notice)
          s.update()
        }
      }
    } catch (e) {
      fail((e as Error).message.split('Error: ').at(-1)!)
      requestAnimationFrame(() =>
        form.querySelector('[role="alert"]')?.scrollIntoView({ block: 'center' }),
      )
    } finally {
      wait(false)
    }
  }
  const createLabel = isDraft(kind)
    ? isEnglish()
      ? 'Create draft'
      : '建立草稿'
    : kind === 'private-page'
      ? isEnglish()
        ? 'Create protected page'
        : '建立私人頁面'
      : isEnglish()
        ? 'Create article'
        : '建立文章'
  const creationHint = isDraft(kind)
    ? '草稿不會隨部署上線，寫好後可在編輯器發布。'
    : locked(kind)
      ? '推送並部署後才會上線，讀者需要密碼才能閱讀。'
      : '推送並部署後才會上線，屆時讀者可直接閱讀。'
  const submitButton = (
    <button
      type="submit"
      className="primary submit"
      disabled={!s.editable || busy || decoding || framing || staleTemplate}
    >
      {fresh ? createLabel : '套用至編輯器'}
    </button>
  )
  const others = s.articles
    .filter((t) => fresh || d?.id !== t.id)
    .map((e) =>
      articleView(
        e,
        s.tabs.find((t) => t.id === e.id),
      ),
    )
  return (
    <form
      className={artOnly ? undefined : 'documentSettings'}
      onSubmit={(e) => {
        e.preventDefault()
        const submitter = (e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null
        void save(
          e.currentTarget,
          submitter?.name === 'tryChapter' ? Number(submitter.value) : 0,
          submitter?.name,
        )
      }}
    >
      {!artOnly && (
        <>
          <div className="docJump">
            <div role="group" aria-label="跳到文章設定區段">
              {[
                ['基本', '#title'],
                ...(!exclusive ? [['分類', '#category']] : []),
                ...(fiction
                  ? [['光景', '.fictionPrefs select']]
                  : !standalone
                    ? [['心得', '.workChoices input']]
                    : []),
                ...(!locked(fresh ? kind : d!.kind) ? [['配圖', '.artPanel button']] : []),
                ['系列', '[data-article-series]'],
              ].map(([label, selector]) => (
                <button
                  key={label}
                  type="button"
                  onClick={(e) => {
                    const field = e.currentTarget.form?.querySelector<HTMLElement>(selector)
                    if (!field) return
                    field.focus({ preventScroll: true })
                    const section = field.closest('.workChoices,.artPanel,.categoryField,.duo') || field
                    section.scrollIntoView({ block: selector === '#title' ? 'center' : 'start' })
                  }}
                >
                  {tr(label)}
                </button>
              ))}
            </div>
            {submitButton}
          </div>
          {!fresh && (
            <small className="mut">套用後按 Ctrl+S 儲存至本機，推送並部署後才會更新網站。</small>
          )}
          {reservation && (
            <p className="mut">
              從預訂第 {reservation.order}{' '}
              篇建立草稿。發布同系列、同篇序後，目錄將自動改用正式文章標題與網址。
            </p>
          )}
          {fresh && (snippet || s.templates.length > 0) && (
            <label>
              正文範本
              <select
                data-repair="template-picker"
                disabled={busy}
                value={snippet}
                onChange={(e) => {
                  const picked = templateSelection(s.templates, e.target.value)
                  const next = picked.template?.preset
                  selectTemplate(picked)
                  const unchanged =
                    autoLayout.current && cat === preset?.category && mode === preset?.mode
                  autoLayout.current = false
                  if (((!cat.trim() && !mode) || unchanged) && kind !== 'private-page') {
                    setCat(next?.category || '')
                    change(next?.mode || '')
                    autoLayout.current = !!next
                  }
                }}
              >
                <option value="">預設正文</option>
                {staleTemplate && !s.templates.some(t => t.name === snippet) && (
                  <option value={snippet} disabled>{snippet}</option>
                )}
                {s.templates.map((t) => (
                  <option key={t.name} value={t.name}>{t.name}</option>
                ))}
              </select>
            </label>
          )}
          {fresh && snippet && <TemplatePreview key={snippet} template={selection.template} changed={staleTemplate} />}
          {fresh && preset && !staleTemplate && kind !== 'private-page' && (
            <div className="row wrap">
              <small className="grow">
                範本預設 · {preset.category} · {tr(modes[preset.mode] || '一般文章')}
              </small>
              {(cat !== preset.category || mode !== preset.mode) && (
                <button
                  type="button"
                  onClick={() => {
                    setCat(preset.category)
                    change(preset.mode)
                  }}
                >
                  套用範本分類與顯示模式
                </button>
              )}
            </div>
          )}
          {!standalone && (
            <>
              <div className="layoutTabs" role="group" aria-label="文章形式">
                <button type="button" aria-pressed={!fragment && !fiction} onClick={() => layout('')}>
                  {tr('一般文章')}
                </button>
                <button
                  type="button"
                  aria-pressed={fragment}
                  onClick={() => {
                    if (!fragment) layout('postcard')
                  }}
                >
                  碎片 · Fragments
                </button>
                {extended && !locked(fresh ? kind : d!.kind) && (
                  <button
                    type="button"
                    aria-pressed={fiction}
                    onClick={() => {
                      if (!fiction && !fragment) priorCat.current = cat
                      if (!fiction) setCat('Fiction')
                      change('')
                      showWork(false)
                    }}
                  >
                    {tr('小說')}
                  </button>
                )}
              </div>
              {fragment && (
                <>
                  <label htmlFor="mode">碎片版型</label>
                  <select id="mode" value={mode} onChange={(e) => change(e.target.value)}>
                    <option value="">自動依內容顯示</option>
                    {Object.entries(modes).map(([k, v]) => (
                      <option key={k} value={k}>
                        {tr(v)}
                      </option>
                    ))}
                  </select>
                </>
              )}
              {fragment && (
                <div className="fragmentHint">
                  <b>{tr(modes[mode] || '自動版型')}</b>
                  <span>{tr(notes[mode] || '依篇幅和引用區塊決定首頁呈現方式。')}</span>
                </div>
              )}
            </>
          )}
          <label htmlFor="title">{tr('標題')}</label>
          <input
            required
            id="title"
            value={title}
            onChange={(e) => {
              setTitle(e.target.value)
              if (!custom) setSlug(titleSlug(e.target.value))
            }}
          />
          {fresh && (
            <>
              <label htmlFor="slug">網址 Slug · 預設採用標題</label>
              <input
                id="slug"
                placeholder="留空時沿用標題"
                value={slug}
                onChange={(e) => {
                  auto(!!e.target.value.trim())
                  setSlug(e.target.value)
                }}
              />
              <label htmlFor="kind">建立類型（僅寫入本機）</label>
              <select
                id="kind"
                disabled={!!selected}
                aria-describedby="creationHint"
                value={kind === 'locked-draft' ? 'draft' : kind === 'locked' ? 'post' : kind}
                onChange={(e) => {
                  const value = e.target.value as Creation['kind']
                  choose(
                    locked(kind) && value === 'draft'
                      ? 'locked-draft'
                      : locked(kind) && value === 'post'
                        ? 'locked'
                        : value,
                  )
                  if (value === 'private-page') {
                    change('')
                    showWork(false)
                    setCat('')
                  }
                }}
              >
                {kinds
                  .filter((k) => k !== 'locked' && k !== 'locked-draft' && (!selected || k === 'draft'))
                  .map((k) => (
                    <option value={k} key={k}>
                      {k === 'draft' && isEnglish() ? 'Draft' : tr(labels[k])}
                    </option>
                  ))}
              </select>
              <small id="creationHint" className="mut" role="status">
                {tr(creationHint)}
              </small>
            </>
          )}
          {!exclusive && (
            <CategoryField
              required={!standalone && (fresh || categories(f.categories).length > 0)}
              value={cat}
              onChange={(v) => {
                fail('')
                setCat(v)
                if (categoryParts(v)[0] === 'Fiction' && extended) showWork(false)
                if (categoryParts(v)[0] !== 'Fragments' && mode) change('')
              }}
              entries={fresh ? others : [...others, d!]}
            />
          )}
          {showTags && <PostTags state={tagState} />}
          {extended && !exclusive && !standalone && (
            <label className="row pinChoice">
              <input type="checkbox" checked={pin} onChange={(e) => setPin(e.target.checked)} />
              {isDraft(fresh ? kind : d!.kind) ? '發布後釘選至首頁與文章庫' : '釘選至首頁與文章庫'}
            </label>
          )}
          {fresh && ['draft', 'post', 'locked', 'locked-draft'].includes(kind) && (
            <label className="row lockChoice">
              <input
                type="checkbox"
                checked={locked(kind)}
                onChange={(e) => {
                  const value = e.target.checked
                    ? isDraft(kind)
                      ? 'locked-draft'
                      : 'locked'
                    : isDraft(kind)
                      ? 'draft'
                      : 'post'
                  choose(value)
                  if (locked(value)) {
                    ++last.current
                    checking(false)
                    frame(false)
                    remember(undefined)
                    setFile(undefined)
                    picture('')
                    expand(false)
                  }
                }}
              />
              設定閱讀密碼 {isDraft(kind) ? '· 發布時保留上鎖' : ''}
            </label>
          )}
          {fresh && locked(kind) && (
            <>
              {' '}
              <label htmlFor="readingPassword">{tr('閱讀密碼')}</label>
              <input
                id="readingPassword"
                type="password"
                name="password"
                required
                autoComplete="new-password"
              />
              <label htmlFor="readerHint">讀者提示（選填）</label>
              <input id="readerHint" name="message" />
            </>
          )}
          {!standalone && fiction && (
            <>
              <NovelSettings
                cover={preview}
                title={title}
                book={book}
                change={setBook}
                raw={fresh ? undefined : d?.raw}
              />
              {!fresh && d && (
                <ChapterIdeas
                  docId={d.id}
                  onTease={(next) => setBook({ ...book, status: 'serial', next })}
                />
              )}
            </>
          )}
          {!standalone && !fiction && (
            <section className="workChoices">
              <label className="row">
                <input
                  type="checkbox"
                  checked={workMode}
                  onChange={(e) => {
                    const enabled = e.target.checked
                    if (enabled && !workMode && (!fragment || !reviewKind) && !exclusive) {
                      selectReview(templates ? 'Other' : 'Reading')
                    }
                    showWork(enabled)
                  }}
                />
                作品心得 · 聽歌、電影、閱讀{templates ? '、網路文章、影片與其他' : ''}
              </label>
              {workMode && (
                <ReviewCardFields
                  templates={templates}
                  kind={reviewKind}
                  select={selectReview}
                  path={fragment ? cat + ' · ' + (modes[mode] || '自動版型') : ''}
                  review={review}
                  change={setReview}
                  links={links}
                  setLinks={setLinks}
                  preview={preview}
                  pick={() => pick.current?.click()}
                  locked={locked(fresh ? kind : d!.kind)}
                />
              )}
            </section>
          )}
          {!fresh && d && ['post', 'locked'].includes(d.kind) ? (
            <>
              <label>發布時間 · 台北時間</label>
              <p>{String(f.date || '尚未設定')} · 請用「移動或改名」調整，跨月時素材會一起搬移。</p>
            </>
          ) : (
            !exclusive &&
            (!isDraft(fresh ? kind : d?.kind) || !!f.date) && (
              <>
                <label>發布時間 · 台北時間</label>
                <input name="date" defaultValue={String(f.date || taipeiNow())} />
              </>
            )
          )}
          {!fresh && d?.kind !== 'private-page' && (
            <small className="stampNote">
              最後更新　{d?.updated || '尚無紀錄'}　·　儲存修改時自動記錄台北時間
            </small>
          )}
          {literary && (
            <>
              <label htmlFor="writtenAt">寫作日期 · 署名 {s.identity.penName}</label>
              <input
                id="writtenAt"
                name="writtenAt"
                value={written}
                onChange={(e) => setWritten(e.target.value)}
                placeholder="2025-03-22"
              />
            </>
          )}
          {!fresh && d && ['draft', 'post', 'locked', 'locked-draft'].includes(d.kind) && (
            <div className="row wrap lockChoice">
              <b>閱讀保護</b>
              <span className="grow">{locked(d.kind) ? '已上鎖' : '未上鎖'}</span>
              {locked(d.kind) && (
                <button type="submit" name="password">
                  修改密碼
                </button>
              )}
              <button type="submit" name="changeLock">
                {locked(d.kind) ? '解除上鎖' : '設定閱讀密碼'}
              </button>
            </div>
          )}
          {!fresh && locked(d!.kind) && (
            <>
              <label htmlFor="readerHint">讀者提示</label>
              <input id="readerHint" name="message" defaultValue={String(f.message || '')} />
            </>
          )}
        </>
      )}
      {!locked(fresh ? kind : d!.kind) && (
        <section
          className="artPanel"
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault()
            void dropCover(e.dataTransfer)
          }}
        >
          <div className="row">
            <strong className="grow">
              {artOnly ? String(f.title) : workMode ? '作品封面' : literary ? '作品配圖' : '封面'}
            </strong>
            <button type="button" onClick={() => pick.current?.click()}>
              從電腦選圖
            </button>
            {(file || cover || decoding) && (
              <button
                type="button"
                onClick={() => {
                  ++last.current
                  checking(false)
                  fail('')
                  picture('')
                  frame(false)
                  remember(undefined)
                  setFile(undefined)
                }}
              >
                移除配圖
              </button>
            )}
          </div>
          <input
            hidden
            ref={pick}
            type="file"
            accept="image/*"
            onChange={(e) => {
              void attach(e.target.files![0])
              e.target.value = ''
            }}
          />
          {preview && framing ? (
            <CoverCrop
              source={preview}
              ratio={mode === 'essay' ? ratio || 'cardRatio' : mode === 'poem' ? '3:4' : '16:9'}
              cancel={() => frame(false)}
              done={(newFile) => {
                ++last.current
                if (!original) remember({ file, cover })
                frame(false)
                checking(false)
                picture('')
                setFile(newFile)
                fail('')
              }}
            />
          ) : (
            <>
              {preview && (
                <div className="row wrap">
                  <button type="button" disabled={busy || decoding} onClick={() => frame(true)}>
                    調整焦點與裁切
                  </button>
                  {original && (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          ++last.current
                          checking(false)
                          picture(original.cover)
                          setFile(original.file)
                          remember(undefined)
                        }}
                      >
                        還原原圖
                      </button>
                      <small>已選取裁切副本，尚未寫入。</small>
                    </>
                  )}
                </div>
              )}
              {mode === 'essay' && preview && (
                <div className="row wrap">
                  {[
                    ['', '原圖'],
                    ['cardRatio', '首頁卡片'],
                    ['fullRatio', '全文預覽'],
                    ['narrowRatio', '窄版'],
                  ].map(([name, text]) => (
                    <button
                      type="button"
                      key={name}
                      aria-pressed={ratio === name}
                      className={ratio === name ? 'active' : ''}
                      onClick={() => crop(name)}
                    >
                      {text}
                    </button>
                  ))}
                </div>
              )}
              <div
                className={'artDrop ' + (mode === 'essay' ? ratio : '')}
                onClick={() => pick.current?.click()}
              >
                {preview ? (
                  <img alt="配圖" src={preview} />
                ) : (
                  <span>{decoding ? '正在準備配圖…' : '拖入本機或網頁圖片，或按 Ctrl+V 貼上'}</span>
                )}
              </div>
              {mode === 'poem' && preview && (
                <small>配圖置於詩作側邊，窄版時移至上方。使用本機預覽查看排版。</small>
              )}
            </>
          )}
          {cover && !preview && !file && <small>尚無本機預覽，請核對圖片路徑或外部網址。</small>}
          <div className="row">
            <input
              name="cover"
              value={cover}
              placeholder="單篇檔名或 /img/全站素材"
              onChange={(e) => {
                ++last.current
                checking(false)
                fail('')
                frame(false)
                remember(undefined)
                setFile(undefined)
                picture(e.target.value)
              }}
            />
            {
              <button type="button" onClick={() => expand(!library)}>
                {tr('素材庫')}
              </button>
            }
          </div>
          {library && (
            <Pictures
              cover
              fresh={fresh}
              pick={(name) => {
                ++last.current
                checking(false)
                fail('')
                picture(name)
                frame(false)
                remember(undefined)
                setFile(undefined)
                expand(false)
              }}
            />
          )}
        </section>
      )}
      {!artOnly && (
        <>
          <label>摘要</label>
          <textarea name="description" rows={2} defaultValue={String(f.description || '')} />
          <div className="duo">
            <div>
              <label>系列</label>
              <input
                value={series}
                data-article-series=""
                aria-label="系列名稱"
                list="series"
                placeholder="可留空"
                onChange={(e) => {
                  const value = e.target.value
                  setSeries(value)
                  rank(
                    !value.trim()
                      ? ''
                      : String(nextNumber(seriesMembers(value.trim()), slots(value.trim()))),
                  )
                }}
              />
              <datalist id="series">
                {[
                  ...new Set([
                    ...s.articles
                      .filter((a) => !locked(a.kind))
                      .map((a) => a.series)
                      .filter(Boolean),
                    ...plans.filter((p) => p.slots.length).map((p) => p.name),
                  ]),
                ].map((name) => (
                  <option key={name}>{name}</option>
                ))}
              </datalist>
            </div>
            <div>
              <label>篇序</label>
              <input
                aria-label="篇序"
                disabled={!series.trim()}
                placeholder={series.trim() ? undefined : '先填系列名稱'}
                type="number"
                min="0"
                value={order}
                onChange={(e) => rank(e.target.value)}
              />
              {occupied && <small role="status">同篇序 · {occupied.title}</small>}
            </div>
          </div>
          {!!available.length && !locked(fresh ? kind : d!.kind) && (
            <div className="row wrap" role="group" aria-label="選用預訂篇次">
              <small>選用預訂篇次</small>
              {available.map((slot) => (
                <button
                  key={slot.order}
                  type="button"
                  className={String(slot.order) === order ? 'active' : ''}
                  onClick={() => {
                    rank(String(slot.order))
                    if (fresh && !title.trim()) {
                      setTitle(slot.title)
                      if (!custom) setSlug(titleSlug(slot.title))
                    }
                  }}
                >
                  第 {slot.order} 篇 · {slot.title}
                </button>
              ))}
            </div>
          )}
        </>
      )}
      {error && <p role="alert">{error}</p>}
      {artOnly && submitButton}
    </form>
  )
}

function NotePicker({ doc, query, close }: { doc: Entry; query: string; close: () => void }) {
  const s = useStudio()
  const [target] = useState(() => blockSelection())
  const [alias, name] = useState(() => (target?.text.includes('\n') ? '' : target?.text || ''))
  const [sections, set] = useState<Results['audit']['sections']>({})
  const [chapter, pick] = useState<Record<string, string>>({})
  const readable = wikiAllowed(doc)
  const [loading, wait] = useState(true)
  useEffect(() => {
    let live = true
    void api('audit', null)
      .then((a) => {
        if (live) set(a.sections)
      })
      .catch(s.notice)
      .finally(() => {
        if (live) wait(false)
      })
    return () => {
      live = false
    }
  }, [])
  const [chosen, setChosen] = useState('')
  const pool = allowedEntries(doc, s.entries).filter((x) =>
    [x.title, noteSlug(x), ...(sections[x.path] || []).flatMap((u) => [u.text, u.id])]
      .join(' ')
      .toLowerCase()
      .includes(query.toLowerCase()),
  )
  return (
    <>
      <div className="row">
        <TreePicker
          entries={pool}
          id="link"
          label="依分類或日期選擇文章"
          choose={(d) => setChosen(d.id)}
        />
        {chosen && <button onClick={() => setChosen('')}>顯示全部</button>}
      </div>
      <label className="citationName">
        顯示文字
        <input
          placeholder="選填，預設使用標題或章節名稱"
          value={alias}
          onChange={(e) => name(e.target.value)}
        />
      </label>
      <small>
        {loading ? '正在讀取章節…' : '依磁碟版本選擇標題或定理。重複的數學標籤請用 Markdown 連結。'}
      </small>
      <div className="results noteResults">
        {pool
          .filter((x) => !chosen || chosen === x.id)
          .map((x) => {
            const choices = sections[x.path] || []
            const selected = choices.find((u) => u.id === chapter[x.path])
            const available = readable && (!selected || !!selected.key)
            function add(style: 'wiki' | 'embed' | 'markdown') {
              try {
                const text = citation(x, selected, alias, style)
                if (s.current !== doc || !target?.replace(text))
                  throw Error('原稿已變更，請重新選取插入位置')
                close()
              } catch (e) {
                s.notice(e)
              }
            }
            return (
              <div className="entry" key={x.id}>
                <button
                  className="grow"
                  title={available ? '插入文章引用' : '插入 Markdown 連結'}
                  onClick={() => add(available ? 'wiki' : 'markdown')}
                >
                  {x.title}
                  <small>{noteSlug(x)}</small>
                </button>
                {!!choices.length && (
                  <select
                    aria-label={'引用章節 ' + x.title}
                    value={selected?.id || ''}
                    onChange={(e) => pick({ ...chapter, [x.path]: e.target.value })}
                  >
                    <option value="">整篇</option>
                    {choices.map((item) => (
                      <option key={item.id + '-' + item.line} value={item.id}>
                        {item.type === 'heading' ? 'H' + item.level : '區塊'} · {item.text}（第{' '}
                        {item.line} 行）
                      </option>
                    ))}
                  </select>
                )}
                <div className="row">
                  {available && (
                    <>
                      <button onClick={() => add('wiki')}>引用</button>
                      <button onClick={() => add('embed')}>嵌入</button>
                    </>
                  )}
                  <button onClick={() => add('markdown')}>Markdown</button>
                </div>
              </div>
            )
          })}
        {!pool.length && !loading && <p>沒有符合的可引用文章。</p>}
      </div>
    </>
  )
}
function Conflict({ d, close }: { d: Opened; close: () => void }) {
  const s = useStudio()
  const [disk, load] = useState<Opened>()
  const missing = !s.entries.some((e) => e.path === d.path)
  useEffect(() => {
    if (!missing) void api('read', d.path).then(load).catch(s.notice)
  }, [d.path, missing])
  async function resolve(raw: string, both = false) {
    const question = both
      ? '將編輯版保存到本機版本紀錄，再讀取磁碟版？不會寫入合併結果。'
      : raw === disk?.raw
        ? '捨棄編輯中的版本，讀取磁碟內容？'
        : '保留為未存稿？按 Ctrl+S 可寫入。繼續修改後會恢復已啟用的定時儲存。'
    if (!(await askStudio(question, 'merge'))) return
    const edited = d.raw
    if (both) await api('keepCopy', { path: d.path, raw: edited })
    const latest = await api('read', d.path)
    if (latest.version !== disk?.version || latest.id !== d.id || s.current !== d || d.raw !== edited) {
      if (
        await askStudio(
          '原稿再次變動。要重新讀取磁碟版並重設合併預覽嗎？取消可保留目前畫面，以便先複製手動修改。',
          'merge',
        )
      )
        load(latest)
      return
    }
    Object.assign(d, latest, { raw })
    s.holdAutowrite(d.id)
    s.conflict.delete(d.id)
    s.base.set(d.id, latest.raw)
    s.raw = true
    await s.flush()
    s.schedule()
    close()
    if (both) s.notice('編輯版已保留在「版本紀錄 → 本機副本」')
  }
  if (missing)
    return (
      <>
        <p>原本的檔案已不在磁碟上。復原會重新建立 {d.path}，不會覆蓋同名檔案。</p>
        <button
          disabled={!s.pending.includes(d)}
          onClick={async () => {
            if (!(await askStudio('用目前編輯的內容重新建立原稿？', 'restore'))) return
            await s.flush()
            const file = await api('recoverBuffer', d.path)
            s.conflict.delete(d.id)
            s.base.delete(d.id)
            Object.assign(d, file)
            s.base.set(file.id, file.raw)
            s.focus = file.id
            await s.refresh()
            close()
          }}
        >
          重新建立遺失的原稿
        </button>
      </>
    )
  if (!disk) return <p>正在讀取磁碟…</p>
  return <MergePanel key={disk.version} doc={d} disk={disk} resolve={resolve} />
}
export function Sheets() {
  const s = useStudio(),
    d = s.current
  const ref = useRef<HTMLDialogElement>(null)
  const [q, set] = useState(''),
    [kind, choose] = useState<Creation['kind']>(
      s.publishingAs ??
        (isDraft(d?.kind) && s.sheet !== 'rename'
          ? d?.kind === 'locked-draft'
            ? 'locked'
            : 'post'
          : (d?.kind as Creation['kind']) || 'draft'),
    ),
    [slug, name] = useState(d?.slug || '')
  const [impact, plan] = useState<Results['impact']>()
  const [impactError, setImpactError] = useState('')
  function readImpact() {
    if (!d) return
    setImpactError('')
    void api('impact', d.path)
      .then(plan)
      .catch((e) => setImpactError(e.message))
  }
  const [date, time] = useState(() =>
    (s.sheet === 'move' || s.sheet === 'rename') && !isDraft(d?.kind)
      ? String(s.fields.date || d?.date || taipeiNow())
      : taipeiNow(),
  )
  useLayoutEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    const first = dialog.querySelector<HTMLElement>(
      '[data-result-search],#title,input[name="title"],#workspace',
    )
    first?.focus()
    // Run before React removes the dialog so native focus restoration can
    // return to the original button or the active CodeMirror selection.
    return () => {
      dialog.close()
      queueMicrotask(restoreCaret)
    }
  }, [])
  useEffect(() => {
    if (s.sheet === 'move' || s.sheet === 'rename') readImpact()
  }, [])
  const rename = s.sheet === 'rename'
  const changedName = (rename || s.sheet === 'move') && !!d && slug !== d.slug
  const allowExit = () => askStudio('新名稱尚未套用。放棄後會保留原檔名和網址。', 'cancelRename', slug)
  const close = async () => {
    if (!changedName || (await allowExit())) s.show('')
  }
  const match = (x: string) => x.toLowerCase().includes(q.toLowerCase())
  const search = (
    <div className="row">
      <Search />
      <input
        data-result-search
        className="grow"
        aria-keyshortcuts="ArrowUp ArrowDown Enter"
        aria-label="搜尋"
        placeholder="輸入關鍵字…"
        value={q}
        onChange={(e) => set(e.target.value)}
      />
    </div>
  )
  const commands: Record<ActionId, () => void> = {
    home: () => s.go('home'),
    library: () => s.go('list'),
    drafts: () => s.go('list', 'draft'),
    locked: () => {
      if (!d || !['draft', 'post', 'locked', 'locked-draft', 'private-page'].includes(d.kind))
        return s.notice('請先開啟文章或草稿')
      s.go('edit')
      if (locked(d.kind)) s.show('password')
      else s.show('move', isDraft(d.kind) ? 'locked-draft' : 'locked')
    },
    batch: () => s.go('list', 'all', true),
    media: () => s.go('assets'),
    collections: () => s.go('collections'),
    series: () => s.go('series'),
    history: () => s.go('history'),
    review: () => s.go('check'),
    about: () => s.open('source/about/index.md'),
    games: () => s.go('pages', 'independent'),
    categories: () => s.go('categories'),
    cloud: () => s.go('settings', 'cloud'),
    back: () => s.back(),
    create: () => s.newDoc(),
    poem: () => s.newDoc('poem'),
    sticky: () => void s.stickies(),
    idea: () => s.show('idea'),
    board: () => s.go('board'),
    search: () => s.go('search'),
    pages: () => s.go('pages'),
    website: () => s.go('website'),
    settings: () => s.go('settings'),
    source: () => s.go('files'),
    git: () => s.go('git'),
    keys: () => s.show('keys'),
    credits: () => s.show('credits'),
  }
  const favorite = (id: ActionId) => !!s.prefs.actions?.includes(id)
  const cmds = actionIds.slice().sort((a, b) => Number(favorite(b)) - Number(favorite(a)))
  function toggle(id: ActionId) {
    s.prefs.actions = actionIds.filter((key) => (key === id ? !favorite(key) : favorite(key)))
    s.persist()
  }
  let content: ReactNode
  switch (s.sheet) {
    case 'pdf':
      content = <ArticlePdf doc={d!} />
      break
    case 'table':
      content = <TableForm />
      break

    case 'compose':
      content = <Composer doc={d!} />
      break
    case 'fields':
      content = d!.kind === 'data' ? <DataForm entry={d!} /> : <PageForm entry={d!} />
      break
    case 'new':
    case 'artwork':
    case 'attributes':
      content = <ArticleForm fresh={s.sheet === 'new'} />
      break
    case 'connect':
      content = <Connect />
      break
    case 'palette':
      content = (
        <>
          {search}
          <div className="results">
            {cmds
              .filter((id) => match(actionNames[id]) || match(tr(actionNames[id])))
              .map((id) => (
                <div key={id} className="row paletteItem">
                  <button className="grow" onClick={commands[id]}>
                    {tr(actionNames[id])}
                  </button>
                  <button
                    className="starAction"
                    aria-pressed={favorite(id)}
                    aria-label={'常用指令 · ' + actionNames[id]}
                    title={favorite(id) ? '取消常用' : '加入常用'}
                    onClick={() => toggle(id)}
                  >
                    <Star size={15} fill={favorite(id) ? 'currentColor' : 'none'} />
                  </button>
                </div>
              ))}
            {s.entries
              .filter((x) => match(x.title + ' ' + x.path))
              .slice(0, 60)
              .map((x) => (
                <button key={x.id} onClick={() => s.open(x.path)}>
                  {x.title}
                  <small>{x.path}</small>
                </button>
              ))}
          </div>
        </>
      )
      break
    case 'block':
      content = <BlockBuilder initial={s.blockMode} close={close} />
      break
    case 'tools':
      content = (
        <>
          {search}
          <div className="grid results">
            {(
              [
                ['code', '程式語言與檔名', 'code prism'],
                ['container', '定理與提示設定', 'container module 自訂區塊'],
                ['diagram', '交換圖', 'tikzcd'],
                ['iframe', '嵌入 iframe', 'iframe embed'],
              ] as const
            )
              .filter(([, title, term]) => match(title + ' ' + term+' '+tr(title)))
              .map(([key, title]) => (
                <button key={key} className="card" onClick={() => s.block(key)}>
                  {tr(title)}
                </button>
              ))}
            {Object.keys(tools)
              .filter((k) => match([k, tr(k), aliases[k]].join(' ')))
              .map((k) => (
                <button
                  className="card"
                  key={k}
                  onClick={() => {
                    close()
                    format(k)
                  }}
                >
                  {tr(k)}
                </button>
              ))}
            {s.modules
              .filter((m) => match(moduleSearch(m)))
              .map((m) => (
                <button
                  className="card"
                  key={'module-' + m.id}
                  onClick={() => {
                    close()
                    insertModule(m)
                  }}
                  style={{ overflowWrap: 'anywhere' }}
                >
                  {m.name} <small>::: {m.command}</small>
                </button>
              ))}
            <button onClick={() => s.show('photo')}>
              <Image />
              圖片
            </button>
          </div>
        </>
      )
      break
    case 'photo':
      content = (
        <Pictures
          pick={(url, alt) => {
            close()
            insertImage(url, alt)
          }}
        />
      )
      break
    case 'link':
      content = (
        <>
          {search}
          <NotePicker query={q} doc={d!} close={close} />
        </>
      )
      break
    case 'credits':
      content = (
        <div className="studioCredits">
          <div className="welcome">
            <img src="./asterquire.png" alt="" width="82" height="82" />
            <div>
              <strong>Asterquire Studio</strong>
              <small>v{__STUDIO_VERSION__}</small>
            </div>
          </div>
          <p>讓每篇筆記、每首詩、每則故事，都成為你星圖上的一點光。</p>
          <dl>
            <dt>企劃與產品設計</dt>
            <dd>
              r3xdj　與 OpenAI Codex
            </dd>
            <dt>協作開發</dt>
            <dd>
              OpenAI Codex<small>介面與圖示設計、程式實作、測試與文件</small>
            </dd>
          </dl>
          <UpdatePanel />
        </div>
      )
      break
    case 'layout':
      content = <LayoutPanel />
      break
    case 'statistics':
      content = d && <Statistics doc={d} />
      break
    case 'keys':
      content = (
        <>
          {[
            ['F6 / Shift F6', '切換工作區域／反向切換'],
            ['Esc 再按 Tab', '從原稿移至下一個控制項'],
            ['↑ ↓ / Enter', '選擇搜尋結果／執行'],
            ['Ctrl K / P', '快速操作與檔案'],
            ['Ctrl N / W', '新增文章／關閉分頁'],
            ['Ctrl Shift T', '重新開啟關閉的分頁'],
            ['Ctrl ,', '寫作版面與配色'],
            ['Ctrl Alt G', '跳至行號或百分比'],
            ['Ctrl Tab / Ctrl Shift Tab', '切換文件'],
            ['Ctrl Shift F', '全文搜尋'],
            ['Ctrl Shift L', '記下靈感'],
            ['Ctrl Shift J', '便利貼'],
            ['Ctrl S', '寫入本機'],
            ['Ctrl Shift S', '儲存全部'],
            ['Ctrl Z / Y / Shift Z', '復原與重做'],
            ['Ctrl B / I', '粗體與斜體'],
            ['Ctrl F / Ctrl H', '尋找／取代'],
            ['F2 / Del', '文章與素材改名／回收'],
            ['Ctrl ＋ 點擊', '開啟連結／定位圖片'],
            ['Ctrl /', '插入區塊'],
            ['Ctrl V', '貼上文字或圖片'],
            ['Ctrl Shift B', '切換側邊欄'],
            ['Ctrl + / − / 0', '放大、縮小、還原工作室'],
            ['Ctrl Shift E', '切換預覽欄'],
            ['Ctrl Shift Enter', '專注寫作／還原版面'],
            ['Ctrl Shift H', '歷程'],
            ['/　@', '插入工具與引用'],
          ].map(([k, v]) => (
            <p className="row" key={k}>
              <span className="grow">{tr(v)}</span>
              <kbd className="key">{k}</kbd>
            </p>
          ))}
        </>
      )
      break
    case 'duplicate':
      content = d && <DuplicateDraft doc={d} />
      break
    case 'outline':
    case 'captureTemplate':
      content = d && <ArticleOutline doc={d} capture={s.sheet === 'captureTemplate'} />
      break
    case 'idea':
      content = (
        <form
          onSubmit={(e) => {
            e.preventDefault()
            const f = new FormData(e.currentTarget)
            const title =
              String(f.get('title')).trim() ||
              Array.from(String(f.get('notes')).trim().split('\n')[0])
                .slice(0, 40)
                .join('')
            if (!title) {
              s.notice('寫下題目或備忘即可記錄靈感')
              return
            }
            s.addPlan({
              id: crypto.randomUUID(),
              title,
              notes: String(f.get('notes')),
              localOnly: f.has('localOnly') || undefined,
              target: 0,
              date: String(f.get('date')),
              stage: 0,
            })
          }}
        >
          <label>題目</label>
          <input autoFocus name="title" placeholder="可留白，使用備忘的第一行" />
          <label>備忘</label>
          <textarea
            name="notes"
            rows={6}
            placeholder="Ctrl + Enter 快速記錄"
            onKeyDown={(e) => {
              if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && !imeKey(e.nativeEvent)) {
                e.preventDefault()
                e.currentTarget.form?.requestSubmit()
              }
            }}
          />
          <label className="row">
            <input type="checkbox" name="localOnly" />
            只留本機，不加入完整看板同步
          </label>
          {s.stateLink.config?.board && (
            <small>完整看板已開啟。未勾選時，靈感題目與備忘會同步到私人設定庫。</small>
          )}
          <label>預定日期</label>
          <input name="date" type="date" />
          <button className="primary submit">加入靈感</button>
        </form>
      )
      break
    case 'password':
      content = (
        <form
          onSubmit={async (e) => {
            e.preventDefault()
            const input = new FormData(e.currentTarget)
            const password = String(input.get('password'))
            if (password !== input.get('repeat')) return s.notice('兩次密碼不同')
            await api('password', { patch: d!, password })
            s.base.set(d!.id, d!.raw)
            await s.refresh()
            await s.flush()
            close()
            s.notice('原稿與閱讀密碼已一起寫入')
          }}
        >
          <p>{tr('只需輸入新的閱讀密碼，無須舊密碼或系統密碼。確認後會一起儲存原稿和密碼表。')}</p>
          <input
            name="password"
            type="password"
            autoComplete="new-password"
            placeholder="新閱讀密碼"
            required
          />
          <input
            name="repeat"
            type="password"
            autoComplete="new-password"
            placeholder="再輸入一次"
            required
          />
          <button className="primary submit">確認更新</button>
        </form>
      )
      break
    case 'rename':
    case 'move': {
      let dest = '',
        validation = ''
      try {
        dest = articlePath(kind, slug, date, s.fields)
      } catch (err) {
        validation = (err as Error).message
      }
      const unchanged = rename && !changedName
      let suggestion = validation ? titleSlug(slug) : ''
      if (suggestion) {
        try {
          checkSlug(suggestion)
        } catch {
          suggestion = ''
        }
      }
      const samePath = dest === d?.path
      const canMove =
        !unchanged &&
        !!impact &&
        !!dest &&
        (!samePath || (s.sheet !== 'rename' && !isDraft(kind) && kind !== 'work' && d?.date !== date))
      content = (
        <form
          onSubmit={(e) => {
            e.preventDefault()
            if (!impact || !canMove) return
            const form = new FormData(e.currentTarget),
              password = String(form.get('newPassword') || '')
            if (password !== String(form.get('repeatPassword') || '')) return s.notice('兩次密碼不同')
            void s
              .move(kind, slug, date, impact.fingerprint, password, form.has('disclose'))
              .catch(s.notice)
          }}
        >
          {rename && (
            <div className="row wrap">
              <span className="chip">{tr(labels[kind])}</span>
              <span className="grow">《{String(s.fields.title || d!.title)}》</span>
              <button
                type="button"
                onClick={async () => {
                  if (changedName && !(await allowExit())) return
                  s.show('attributes')
                  requestAnimationFrame(() =>
                    document.querySelector<HTMLInputElement>('dialog #title')?.select(),
                  )
                }}
              >
                只改顯示標題
              </button>
            </div>
          )}
          {!rename && (
            <>
              <label htmlFor="moveKind">目標狀態</label>
              <select
                id="moveKind"
                value={kind}
                onChange={(e) => choose(e.target.value as Creation['kind'])}
              >
                {[...kinds, ...(locked(d!.kind) ? [] : ['work' as const])]
                  .filter((k) => d?.kind !== 'work' || k === 'post' || k === 'work' || k === 'draft')
                  .filter(
                    (k) =>
                      k !== 'private-page' &&
                      (!locked(d!.kind) ||
                        locked(k) ||
                        k === 'post' ||
                        (d!.kind === 'locked-draft' && k === 'draft')),
                  )
                  .map((k) => (
                    <option key={k} value={k}>
                      {k === 'draft' && isEnglish() ? 'Draft' : tr(labels[k])}
                    </option>
                  ))}
              </select>
            </>
          )}
          {!rename && kind === 'work' && (
            <p>
              保留原稿、收錄關係和素材。獨立網址將下架，只能透過已收錄的可見文集閱讀。書目草稿或隱藏中的篇目不會發表。
            </p>
          )}
          {kind === 'post' && d?.kind === 'work' && (
            <p>
              保留原有收錄，另開獨立文章頁，加入首頁與搜尋。分類為{' '}
              {d.categories.join(' / ') || (s.fields.novel ? 'Fiction' : 'Fragments')}。
            </p>
          )}
          <label htmlFor="moveSlug">{kind === 'work' ? '作品代號（僅供識別）' : '文章網址'}</label>
          <input
            id="moveSlug"
            value={slug}
            onChange={(e) => name(e.target.value)}
            aria-invalid={!unchanged && !!validation}
            aria-describedby="moveHint"
          />
          <div id="moveHint">
            {unchanged ? (
              <small>{tr('改名不會更改顯示標題。新名稱可用中英文字、數字、底線或連字號。')}</small>
            ) : validation ? (
              <p role="alert">{tr(validation)}</p>
            ) : null}
            {suggestion && suggestion !== slug && (
              <button type="button" className="outline" onClick={() => name(suggestion)}>
                {tr('使用建議名稱')} · {suggestion}
              </button>
            )}
          </div>
          {!rename && !isDraft(kind) && kind !== 'work' && (
            <>
              <label htmlFor="moveDate">發布時間 · 台北時間</label>
              <div className="row wrap">
                <input
                  id="moveDate"
                  className="grow"
                  value={date}
                  onChange={(e) => time(e.target.value)}
                  placeholder="YYYY-MM-DD HH:mm:ss"
                />
                <input
                  type="date"
                  aria-label="選取發布日期"
                  value={date.slice(0, 10)}
                  onChange={(e) => {
                    if (e.target.value) time(e.target.value + date.slice(10))
                  }}
                />
                <button type="button" onClick={() => time(taipeiNow())}>
                  現在
                </button>
              </div>
              <small>會依日期排序，未來日期不會延後部署。創作日期不變。</small>
            </>
          )}
          <p className="mut">{d?.path}</p>
          {!unchanged && !validation && (
            <p>→ {samePath ? '原路徑，僅調整發布時間並儲存未存稿' : dest}</p>
          )}
          {d?.kind === kind &&
            !isDraft(kind) &&
            (s.fields.draft === true || s.fields.published === false) &&
            (locked(kind) && !s.project?.respectsLockedDrafts ? <p role="alert">{ignoredDraftWarning}</p> : <p>原稿的隱藏標記會保留。</p>)}
          {locked(kind) && locked(d!.kind) && (
            <p>
              沿用原本的閱讀密碼。
              {kind === 'locked-draft' ? '草稿不會出現在正式網站。' : '發布後讀者需輸入密碼。'}
            </p>
          )}
          {locked(kind) && !locked(d!.kind) && (
            <>
              <label>
                新增閱讀密碼
                <input name="newPassword" type="password" autoComplete="new-password" required />
              </label>
              <label>
                確認密碼
                <input name="repeatPassword" type="password" autoComplete="new-password" required />
              </label>
              <p role="alert">會新增密碼鍵。既有 Git 歷史、舊部署與已公開的圖片仍可能被讀取。</p>
            </>
          )}
          {(kind === 'post' || kind === 'draft') && locked(d!.kind) && (
            <label>
              <input name="disclose" type="checkbox" required />
              {kind === 'draft'
                ? '我確認要移除閱讀密碼並保留為草稿。'
                : '我確認要移除閱讀密碼，公開全文及單篇素材。'}
            </label>
          )}
          {locked(kind) && locked(d!.kind) && slug !== d!.slug && (
            <p>將沿用閱讀密碼，密碼鍵改為 {slug}。</p>
          )}
          {!impact &&
            (impactError ? (
              <p role="alert">
                {impactError}{' '}
                <button type="button" onClick={readImpact}>
                  重新核對素材
                </button>
              </p>
            ) : (
              <p role="status">正在核對素材與引用…</p>
            ))}
          {impact && dest && !unchanged && !samePath && (
            <>
              <details>
                <summary>單篇素材 · {impact.assets.length} 個</summary>
                {impact.assets.map((f) => (
                  <p key={f}>
                    {f} → {assetDir(dest) + f.slice(assetDir(d!.path).length)}
                  </p>
                ))}
              </details>
              {impact.deps.length > 0 && (
                <p>將掃描以下引用，自動更新能確認的站內連結。請核對差異 · {impact.deps.join('、')}</p>
              )}
            </>
          )}
          {dest && !unchanged && !samePath && (
            <p className="mut">
              將一起寫入未儲存正文、移動素材及更新站內引用。舊網址不會自動轉址。請在 Git
              中一併選取新舊路徑、引用文件及必要的密碼表。
            </p>
          )}
          <button className="primary" disabled={!canMove}>
            {s.sheet === 'rename'
              ? '確認改名'
              : samePath && !isDraft(kind)
                ? '儲存發布時間'
                : kind === 'work' && d?.kind !== 'work'
                  ? '改為作品集限定'
                  : kind === 'post' && d?.kind === 'work'
                    ? '確認獨立發表'
                    : '確認移動'}
          </button>
        </form>
      )
      break
    }
    case 'compare':
      content = (
        <>
          {s.base.has(d!.id) ? (
            <Comparison before={s.base.get(d!.id)!} after={d!.raw} />
          ) : (
            <p>這份復原稿沒有共同原稿，請到「檔案已變動」比對磁碟內容。</p>
          )}
          {d?.kind === 'code' && (
            <button
              disabled={!s.editable || s.conflict.has(d.id) || !s.pending.includes(d)}
              onClick={() => {
                s.formEdit(s.base.get(d.id)!)
                close()
              }}
            >
              還原到儲存版本（可復原）
            </button>
          )}
        </>
      )
      break
    case 'conflict':
      content = <Conflict d={d!} close={close} />
      break
  }
  return (
    <dialog
      aria-labelledby="studio-dialog-title"
      ref={ref}
      onKeyDown={(e) => {
        if (
          e.defaultPrevented ||
          e.ctrlKey ||
          e.metaKey ||
          e.altKey ||
          e.shiftKey ||
          imeKey(e.nativeEvent)
        )
          return
        if (moveResult(e.currentTarget, e.key)) e.preventDefault()
      }}
      onSubmitCapture={(e) => {
        if (hasComposition()) {
          e.preventDefault()
          e.stopPropagation()
        }
      }}
      onCancel={(e) => {
        if (e.target !== e.currentTarget) return
        e.preventDefault()
        if (!hasComposition()) close()
      }}
      onClick={(e) => {
        if (e.target === ref.current) close()
      }}
    >
      <section>
        <div className="row">
          <h2 className="grow" id="studio-dialog-title">
            {s.sheet === 'compose' && d && Object.hasOwn(siteTitles, d.path)
              ? tr('網站設定')
              : tr(names[s.sheet])}
          </h2>
          <button onClick={close} title="關閉" aria-label="關閉">
            <X />
          </button>
        </div>
        {content}
        {s.note && (
          <p className="mut" role="status">
            {s.note}
          </p>
        )}
      </section>
    </dialog>
  )
}
