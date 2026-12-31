import fs from 'node:fs'
import { hash, type Store } from './store'

// Only accept web fonts. Resolve all destinations inside the workspace and
// leave existing bytes alone, including an existing file with the same name.
export function writeWebFont(store: Pick<Store, 'file' | 'commit'>, bytes: Buffer) {
  const signature = bytes.toString('ascii', 0, 4)
  const ext = signature === 'wOF2' ? 'woff2' : signature === 'wOFF' ? 'woff' : null
  if (
    !ext ||
    bytes.length < (ext === 'woff2' ? 48 : 44) ||
    bytes.length > 12 * 1024 * 1024 ||
    bytes.readUInt32BE(8) !== bytes.length ||
    bytes.readUInt16BE(12) === 0 ||
    bytes.readUInt32BE(16) > 64 * 1024 * 1024
  )
    throw Error('無法辨識 WOFF 或 WOFF2，請確認格式和檔案大小。')
  const name = 'studio-' + hash(bytes).slice(0, 24) + '.' + ext
  const target = 'assets/fonts/' + name
  if (!fs.existsSync(store.file(target)))
    store.commit('加入網站字型', [{ path: target, before: null, bytes }])
  else if (!fs.readFileSync(store.file(target)).equals(bytes)) throw Error('字型路徑已被其他檔案使用。')
  return name
}
