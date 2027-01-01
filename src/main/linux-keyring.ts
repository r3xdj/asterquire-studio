import fs from 'node:fs'
import path from 'node:path'
import { z } from 'zod'
import { atomic, version } from './store'

const choice = z.enum(['auto', 'kwallet6', 'gnome-libsecret'])
const preference = z.strictObject({ provider: choice })
const backend = z.enum(['kwallet', 'kwallet5', 'kwallet6', 'gnome_libsecret', 'basic_text', 'unknown'])
export type KeyringChoice = z.infer<typeof choice>

type Switches = {
  hasSwitch(name: string): boolean
  appendSwitch(name: string, value: string): void
}
type Selection = { getSelectedStorageBackend(): string }

export function linuxBackend(storage: Selection) {
  try {
    return backend.safeParse(storage.getSelectedStorageBackend()).data ?? 'unknown'
  } catch {
    return 'unknown'
  }
}
export function secureLinuxBackend(name: string | undefined) {
  return name === 'kwallet' || name === 'kwallet5' || name === 'kwallet6' || name === 'gnome_libsecret'
}

// Construct before app.ready. Reading a preference must never open a wallet,
// access stored credentials, or forward an arbitrary switch from disk.
export function linuxKeyring(profile: string, switches: Switches) {
  const file = path.join(profile, 'linux-keyring.json')
  const stored = () => {
    const info = fs.lstatSync(file, { throwIfNoEntry: false })
    if (info && (!info.isFile() || info.nlink !== 1 || info.size > 1024)) throw Error()
    return !!info
  }
  let next: KeyringChoice = 'auto'
  try {
    if (stored()) next = preference.parse(JSON.parse(fs.readFileSync(file, 'utf8'))).provider
  } catch {
    // An unreadable preference must not prevent a session-only sign-in.
  }
  const startup = next
  const override = switches.hasSwitch('password-store')
  if (!override && startup !== 'auto') switches.appendSwitch('password-store', startup)

  return {
    choose(provider: KeyringChoice) {
      const settings = preference.parse({ provider })
      const before = stored() ? version(file) : null
      atomic(file, JSON.stringify(settings), before)
      next = provider
    },
    report(storage: Selection, checked: boolean | null) {
      const backend = linuxBackend(storage)
      return {
        backend,
        next,
        override,
        startup,
        available: secureLinuxBackend(backend) ? checked : false,
        matches: override
          ? null
          : startup === 'auto' ||
            (startup === 'kwallet6' ? backend === 'kwallet6' : backend === 'gnome_libsecret'),
      }
    },
  }
}
export type LinuxKeyringStatus = ReturnType<ReturnType<typeof linuxKeyring>['report']>
