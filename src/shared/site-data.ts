import type { Fields } from './model'

export function monthOf(date: unknown) {
  const m = /^(\d{4})[/-](\d{1,2})(?!\d)/.exec(String(date).trim())
  return m && +m[2] >= 1 && +m[2] <= 12 ? m[1] + '-' + m[2].padStart(2, '0') : ''
}
export function counts(rows: Fields[]) {
  const table = new Map<string, number>()
  for (const row of rows) {
    const key = monthOf(row.date)
    table.set(key, (table.get(key) || 0) + 1)
  }
  return table
}
export function nextGroup(groups: Fields[]) {
  const used = new Set(groups.map((g) => g.id))
  let n = 1
  while (used.has('group-' + n)) n++
  return 'group-' + n
}

export function parseChoices(text: string, options: string[]) {
  const choices = new Map(options.map((k) => [k.toLowerCase(), k]))
  const tokens = text
    .split(/[\n,，、;；]/)
    .map((s) => s.trim())
    .filter(Boolean)
  const invalid = tokens.filter((s) => !choices.has(s.toLowerCase()))
  if (invalid.length) throw Error('網站尚未支援 ' + invalid.join('、'))
  return [...new Set(tokens.map((s) => choices.get(s.toLowerCase())!))]
}

// Only move visible keys. Hidden rows keep their exact slots in the original sequence.
export function reorder<T>(items: T[], visible: T[], from: number, to: number) {
  if (from === to || from < 0 || to < 0 || from >= visible.length || to >= visible.length) return
  const slots = visible.map((v) => items.indexOf(v))
  if (slots.some((i) => i < 0) || new Set(slots).size !== slots.length)
    throw Error('清單已更新，請重新選取')
  const result = [...visible]
  result.splice(to, 0, ...result.splice(from, 1))
  slots.forEach((slot, i) => (items[slot] = result[i]))
}
