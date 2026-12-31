import { imageSize } from 'image-size'
import { get } from 'node:https'
import { endpoint } from './public-endpoint'
import { imageURL } from '../shared/image-reference'

const max = 24 * 1024 * 1024

async function request(address: string, signal: AbortSignal, redirects = 0): Promise<Uint8Array> {
  if (redirects > 4) throw Error('圖片轉址次數太多')
  const url = new URL(imageURL(address))
  const options = await endpoint(url, signal)
  const res = await new Promise<import('node:http').IncomingMessage>((resolve, reject) => {
    get(
      url,
      {
        ...options,
        maxHeaderSize: 16384,
        headers: {
          Accept: 'image/png,image/jpeg,image/webp,image/gif',
          'User-Agent': 'Asterquire-Studio/1.0',
        },
      },
      resolve,
    ).on('error', reject)
  })
  const status = res.statusCode ?? 0
  if ([301, 302, 303, 307, 308].includes(status) && res.headers.location) {
    res.destroy()
    return request(new URL(res.headers.location, url).href, signal, redirects + 1)
  }
  if (status !== 200) {
    res.destroy()
    throw Error('圖床回應 HTTP ' + status)
  }
  if (!/^image\/(png|jpeg|gif|webp)(?:;|$)/i.test(res.headers['content-type'] || '')) {
    res.destroy()
    throw Error('請提供 PNG、JPEG、GIF 或 WebP 的圖片直連')
  }
  const chunks: Buffer[] = []
  let size = 0
  if (Number(res.headers['content-length']) > max) {
    res.destroy()
    throw Error('圖片超過 24 MB')
  }
  for await (const chunk of res) {
    size += chunk.length
    if (size > max) throw Error('圖片超過 24 MB')
    chunks.push(chunk)
  }
  const bytes = Buffer.concat(chunks)
  if (
    !['89504e470d0a1a0a', 'ffd8ff', '474946383761', '474946383961'].some((h) =>
      bytes.subarray(0, 8).toString('hex').startsWith(h),
    ) &&
    !(bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP')
  )
    throw Error('回傳的資料不是支援的圖片')
  const { width, height } = imageSize(bytes.subarray(0, 131072))
  if (!width || !height || width * height > 40_000_000)
    throw Error('圖片尺寸無法辨識或超過 4,000 萬像素')
  return new Uint8Array(bytes)
}
export async function remoteImage(url: string) {
  const signal = AbortSignal.timeout(16000)
  try {
    return await request(url, signal)
  } catch (e) {
    if (signal.aborted) throw Error('讀取逾時，請檢查連線')
    if (e instanceof Error && /^(只支援|圖片|請提供|請使用|圖床|回傳)/.test(e.message)) throw e
    throw Error('無法取得圖片，請確認網路與圖床是否允許外部引用')
  }
}
