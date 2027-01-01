import { searchOptions, selection, type Review, type SearchPage } from './site-search'
import { librarySchema, ideaSchema } from './collections'
import { backupRequest } from './profile'
import { localDraftRequest } from './local-drafts'
import { plan } from './reservations'
import { templateList, template } from './templates'
import { z } from 'zod'
import type { Entry, Opened, Asset, Patch } from './model'
import type { inspect } from '../main/workspace'

const text = z.string()
const patch = z.object({ path: text, version: text, raw: text.max(12_000_000) })
const kind = z.enum(['post', 'draft', 'locked-draft', 'locked', 'private-page', 'work'])
export const commands = {
  updates: z.enum([
    'start',
    'status',
    'check',
    'skip',
    'unskip',
    'toggle',
    'download',
    'show',
    'open',
  ]),
  quit: z.null(),
  startup: z.null(),
  setupTool: z.enum(['git', 'gh', 'node']),
  installSite: text.min(1).max(4000),
  initGit: text.min(1).max(4000),
  linuxKeyring: z.union([
    z.strictObject({ action: z.enum(['status', 'check']) }),
    z.strictObject({
      action: z.literal('choose'),
      provider: z.enum(['auto', 'kwallet6', 'gnome-libsecret']),
    }),
  ]),
  githubApp: z.strictObject({
    action: z.enum(['status', 'start', 'open', 'copy', 'install', 'poll', 'cancel', 'logout', 'cli']),
    remember: z.boolean().optional(),
  }),
  repositories: z.null(),
  appRepository: z.strictObject({
    action: z.enum(['download', 'link']),
    id: z.number().int().positive(),
    name: z
      .string()
      .regex(/^[\w-]+\/[\w.-]+$/)
      .max(150),
    confirm: z.literal(true),
    workspace: z.string().max(4000),
  }),
  rescueDrafts: z.array(patch).min(1),
  localDraft: localDraftRequest,
  starter: z.object({
    action: z.enum(['example', 'blank', 'plan', 'apply', 'rollback']),
    source: text.max(4000),
    root: text.min(1).max(4000),
    token: text.optional(),
  }),
  choose: z.null(),
  display: z.union([z.number().int(), z.enum(['in', 'out'])]).nullable(),
  recent: z.null(),
  inspect: text.min(1),
  fonts: z.null(),
  writeFont: z
    .string()
    .min(44)
    .max(16777216)
    .regex(/^[a-zA-Z0-9+/]+=*$/),
  readFont: z.string().regex(/^studio-[a-f0-9]{24}\.woff2?$/),
  environment: z.null(),
  attach: z.object({ root: text, trust: z.boolean() }),
  plan: z.object({ route: text, type: z.enum(['folder', 'zip']) }),
  apply: text,
  playGame: z.object({ route: text, camera: z.boolean() }),
  playback: z.enum(['status', 'stop']),
  newPage: z.object({
    route: text,
    title: text.min(1),
    navVersion: text.optional(),
    noindex: z.boolean().optional(),
    wide: z.boolean().optional(),
  }),
  index: z.null(),
  rebuild: z.object({ confirm: z.string().optional() }),
  shelf: z.null(),
  catalogue: z.null(),
  bindBooks: z.object({ data: librarySchema, rev: text.nullable() }),
  ideas: z.object({ docId: z.uuid(), plans: z.array(ideaSchema).optional() }),
  inspectArticle: patch,
  exportArticle: z.object({
    patch,
    starts: z.array(z.number().int().nonnegative()).min(1),
    paper: z.enum(['A4', 'A5', 'Letter']),
    size: z.number().int().min(9).max(16),
    title: z.boolean(),
    numbers: z.boolean(),
    math: z.boolean(),
    remote: z.boolean(),
    footer: z.boolean(),
    disclose: z.boolean(),
  }),
  exportBook: z.object({ id: text, rev: text.nullable(), format: z.enum(['pdf', 'epub']) }),
  reserve: z.object({ plan, fingerprint: text, install: z.boolean(), confirm: text.optional() }),
  read: text,
  cancelText: z.null(),
  findText: z.strictObject({ root: text, options: searchOptions, patches: z.array(patch) }),
  previewText: selection,
  applyText: z.uuid(),
  undoText: z.uuid(),
  search: z.object({ query: text, articles: z.boolean(), patches: z.array(patch) }),
  sourceSearch: z.object({ query: text, patches: z.array(patch) }),
  diagnose: z.array(patch),
  cancelDiagnostics: z.null(),
  moduleScan: z.object({ raw: text.max(8_388_608), version: text }),
  moduleApply: z.object({
    raw: text.max(8_388_608),
    version: text,
    token: text.regex(/^[\da-f]{64}$/),
  }),
  save: z.array(patch).min(1),
  autosave: z.array(patch),
  backup: z.array(patch.extend({ original: text.max(12000000).optional() })),
  create: z.object({
    kind,
    edition: z
      .object({ id: text, section: z.number().int().nonnegative(), rev: text.nullable() })
      .optional(),
    slug: text,
    fields: z.record(text, z.unknown()),
    body: text,
    artwork: z.instanceof(Uint8Array).optional(),
    password: text.optional(),
  }),
  impact: text,
  batch: z.object({
    operation: z.enum(['categories', 'trash', 'series']),
    paths: z.array(text).min(1).max(1000),
    values: text.max(1024),
    detach: z.array(text).max(1000).optional(),
    start: z.number().int().nonnegative().max(1000000),
    confirm: text.optional(),
  }),
  move: z.object({
    patch,
    kind,
    slug: text,
    date: text,
    fingerprint: text.min(1),
    password: text.optional(),
    disclose: z.boolean(),
  }),
  stickyLock: z.object({ patch, id: text, password: text.min(1) }),
  stickyUnlock: z.object({ patch, boardVersion: text }),
  password: z.object({ patch, password: text }),
  media: z.object({
    path: text,
    global: z.boolean(),
    name: text.min(1),
    rename: text.optional(),
    directory: text.optional(),
    trash: z.boolean().optional(),
    keep: z.boolean().optional(),
    confirm: text.min(1).optional(),
  }),
  assetFolders: z.object({ path: text, global: z.boolean(), create: text.optional() }),
  assets: z.object({ path: text, global: z.boolean() }),
  remoteImage: z.string().max(8192),
  image: z.object({ path: text, name: text, global: z.boolean(), thumbnail: z.boolean().optional() }),
  upload: z.object({
    directory: text.optional(),
    path: text,
    global: z.boolean(),
    cover: z.boolean(),
    files: z.array(z.instanceof(Uint8Array)).min(1).max(32),
    owner: text.optional(),
  }),
  profileBackup: backupRequest,
  history: z.null(),
  retention: z.strictObject({
    confirm: z
      .string()
      .regex(/^[0-9a-f]{64}$/)
      .optional(),
  }),
  keepCopy: z.object({ path: text, raw: text.max(12000000) }),
  draftCopy: z.object({ id: text, path: text, slug: text, confirm: text.optional() }),
  duplicate: z.object({ patch, title: text.trim().min(1), slug: text, confirm: text.optional() }),
  recoverBuffer: text,
  restore: text,
  previous: z.object({ id: text, path: text }),
  stateSync: z.discriminatedUnion('action', [
    z.object({
      action: z.literal('pair'),
      config: z.object({
        repo: text.regex(/^[\w-]+\/[\w.-]+$/),
        settings: z.boolean(),
        plans: z.boolean(),
        board: z.boolean().optional(),
        layout: z.boolean().optional(),
        typography: z.boolean().optional(),
        paper: z.boolean().optional(),
        presets: z.boolean().optional(),
        pins: z.boolean(),
        templates: z.boolean().optional(),
        actions: z.boolean().optional(),
        auto: z.boolean(),
      }),
    }),
    z.object({ action: z.literal('disable') }),
    z.strictObject({
      action: z.literal('template'),
      repo: text,
      id: z.uuid(),
      previous: template.nullable(),
      value: template.nullable(),
    }),
    z.object({
      action: z.literal('run'),
      choices: z.record(text, z.enum(['local', 'remote', 'both'])).optional(),
      review: text.optional(),
    }),
  ]),
  preferences: z.record(text, z.unknown()),
  reader: z.discriminatedUnion('action', [
    z.object({ action: z.enum(['open', 'sync']), url: z.string().min(1).max(8192) }),
    z.object({ action: z.literal('close') }),
    z.object({ action: z.literal('suspend') }),
  ]),
  siteAction: z.enum(['theme', 'setup']),
  preview: z.object({ patches: z.array(patch), draft: z.boolean(), writing: z.boolean() }),
  designPreview: z.object({ patches: z.array(patch) }),
  designStop: z.null(),
  stop: z.null(),
  linkTargets: z.boolean(),
  checkLink: z.string().regex(/^[a-f0-9]{64}$/),
  cancelLinks: z.null(),
  publicationPlan: z.null(),
  audit: z.literal('publication').nullable(),
  headings: text.max(12_000_000),
  editorSections: z.object({ raw: text.max(12_000_000), series: text }),
  sections: text,
  check: z.null(),
  exportTemplates: templateList,
  incoming: z.null(),
  sourceScope: z.discriminatedUnion('action', [
    z.object({ action: z.literal('review') }),
    z.object({
      action: z.literal('save'),
      expected: text,
      scope: z.strictObject({ drafts: z.boolean(), locked: z.boolean(), receive: z.boolean() }),
    }),
    z.object({ action: z.literal('include'), expected: text, files: z.array(text).min(1) }),
  ]),
  commitScope: z.object({ files: z.array(text).min(1) }),
  stickyResolution: z.object({
    compare: z.object({ key: text, token: text }).optional(),
    choices: z.record(z.string(), z.enum(['local', 'remote', 'both'])),
    token: text.optional(),
  }),
  gitAccess: z.null(),
  documentGit: z.strictObject({
    root: text.min(1).max(4000),
    path: text.min(1).max(4000),
    version: text.regex(/^[a-f0-9]{64}$/),
    source: z
      .strictObject({
        remote: text.min(1).max(8192),
        tip: text.regex(/^(?:[a-f0-9]{40}|[a-f0-9]{64})?$/),
      })
      .optional(),
  }),
  useGhHelper: z.strictObject({ root: text.min(1).max(4000), expected: text.regex(/^[a-f0-9]{64}$/) }),
  remoteReview: z.null(),
  guidedReview: z.null(),
  remotePatch: z.object({ tip: text, path: text }),
  monitor: z.null(),
  trackedDeployment: z.strictObject({ root: text.min(1).max(4000) }),
  browse: z.string().min(1).max(8192),
  openReport: z.union([
    z.object({
      sha: text.regex(/^[a-f0-9]{40}$/),
      source: z.enum(['actions', 'pages']),
      id: z.number().int().positive(),
    }),
    z.strictObject({
      sha: text.regex(/^[a-f0-9]{40}$/),
      repo: text.min(1).max(256),
      source: z.enum(['commit', 'site']),
    }),
  ]),
  groups: z.null(),
  pushReview: z.object({
    head: text.regex(/^(?:[0-9a-f]{40}|[0-9a-f]{64})$/),
    expectedAccess: text.regex(/^[a-f0-9]{64}$/),
  }),
  rewritePlan: z.null(),
  rewrite: z.object({
    expectedReview: text.optional(),
    expectedAccess: text.regex(/^[a-f0-9]{64}$/),
    head: text.regex(/^[0-9a-f]{40,64}$/),
    old: text.regex(/^[0-9a-f]{40,64}$/),
    remote: text,
    mode: z.enum(['lease', 'force']),
    confirm: z.literal('main'),
  }),
  gitUndo: z.object({ path: text, token: text.optional() }),
  git: z.object({
    operation: z.enum([
      'status',
      'fetch',
      'pull',
      'resetSoft',
      'stash',
      'pop',
      'continue',
      'abort',
      'commit',
      'push',
      'diff',
    ]),
    files: z.array(text).optional(),
    expectedReview: text.optional(),
    expectedScope: text.optional(),
    rebase: z.boolean().optional(),
    expectedRemote: text.optional(),
    expectedAccess: text.regex(/^[a-f0-9]{64}$/).optional(),
    expectedTip: text.regex(/^(?:[0-9a-f]{40}|[0-9a-f]{64})$/).optional(),
    expectedHead: text.regex(/^(?:[0-9a-f]{40}|[0-9a-f]{64})$/).optional(),
    message: text.optional(),
  }),
}
export type ReviewReason =
  | 'history'
  | 'https'
  | 'access'
  | 'offline'
  | 'account'
  | 'remote'
  | 'branch'
  | 'operation'
  | 'changed'
  | 'diverged'
  | 'failed'
