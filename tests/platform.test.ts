import test from 'node:test'
import assert from 'node:assert/strict'
import { desktopPath, shortcutLabel, zoomKey } from '../src/shared/platform'

test('macOS desktop discovery preserves a developer PATH and uses architecture-specific fallbacks', () => {
  for (const [arch, prefix] of [
    ['arm64', '/opt/homebrew'],
    ['x64', '/usr/local'],
  ]) {
    const first = desktopPath('darwin', arch, process.execPath)
    assert.ok(first.startsWith(process.execPath + ':'))
    assert.ok(first.includes(prefix + '/opt/node@24/bin'))
    assert.ok(first.includes(prefix + '/bin'))
    assert.equal(desktopPath('darwin', arch, first), first)
    assert.notEqual(desktopPath('darwin', arch, '').charAt(0), ':')
    for (const platform of ['linux', 'win32'])
      assert.equal(desktopPath(platform, arch, process.execPath), process.execPath)
  }
})

test('Command zoom and keyboard labels leave Control-only platforms and IME modifiers alone', () => {
  for (const mac of [false, true]) {
    for (const key of ['+', '=', '-', '0']) {
      const expected = key === '0' ? 100 : key === '-' ? 'out' : 'in'
      assert.equal(zoomKey(key, true, false, mac), expected)
      assert.equal(zoomKey(key, false, true, mac), mac ? expected : undefined)
      assert.equal(zoomKey(key, true, true, mac), undefined)
      assert.equal(zoomKey(key, false, false, mac), undefined)
    }
    assert.equal(zoomKey('Enter', false, true, mac), undefined)
    assert.equal(shortcutLabel('Ctrl+S', mac), mac ? '⌘+S' : 'Ctrl+S')
    assert.equal(shortcutLabel('Ctrl+Alt+G', mac), 'Ctrl+Alt+G')
  }
})
