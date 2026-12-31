// Finder and Spotlight can launch applications without a login shell.
// Preserve the developer's explicit tool choices and do not source shell files.
export function desktopPath(platform: string, arch: string, current: string) {
  if (platform !== 'darwin') return current
  const prefix = arch === 'arm64' ? '/opt/homebrew' : '/usr/local'
  const dirs = current.split(':').filter(Boolean)
  return [
    ...new Set([
      ...dirs,
      prefix + '/opt/node@24/bin',
      prefix + '/bin',
      '/usr/local/bin',
      '/usr/bin',
      '/bin',
    ]),
  ].join(':')
}

export function zoomKey(key: string, control: boolean, meta: boolean, mac: boolean) {
  if (!((control && !meta) || (mac && meta && !control))) return
  if (key === '+' || key === '=') return 'in'
  if (key === '-') return 'out'
  if (key === '0') return 100
}

export function shortcutLabel(label: string, mac: boolean) {
  return mac ? label.replace(/\bCtrl(?=\s*\+(?!\s*Alt))/g, '⌘') : label
}
