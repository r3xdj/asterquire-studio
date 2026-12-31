export const retentionOptions = [0, 7, 14, 30, 60, 90, 180, 365] as const
export const retentionDays = (value: unknown) => retentionOptions.find((days) => days === value) ?? 0
export const day = 86400000

type Operation = { id: string; time: number; label: string; paths: string[] }
// Ties keep both records. Never split a multi-document save into partial restores.
export function expiredSaves(items: Operation[], days: number, now = Date.now()) {
  const expired = new Set<string>()
  if (!retentionDays(days)) return expired
  const newest = new Map<string, number>()
  const saves = items.filter(
    (item) => item.label === '自動儲存 ' + item.paths.length + ' 份文件' && item.paths.length,
  )
  for (const item of saves)
    for (const path of item.paths) newest.set(path, Math.max(newest.get(path) ?? 0, item.time))
  for (const item of saves) {
    if (item.time < now - days * day && item.paths.every((path) => newest.get(path)! > item.time))
      expired.add(item.id)
  }
  return expired
}
