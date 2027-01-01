import fs from 'node:fs'
import path from 'node:path'
import { z } from 'zod'
import { atomic } from './store'
import { secureLinuxBackend } from './linux-keyring'

const clientId = 'Iv23li2LPM8jaVfJlCuu'
export const installationUrl = 'https://github.com/apps/asterquire-studio/installations/new'
const oauth = 'https://github.com/login/'
const apiHost = 'https://api.github.com'

export interface Vault {
  isEncryptionAvailable(): boolean
  encryptString(text: string): Buffer
  decryptString(data: Buffer): string
  getSelectedStorageBackend?(): string
}

const errors = {
  ENETUNREACH: '無法連線至 GitHub，請檢查網路後重試。',
  EAUTH: '請重新登入 GitHub App。',
  EACCES: 'GitHub 未授權這項操作，請檢查安裝範圍與權限。',
  ENOENT: '找不到 GitHub 資源，請檢查倉庫名稱與授權。',
  ERATELIMIT: 'GitHub 要求降低請求頻率，請稍後重試。',
  EBADRESPONSE: 'GitHub 回應無效，請稍後重試。',
  EINVAL: '不支援這個 GitHub API 路徑。',
  ESTORAGE: '無法更新 GitHub 登入設定，請檢查本機儲存空間。',
  EMISMATCH: 'GitHub 帳號不符，請使用原帳號登入。',
  EDENIED: '已拒絕 GitHub 裝置授權。',
  EEXPIRED: 'GitHub 裝置代碼已過期，請重新登入。',
  ECANCELED: '已取消 GitHub 登入或連線。',
}
class Failure extends Error {
  constructor(readonly code: keyof typeof errors) {
    super(errors[code])
  }
}

const positive = z.number().int().positive()
const secret = z.string().regex(/^[!-~]{1,2048}$/)
const user = z.object({ id: positive, login: z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,99}$/) })
const credential = z.object({
  access: secret,
  refresh: secret,
  refreshAt: positive,
  expiresAt: positive,
})
const account = user.extend({ credential: credential.optional() })
type Account = z.infer<typeof account>
const grant = z.object({
  access_token: secret,
  refresh_token: secret,
  expires_in: positive.max(86400),
  refresh_token_expires_in: positive.max(366 * 86400),
  token_type: z.literal('bearer').optional(),
  scope: z.enum(['', 'offline_access']).optional(),
})
const device = z.object({
  user_code: z.string().regex(/^[A-Z0-9]{4}-[A-Z0-9]{4}$/),
  verification_uri: z.literal('https://github.com/login/device').optional(),
  device_code: secret,
  expires_in: positive.max(3600),
  interval: positive.max(3600).default(5),
})
type Device = {
  code: string
  secret: string
  expiresAt: number
  interval: number
  next: number
  remember: boolean
  expected?: number
  signal: AbortSignal
}

function tokens(body: unknown) {
  const parsed = grant.safeParse(body)
  if (!parsed.success) throw new Failure('EBADRESPONSE')
  const g = parsed.data
  const now = Date.now()
  return {
    access: g.access_token,
    refresh: g.refresh_token,
    refreshAt: now + g.expires_in * 1000 - Math.min(60_000, g.expires_in * 100),
    expiresAt: now + g.refresh_token_expires_in * 1000,
  }
}
function check(signal: AbortSignal) {
  if (signal.aborted) throw new Failure('ECANCELED')
}
function allowed(endpoint: string) {
  if (typeof endpoint !== 'string' || endpoint.length > 2048) return false
  if (endpoint === '/user') return true
  if (
    /^\/user\/installations(?:\/[1-9]\d*\/repositories)?(?:\?per_page=100&page=[1-9]\d*)?$/.test(
      endpoint,
    )
  )
    return true
  if (!/^\/repos\/[\w-]+\/[\w.-]+(?:\/[\w.-]+)*(?:\?[\w.=&-]+)?$/.test(endpoint)) return false
  return !endpoint
    .split('?')[0]
    .split('/')
    .some((part) => part === '.' || part === '..')
}

export class GithubApp {
  readonly #mode: string
  readonly #cache: string
  #enabled = false
  #remembered = false
  #account?: Account
  #verified = false
  #pendingSave = false
  #flow?: Device
  #loginRequest?: AbortController
  #polling?: Promise<void>
  #session = new AbortController()
  #checking?: Promise<void>
  #limitedUntil = 0
  #available = true
  #checkedStorage = false

