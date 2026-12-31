// Parse inert, local image inputs only. Never put pasted markup in the document.
export function inlineSource(raw: string) {
  const text = raw.trim()
  const source = /^<img\b/i.test(text)
    ? text.match(/\bsrc\s*=\s*(["'])(data:image\/.*?)\1/is)?.[2]
    : text.startsWith('![')
      ? text.match(/^\!\[[^\]]*\]\((data:image\/.*)\)$/is)?.[1]
      : text
  return source && (/^(?:data:|<svg\b|<\?xml)/i.test(source) || /^[a-z0-9+/=\s]{32,}$/i.test(source))
    ? source
    : ''
}
export async function localImage(input: string) {
  if (input.length > 34 * 1024 * 1024) throw Error('圖片代碼過長，請改為匯入檔案。')
  const header = input.match(
    /^data:image\/(svg\+xml|png|jpe?g|gif|webp)(?:;charset=[\w-]+)?(;base64)?,/i,
  )
  if (/^data:/i.test(input) && !header) throw Error('只接受圖片格式的 data URI')
  let svg = '',
    bytes = new Uint8Array(0)
  if (/^</.test(input)) svg = input
  else if (header && !header[2]) svg = decodeURIComponent(input.slice(header[0].length))
  else {
    try {
      const encoded = input.slice(header?.[0].length || 0).replace(/\s/g, '')
      const decoded = atob(encoded)
      if (decoded.length > 24 * 1024 * 1024) throw Error()
      bytes = new Uint8Array(decoded.length)
      for (let i = 0; i < bytes.length; i++) bytes[i] = decoded.charCodeAt(i)
      if (/^\s*<(?:svg\b|\?xml)/i.test(new TextDecoder().decode(bytes.subarray(0, 100))))
        svg = new TextDecoder().decode(bytes)
    } catch {
      throw Error('請貼上完整 Base64 圖片，解碼後上限 24 MB')
    }
  }
  if (!svg) {
    const type =
      bytes[0] === 137
        ? 'png'
        : bytes[0] === 255
          ? 'jpeg'
          : bytes[0] === 71
            ? 'gif'
            : bytes[0] === 82
              ? 'webp'
              : ''
    if (!type) throw Error('無法辨識這張圖片。')
    return { file: new File([bytes], 'image.' + type, { type: 'image/' + type }), vector: '' }
  }
  if (svg.length > 1024 * 1024 || /<!doctype|<!entity|<\?xml-stylesheet/i.test(svg))
    throw Error('請使用小於 1 MB 的靜態 SVG')
  const root = new DOMParser().parseFromString(svg, 'image/svg+xml').documentElement
  const tags =
    /^(svg|g|rect|line|circle|ellipse|path|polygon|polyline|defs|linearGradient|radialGradient|stop|title|desc|text|tspan|clipPath|mask|pattern)$/
  if (root.localName !== 'svg' || root.querySelector('parsererror')) throw Error('SVG 格式錯誤')
  const nodes = [root, ...root.querySelectorAll('*')]
  if (nodes.length > 10000) throw Error('SVG 過於複雜')
  for (const el of nodes) {
    if (!tags.test(el.localName) || el.prefix) throw Error('僅支援靜態 SVG 圖形與文字')
    for (const a of el.attributes) {
      if (/^(?:on|href|src)/i.test(a.localName) || /@import|\\|url\s*\(\s*[^#]/i.test(a.value))
        throw Error('SVG 不可含事件或外部資源')
    }
  }
  if (!root.hasAttribute('xmlns')) root.setAttribute('xmlns', 'http://www.w3.org/2000/svg')
  const vector = 'data:image/svg+xml,' + encodeURIComponent(root.outerHTML)
  const image = new Image()
  image.src = vector
  await image.decode()
  const canvas = document.createElement('canvas')
  const ratio = image.naturalWidth / image.naturalHeight
  if (!isFinite(ratio) || ratio <= 0) throw Error('請檢查 SVG 尺寸')
  canvas.width = Math.max(1, Math.round(Math.min(1, ratio) * 1600))
  canvas.height = Math.max(1, Math.round(Math.min(1, 1 / ratio) * 1600))
  canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height)
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve))
  if (!blob) throw Error('無法轉成 PNG')
  return { file: new File([blob], 'image.png', { type: 'image/png' }), vector }
}
export function fileData(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(Error('讀取圖片失敗'))
    reader.readAsDataURL(file)
  })
}
