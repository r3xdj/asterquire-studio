import assert from 'node:assert/strict'
import { test } from 'node:test'
import fs from 'node:fs'
import path from 'node:path'
import { linuxKeyring, secureLinuxBackend } from '../src/main/linux-keyring'
import { GithubApp } from '../src/main/github-app'
import { commands } from '../src/shared/api'
import { temporary } from './temporary'

function launch(profile: string, override = false) {
  const flags: string[][] = []
  const choice = linuxKeyring(profile, {
    hasSwitch(name) {
      assert.equal(name, 'password-store')
      return override
    },
    appendSwitch(name, value) {
      flags.push([name, value])
    },
  })
  return { choice, flags }
}
const wallet = (name: string) => ({ getSelectedStorageBackend: () => name })
test('Linux next-launch preference is local, reversible and never overrides explicit flags', (t) => {
  const profile = temporary(t)
  const first = launch(profile)
  assert.deepEqual(first.flags, [])
  assert.deepEqual(fs.readdirSync(profile), [])
  first.choice.choose('kwallet6')
  assert.deepEqual(first.flags, [])
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(profile, 'linux-keyring.json'), 'utf8')), {
    provider: 'kwallet6',
  })
  const unavailable = first.choice.report(wallet('basic_text'), true)
  assert.equal(unavailable.startup, 'auto')
  assert.equal(unavailable.next, 'kwallet6')
  assert.equal(unavailable.available, false)
  const explicit = launch(profile, true)
  assert.deepEqual(explicit.flags, [])
  assert.equal(explicit.choice.report(wallet('kwallet5'), true).matches, null)
  const second = launch(profile)
  assert.deepEqual(second.flags, [['password-store', 'kwallet6']])
  assert.equal(second.choice.report(wallet('gnome_libsecret'), true).matches, false)
  const actual = second.choice.report(wallet('kwallet6'), true)
  assert.equal(actual.matches, true)
  assert.equal(actual.available, true)
  second.choice.choose('gnome-libsecret')
  const third = launch(profile)
  assert.deepEqual(third.flags, [['password-store', 'gnome-libsecret']])
  assert.equal(third.choice.report(wallet('gnome_libsecret'), true).matches, true)
  third.choice.choose('auto')
  assert.deepEqual(launch(profile).flags, [])
  assert.deepEqual(fs.readdirSync(profile), ['linux-keyring.json'])
})

test('Linux configuration ignores malformed preferences and never forwards unsafe input', (t) => {
  const profile = temporary(t)
  const file = path.join(profile, 'linux-keyring.json')
  for (const provider of ['basic', 'basic_text', 'unknown', '--arbitrary', 'kwallet6 --flag', '']) {
    fs.writeFileSync(file, JSON.stringify({ provider }))
    const { flags, choice } = launch(profile)
    assert.equal(secureLinuxBackend(provider), false)
    assert.equal(commands.linuxKeyring.safeParse({ action: 'choose', provider }).success, false)
    assert.deepEqual(flags, [])
    assert.equal(choice.report(wallet(provider), true).available, false)
    assert.equal(choice.report(wallet(provider), true).next, 'auto')
  }
  fs.writeFileSync(file, '{')
  const { choice, flags } = launch(profile)
  assert.deepEqual(flags, [])
  assert.equal(
    choice.report(
      {
        getSelectedStorageBackend() {
          throw Error()
        },
      },
      true,
    ).available,
    false,
  )
  assert.equal(choice.report(wallet('kwallet6'), null).available, null)
})

test('availability can be rechecked after unlocking without reading or writing sign-in data', (t) => {
  const profile = temporary(t)
  let selected = 'basic_text',
    unlocked = false,
    probes = 0
  const vault = {
    getSelectedStorageBackend: () => selected,
    isEncryptionAvailable() {
      probes++
      return unlocked
    },
    encryptString(): Buffer {
      throw Error('Unexpected encryption')
    },
    decryptString(): string {
      throw Error('Unexpected decryption')
    },
  }
  const account = new GithubApp(profile, vault)
  const { choice } = launch(profile)
  const report = () => choice.report(vault, account.storageAvailability)
  assert.equal(account.storageAvailability, null)
  assert.equal(report().available, false)
  assert.equal(account.checkStorage(), false)
  selected = 'unknown'
  assert.equal(account.checkStorage(), false)
  assert.equal(probes, 0)
  selected = 'kwallet6'
  assert.equal(account.checkStorage(), false)
  assert.equal(account.status().canRemember, false)
  unlocked = true
  assert.equal(account.checkStorage(), true)
  assert.equal(account.status().canRemember, true)
  assert.equal(report().available, true)
  assert.equal(probes, 2)
  assert.deepEqual(fs.readdirSync(profile), [])
})