export type GuidedReview =
  { ok: true; review: RemoteReview | null } | { ok: false; reason: ReviewReason }
export type RemoteReview = {
  access: string
  head: string
  remote: string
  dirty: boolean
  base: string
  tip: string
  count: number
  commits: { id: string; title: string }[]
  files: {
    path: string
    status: string
    added: number
    removed: number
    binary: boolean
    hidden: boolean
  }[]
}
export type GitInfo = {
  privateFiles?: { ignored: boolean; tracked: boolean; pending: boolean }
  pushed?: 'updated' | 'unchanged'
  head?: string
  tracked?: boolean
  outgoing?: RemoteReview['commits']
  branch: string
  remote: string
  changes: { status: string; path: string }[]
  ahead: number
  behind: number
  rebasing: boolean
  inProgress?: boolean
  resetTarget?: { head: string; parent: string; subject: string }
  output?: string
}
export type Project = Awaited<ReturnType<typeof import('../main/environment').environment>> & {
  entries: Entry[]
  trusted: boolean
  unavailableBackups: string[]
  buffers: (Patch & { original?: string })[]
  sync: import('./state').SyncStatus
  preferences: Record<string, unknown>
}
export type Results = {
  updates: ReturnType<import('../main/updates').Updates['snapshot']>
  quit: void
  githubApp: ReturnType<import('../main/github-app').GithubApp['status']>
  linuxKeyring: import('../main/linux-keyring').LinuxKeyringStatus | null
  repositories: import('../main/app-repository').Repository[]
  appRepository: string | null
  setupTool: 'installed' | 'opened' | 'cancelled'
  installSite: Results['inspect'] | null
  initGit: boolean
  startup: Awaited<ReturnType<typeof import('../main/startup').startup>>
  rescueDrafts: string | null
  localDraft: import('./local-drafts').LocalDraftResult
  starter: import('../main/starter').StarterResult
  choose: string | null
  display: ReturnType<import('../main/display').DesktopScale['change']>
  recent: string
  inspect: ReturnType<typeof inspect>
  fonts: string[]
  writeFont: string
  readFont: string
  environment: Awaited<ReturnType<typeof import('../main/environment').environment>>
  attach: Project
  plan: import('../main/package').Summary | null
  apply: Entry[]
  playGame: import('../main/package-player').Playback
  playback: import('../main/package-player').Playback | null
  newPage: Opened
  index: Entry[]
  rebuild: ReturnType<typeof import('../main/workspace').Workspace.prototype.rebuild>
  shelf: ReturnType<typeof import('../main/reservations').shelf>
  catalogue: ReturnType<typeof import('../main/collections').catalogue>
  bindBooks: Results['catalogue']
  ideas: ReturnType<typeof import('../main/collections').ideas>
  inspectArticle: ReturnType<typeof import('../main/export-article').inspectArticle>
  exportArticle: string
  exportBook: string
  reserve: ReturnType<typeof import('../main/reservations').reserve>
  read: Opened
  sourceSearch: Results['search']
  diagnose: import('../main/diagnostics').Report
  cancelDiagnostics: void
  cancelText: void
  findText: SearchPage
  previewText: Review
  applyText: string
  undoText: void
  search: {
    path: string
    line: number
    column: number
    excerpt: string
    long: boolean
    context?: { line: number; text: string }[]
  }[]
  moduleScan: ReturnType<typeof import('../main/module-migration').moduleScan>
  moduleApply: Entry[]
  save: Entry[]
  autosave: ReturnType<typeof import('../main/workspace').Workspace.prototype.autosave>
  backup: void
  create: Opened
  impact: ReturnType<typeof import('../main/batch').impact>
  batch: ReturnType<typeof import('../main/batch').batch>
  move: Opened
  gitUndo: { token: string; description: string; removed: boolean }
  stickyLock: Opened
  stickyUnlock: string
  password: Entry[]
  media: ReturnType<typeof import('../main/media').manageAsset>
  assetFolders: string[]
  assets: Asset[]
  remoteImage: Uint8Array
  image: string
  upload: string[]
  history: ReturnType<typeof import('../main/workspace').Workspace.prototype.history>
  retention: Awaited<ReturnType<typeof import('../main/retention').retention>>
  profileBackup: Awaited<ReturnType<typeof import('../main/profile').profileBackup>>
  keepCopy: string
  draftCopy: ReturnType<typeof import('../main/workspace').Workspace.prototype.draftCopy>
  duplicate: Results['draftCopy']
  recoverBuffer: Opened
  restore: Entry[]
  previous: string
  stateSync: { status: import('./state').SyncStatus; prefs: Record<string, unknown> }
  preferences: import('./state').SyncStatus
  reader: void
  siteAction: void
  preview: { url: string; author: string }
  designPreview: string
  designStop: void
  stop: void
  headings: { text: string; line: number; level: number }[]
  editorSections: import('./notes').NoteSection[]
  sections: import('./notes').NoteSection[]
  linkTargets: import('../main/link-checks').Target[]
  checkLink: import('../main/link-checks').Result
  cancelLinks: void
  publicationPlan: Awaited<ReturnType<typeof import('../main/publication-plan').publicationPlan>>
  audit: import('../main/audit').Audit
  check: string
  exportTemplates: void
  sourceScope: import('../main/source-sync').ScopeReport
  commitScope: {
    stamp: string
    drafts: boolean
    locked: boolean
    stickyDrafts: boolean
    untracked: string[]
  } | null
  stickyResolution: {
    token: string
    comparison?: { key: string; versions: (string | null)[] }
    conflicts: import('./sticky-merge').StickyConflict[]
  }
  remoteReview: RemoteReview | null
  guidedReview: GuidedReview
  remotePatch: { patch: string } | { large: true } | { directory: true }
  incoming: { head: string; remote: string; dirty: boolean } | null
  gitAccess: import('../main/git-access').Access
  documentGit: import('./document-status').DocumentGit
  useGhHelper: import('../main/git-access').Access
  monitor: import('../main/deployment').Monitor
  trackedDeployment: import('../main/push-monitor').PushReport | null
  browse: void
  openReport: void
  groups: { id: string; label: string; paths: string[] }[]
  rewritePlan: { head: string; old: string; remote: string; lost: string; access: Results['gitAccess'] }
  pushReview: import('../main/push-review').PushReview & { approval?: string }
  rewrite: string
  git: GitInfo
}
export type Input = { [K in keyof Results]: z.infer<(typeof commands)[K]> }
export type Bridge = {
  readonly mac: boolean
  readonly practice: boolean
  invoke: <K extends keyof Results>(name: K, payload: Input[K]) => Promise<Results[K]>
  onChange: (cb: (event: string) => void) => () => void
}
declare global {
  interface Window {
    studio: Bridge
  }
}