  constructor(
    profile: string,
    private readonly vault: Vault,
    private readonly request: typeof fetch = (...args) => globalThis.fetch(...args),
  ) {
    this.#mode = path.join(profile, 'github-app-mode.json')
    this.#cache = path.join(profile, 'github-app-session.bin')
    try {
      if (!fs.existsSync(this.#mode)) {
        this.#enabled = fs.existsSync(this.#cache)
        return
      }
      const mode = JSON.parse(fs.readFileSync(this.#mode, 'utf8'))
      this.#enabled = mode.enabled !== false
      if (!this.enabled || mode.remember !== true || !this.#canRemember()) return
      const stat = fs.lstatSync(this.#cache)
      if (!stat.isFile() || stat.size > 64 * 1024) return
      const plain = this.vault.decryptString(fs.readFileSync(this.#cache))
      this.#account = account.parse(JSON.parse(plain))
      this.#remembered = true
    } catch {
      // A locked keyring or unreadable preference must not switch to gh.
      this.#enabled = true
    }
  }

  get enabled() {
    return this.#enabled
  }
  get userId() {
    return this.#account?.id ?? 0
  }
  get login() {
    return this.authenticated ? this.#account!.login : ''
  }
  get authenticated() {
    return !!this.#account?.credential && Date.now() < this.#account.credential.expiresAt
  }

  status() {
    const flow = this.#flow && this.#flow.expiresAt > Date.now() ? this.#flow : undefined
    return {
      enabled: this.enabled,
      login: this.login,
      remembered: this.#remembered && this.authenticated,
      canRemember: this.#available,
      code: flow?.code ?? '',
      expiresAt: flow?.expiresAt ?? 0,
      interval: flow?.interval ?? 0,
    }
  }
  get storageAvailability() {
    return this.#checkedStorage ? this.#available : null
  }
  checkStorage() {
    return this.#canRemember()
  }
  #canRemember() {
    this.#checkedStorage = true
    try {
      const backend = this.vault.getSelectedStorageBackend?.()
      this.#available =
        backend !== 'basic_text' &&
        backend !== 'unknown' &&
        (process.platform !== 'linux' || secureLinuxBackend(backend)) &&
        this.vault.isEncryptionAvailable()
    } catch {
      this.#available = false
    }
    return this.#available
  }

  // Write the preference before removing/replacing credentials. A crash during
  // logout or account replacement cannot re-enable the old session on restart.
  #modeOnly(enabled: boolean) {
    this.#remembered = false
    try {
      atomic(this.#mode, JSON.stringify({ enabled, remember: false }))
      if (fs.existsSync(this.#cache)) fs.unlinkSync(this.#cache)
      this.#enabled = enabled
    } catch {
      throw new Failure('ESTORAGE')
    }
  }
  #replace(value: Account, remember: boolean) {
    this.#modeOnly(true)
    this.#account = value
    this.#verified = true
    this.#pendingSave = false
    if (!remember || !this.#canRemember()) return
    try {
      const sealed = this.vault.encryptString(JSON.stringify(value))
      atomic(this.#cache, sealed)
      atomic(this.#mode, JSON.stringify({ enabled: true, remember: true }))
      this.#remembered = true
    } catch {
      // Encryption can fail after an availability check. Stay memory-only.
      this.#available = false
      this.#modeOnly(true)
    }
  }
  #invalidate() {
    const prior = this.#account
    this.#reset()
    if (prior) this.#replace({ id: prior.id, login: prior.login }, this.#remembered)
  }
  #stop() {
    this.#loginRequest?.abort()
    this.#loginRequest = undefined
    this.#flow = undefined
    this.#polling = undefined
  }
  #reset() {
    this.#session.abort()
    this.#session = new AbortController()
    this.#checking = undefined
    this.#verified = false
    this.#pendingSave = false
    this.#account = undefined
  }
  async cancel() {
    this.#stop()
  }
  async logout() {
    this.#stop()
    this.#reset()
    this.#modeOnly(true)
  }
  async useCli() {
    this.#stop()
    this.#reset()
    this.#modeOnly(false)
  }

  async #send(
    url: string,
    signal: AbortSignal,
    access?: string,
    form?: Record<string, string>,
  ): Promise<any> {
    check(signal)
    if (Date.now() < this.#limitedUntil) throw new Failure('ERATELIMIT')
    // Bound both fetch and response parsing, even for an unresponsive transport.
    const timer = new AbortController()
    const deadline = setTimeout(() => timer.abort(), 15_000)
    const combined = AbortSignal.any([signal, timer.signal])
    let interrupt: () => void
    const interrupted = new Promise<never>((_, reject) => {
      interrupt = () => reject(new Failure(signal.aborted ? 'ECANCELED' : 'ENETUNREACH'))
    })
    combined.addEventListener('abort', interrupt!, { once: true })
    const wait = <T>(request: Promise<T>) => Promise.race([request, interrupted])
    try {
      const response = await wait(
        this.request(url, {
          method: form ? 'POST' : 'GET',
          signal: combined,
          redirect: 'manual',
          credentials: 'omit',
          cache: 'no-store',
          headers: {
            'User-Agent': 'Asterquire Studio',
            Accept: form ? 'application/json' : 'application/vnd.github+json',
            ...(access
              ? { Authorization: 'Bearer ' + access, 'X-GitHub-Api-Version': '2026-03-10' }
              : {}),
          },
          ...(form ? { body: new URLSearchParams({ client_id: clientId, ...form }) } : {}),
        }),
      )
      check(signal)
      if (response.redirected || (response.status >= 300 && response.status < 400))
        throw new Failure('EBADRESPONSE')
      const retry = response.headers.get('retry-after')
      if (
        response.status === 429 ||
        (response.status === 403 && (retry || response.headers.get('x-ratelimit-remaining') === '0'))
      ) {
        const reset = Number(response.headers.get('x-ratelimit-reset')) * 1000 - Date.now()
        const delay = Number(retry) * 1000 || (reset > 0 ? reset : 60_000)
        this.#limitedUntil = Date.now() + Math.max(1000, delay)
        throw new Failure('ERATELIMIT')
      }
      if (response.status === 401) throw new Failure('EAUTH')
      if (response.status === 403) throw new Failure('EACCES')
      if (response.status === 404) throw new Failure('ENOENT')
      if (!response.ok && !(form && response.status === 400)) throw new Failure('EBADRESPONSE')
      const body = await wait(response.json())
      check(signal)
      if (!body || typeof body !== 'object' || (!response.ok && !body.error))
        throw new Failure('EBADRESPONSE')
      return body
    } catch (error) {
      check(signal)
      if (error instanceof Failure) throw error
      throw new Failure(error instanceof SyntaxError ? 'EBADRESPONSE' : 'ENETUNREACH')
    } finally {
      clearTimeout(deadline)
      combined.removeEventListener('abort', interrupt!)
    }
  }

  async start(remember: boolean, expectedUserId?: number) {
    this.#stop()
    if (
      expectedUserId !== undefined &&
      (!positive.safeParse(expectedUserId).success || (this.userId && this.userId !== expectedUserId))
    )
      throw new Failure('EMISMATCH')
    if (!this.enabled) this.#modeOnly(true)
    const { signal } = (this.#loginRequest = new AbortController())
    const keep = remember === true && this.#canRemember()
    const parsed = device.safeParse(await this.#send(oauth + 'device/code', signal, undefined, {}))
    check(signal)
    if (!parsed.success) throw new Failure('EBADRESPONSE')
    const { device_code, user_code, expires_in, interval } = parsed.data
    const now = Date.now()
    this.#flow = {
      code: user_code,
      secret: device_code,
      expiresAt: now + expires_in * 1000,
      interval: interval * 1000,
      next: now + interval * 1000,
      remember: keep,
      expected: expectedUserId,
      signal,
    }
  }
  async poll() {
    const flow = this.#flow
    if (!flow) return this.status()
    if (!this.#polling) {
      if (Date.now() >= flow.expiresAt) {
        this.#stop()
        throw new Failure('EEXPIRED')
      }
      if (Date.now() < flow.next) return this.status()
      this.#polling = this.#exchange(flow)
    }
    const request = this.#polling
    try {
      await request
    } finally {
      if (this.#polling === request) this.#polling = undefined
    }
    return this.status()
  }

  async #exchange(flow: Device) {
    try {
      const data = await this.#send(oauth + 'oauth/access_token', flow.signal, undefined, {
        device_code: flow.secret,
        grant_type: 'urn:ietf:params:oauth:grant-type:device_code',
      })
      check(flow.signal)
      if (Date.now() >= flow.expiresAt || data.error === 'expired_token') throw new Failure('EEXPIRED')
      if (data.error === 'access_denied') throw new Failure('EDENIED')
      if (data.error === 'authorization_pending' || data.error === 'slow_down') {
        if (data.error === 'slow_down') {
          flow.interval = Math.max(
            flow.interval + 5000,
            Number.isSafeInteger(data.interval) ? data.interval * 1000 : 0,
          )
        }
        flow.next = Date.now() + flow.interval
        return
      }
      if (data.error) throw new Failure('EBADRESPONSE')
      const credential = tokens(data)
      const identity = await this.#identity(credential.access, flow.signal, flow.expected)
      check(flow.signal)
      this.#reset()
      this.#replace({ ...identity, credential }, flow.remember)
      this.#stop()
    } catch (error) {
      if (this.#flow === flow) {
        if (error instanceof Failure && error.code === 'ERATELIMIT') {
          flow.interval = Math.max(flow.interval, this.#limitedUntil - Date.now())
          flow.next = Date.now() + flow.interval
        } else this.#stop()
      }
      throw error
    }
  }

  async #identity(access: string, signal: AbortSignal, expected?: number) {
    const parsed = user.safeParse(await this.#send(apiHost + '/user', signal, access))
    if (!parsed.success) throw new Failure('EBADRESPONSE')
    if (expected !== undefined && parsed.data.id !== expected) throw new Failure('EMISMATCH')
    return parsed.data
  }

  async #verify(signal: AbortSignal, rotate: boolean) {
    const initial = this.#account!
    let credential = initial.credential!
    try {
      if (!rotate) {
        try {
          const identity = await this.#identity(credential.access, signal, initial.id)
          check(signal)
          if (this.#pendingSave || initial.login !== identity.login)
            this.#replace({ ...identity, credential }, this.#remembered)
          this.#verified = true
          return
        } catch (e) {
          if (!(e instanceof Failure && e.code === 'EAUTH')) throw e
        }
      }
      const data = await this.#send(oauth + 'oauth/access_token', signal, undefined, {
        grant_type: 'refresh_token',
        refresh_token: credential.refresh,
      })
      check(signal)
      if (data.error) throw new Failure('EAUTH')
      credential = tokens(data)
      // GitHub invalidates the previous pair immediately. Hold the new pair
      // privately until /user confirms the same account, including after a
      // transient network failure. Never hand out an unchecked replacement.
      this.#verified = false
      this.#pendingSave = true
      this.#account = { ...initial, credential }
      const identity = await this.#identity(credential.access, signal, initial.id)
      check(signal)
      this.#replace({ ...identity, credential }, this.#remembered)
    } catch (error) {
      check(signal)
      if (error instanceof Failure && (error.code === 'EAUTH' || error.code === 'EMISMATCH'))
        this.#invalidate()
      throw error
    }
  }

  async #access(signal: AbortSignal, verify: boolean, failed?: string): Promise<string> {
    check(signal)
    if (!this.authenticated) throw new Failure('EAUTH')
    const token = this.#account!.credential!
    const rotate = token.refreshAt <= Date.now() || token.access === failed
    const pending = this.#checking
    if (pending || rotate || verify || !this.#verified) {
      const request = (this.#checking ??= this.#verify(signal, rotate))
      try {
        await request
      } finally {
        if (this.#checking === request) this.#checking = undefined
      }
      check(signal)
      if (!this.authenticated || !this.#verified) throw new Failure('EAUTH')
      if (pending && failed && this.#account?.credential?.access === failed)
        return this.#access(signal, false, failed)
    }
    return this.#account!.credential!.access
  }

  // This method is only for the main-process Git transport. Never expose
  // credentials to the renderer or put them in process arguments or URLs.
  async token(): Promise<string> {
    const { signal } = this.#session
    const access = await this.#access(signal, true)
    check(signal)
    return access
  }

  async api(endpoint: string): Promise<any> {
    if (!allowed(endpoint)) throw new Failure('EINVAL')
    const { signal } = this.#session
    let access = await this.#access(signal, endpoint === '/user')
    check(signal)
    if (endpoint === '/user') return { id: this.userId, login: this.login }
    try {
      return await this.#send(apiHost + endpoint, signal, access)
    } catch (error) {
      if (!(error instanceof Failure && error.code === 'EAUTH')) throw error
      access = await this.#access(signal, false, access)
      return this.#send(apiHost + endpoint, signal, access)
    }
  }
}
