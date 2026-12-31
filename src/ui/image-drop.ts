import { imageReference, type ImageReference } from '../shared/image-reference'
import { askStudio } from './Confirm'
import { localImage } from './inline-image'
import { api } from './studio'

// Read all strings before returning from the native drop event. Never mount
// browser-supplied HTML: imageReference uses an inert parse5 fragment.
export function webDrop(data: DataTransfer, picker = false): string {
  const html = data.getData('text/html')
  if (/<img\b/i.test(html)) return html.trim()
  const download = data.getData('DownloadURL').match(/^image\/[^:]+:[^:]*:(https?:\/\/.+)$/i)
  if (download) return download[1]
  const promised = data.getData('text/x-moz-file-promise-url')
  if (/^https?:\/\//i.test(promised)) return promised
  const uri =
    data
      .getData('text/uri-list')
      .split(/\r?\n/)
      .find((line) => line && !line.startsWith('#')) ||
    data.getData('text/x-moz-url').split(/\r?\n/)[0] ||
    data.getData('text/plain').trim()
  if (/^data:image\//i.test(uri)) return uri
  // Ordinary links and dragged selections should keep their normal text behavior.
  if (!/^(?:https?|blob|file):/i.test(uri)) return ''
  return picker || /^[^\s?#]+\.(?:jpe?g|webp|gif|png|avif|svg|bmp|tiff?|heic)(?:[?#]\S*)?$/i.test(uri)
    ? uri
    : ''
}

// Some browsers offer both a virtual File and the origin URL. Keep the
// choice for those drops, but prefer real files over blob/file references.
export function dragSource(data: DataTransfer, files: File[], picker = false) {
  if (!files.length) return webDrop(data, picker)
  if (
    files.length !== 1 ||
    !data.types.some((t) => t.startsWith('text/') || t.toLowerCase() === 'downloadurl')
  )
    return ''
  const raw = webDrop(data, picker)
  if (!raw) return ''
  try {
    imageReference(raw)
    return raw
  } catch {
    return ''
  }
}

export async function remoteFile(url: string) {
  const content = new Uint8Array(await api('remoteImage', url))
  const type =
    content[0] === 137 ? 'png' : content[0] === 255 ? 'jpeg' : content[0] === 71 ? 'gif' : 'webp'
  return new File([content], 'image.' + type, { type: 'image/' + type })
}

export async function importWebDrop(
  source: string,
  destination: string,
  active: () => boolean,
  publicNote = false,
  usage = '在這裡使用原圖網址',
): Promise<File | ImageReference | undefined> {
  if (!active()) return
  // A browser may provide a data URI rather than a file, including a wrapped img.
  const inline = /^data:image\//i.test(source)
    ? source
    : source.match(/<img\b[^>]*?\ssrc\s*=\s*["'](data:image\/[^"']+)["']/i)?.[1]
  if (inline) {
    if (
      publicNote &&
      !(await askStudio(
        '便利貼圖片會存入全站公開資料夾，部署後任何人都能透過網址讀取圖片。',
        'media',
        destination,
      ))
    )
      return
    const { file } = await localImage(inline)
    return active() ? file : undefined
  }
  if (/^(file|blob):/i.test(source))
    throw Error('瀏覽器只提供了暫時網址，請改從檔案管理員拖入圖片，或複製圖片後貼上。')
  const reference = imageReference(source)
  const { url } = reference
  let byUrl = false
  const accepted = await askStudio(
    '存入專案會下載一份圖片（PNG、JPEG、WebP、GIF，最多 24 MB）。直接引用會' +
      usage +
      '，讀者需連線到原站。請勿引用含私人憑證的網址。',
    'importImage',
    new URL(url).host + '\n' + destination,
    () => {
      byUrl = true
    },
  )
  if (!active()) return
  if (byUrl) return reference
  if (!accepted) return
  const file = await remoteFile(url)
  return active() ? file : undefined
}
