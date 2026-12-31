import fs from 'node:fs'
import path from 'node:path'
import type { Input } from '../shared/api'

// Require the isolated profile created by the rehearsal launcher, even for
// manual invocations. Never fall back to the author's normal userData.
export function practiceRoot(profile: string) {
  const parent = path.dirname(profile)
  const blog = path.join(parent, 'Blog')
  const marker = path.join(parent, 'practice.txt')
  if (
    path.basename(profile) !== 'profile' ||
    [parent, profile, blog, path.join(blog, '.git')].some(
      (p) => !fs.lstatSync(p, { throwIfNoEntry: false })?.isDirectory(),
    ) ||
    !fs.lstatSync(marker, { throwIfNoEntry: false })?.isFile() ||
    fs.readFileSync(marker, 'utf8') !== 'Asterquire Studio practice v1\n'
  )
    throw Error('請從 npm run practice 開啟獨立的演練副本')
  return fs.realpathSync.native(blog)
}
export function guardPractice(root: string, key: keyof Input, arg: unknown) {
  if (key === 'attach' || key === 'inspect') {
    const selected = key === 'inspect' ? (arg as string) : (arg as Input['attach']).root
    if (
      selected !== root ||
      !fs.lstatSync(root, { throwIfNoEntry: false })?.isDirectory() ||
      fs.realpathSync.native(root) !== root
    )
      throw Error('本機演練僅能開啟指定副本')
  }
  if (
    [
      'sourceScope',
      'rewrite',
      'rewritePlan',
      'incoming',
      'remoteReview',
      'remotePatch',
      'monitor',
      'openReport',
      'stateSync',
    ].includes(key) ||
    (key === 'git' &&
      !['status', 'diff', 'commit', 'resetSoft', 'stash', 'pop'].includes(
        (arg as Input['git']).operation,
      ))
  )
    throw Error('本機演練已停用遠端操作與設定同步')
}
