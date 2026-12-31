// DataTransfer is readable only during the paste/drop event. Chromium may
// expose a file through both collections, so never concatenate them.
export function transferredFiles(data?: DataTransfer | null): File[] {
  if (!data) return []
  const files = Array.from(data.files)
  return files.length
    ? files
    : Array.from(data.items || []).flatMap((item) => {
        const file = item.kind === 'file' && item.getAsFile()
        return file ? [file] : []
      })
}

export const isImage = (f: File) =>
  f.type.startsWith('image/') || (!f.type && /\.(png|webp|gif|jpe?g)$/i.test(f.name))

export function validateBatch(files: File[]) {
  if (!files.length || files.length > 32 || files.reduce((n, f) => n + f.size, 0) > 96 * 1024 * 1024)
    throw Error('每次最多匯入 32 張圖，合計 96 MB')
  for (const [i, file] of files.entries()) {
    if (file.size > 24 * 1024 * 1024) throw Error('第 ' + (i + 1) + ' 張圖 · 圖片上限為 24 MB')
    if (!isImage(file)) throw Error('第 ' + (i + 1) + ' 個檔案不是圖片，請使用 PNG、JPEG、GIF 或 WebP')
  }
}
