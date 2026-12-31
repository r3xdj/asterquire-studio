import { z } from 'zod'
import { appearanceShape, resolveModules, type Appearance } from './appearance-schema'

// Allow only portable visual properties. Never copy URLs, document-specific
// overrides, labels, commands or any release / account fields into a kit.
const fields = appearanceShape
const kitSchema = z.strictObject({
  format: z.literal('asterquire-theme-v1'),
  fonts: fields.fonts,
  syntax: fields.syntax,
  art: fields.art
    .unwrap()
    .pick({ radius: true, veil: true, position: true, fit: true, sidebarWidth: true }),
  blocks: z
    .record(fields.blocks.keyType, fields.blocks.valueType.omit({ label: true }))
    .refine((value) => Object.keys(value).length <= 80),
})
export type ThemeKitData = z.infer<typeof kitSchema>
export const scope = { syntax: '語法上色', blocks: '區塊外觀', fonts: '共用字型', art: '封面與圓角' }
export type Scope = keyof typeof scope
export const sections = Object.keys(scope) as Scope[]
export const kitLimit = 65536

export function readKit(raw: string): ThemeKitData {
  if (raw.length > kitLimit) throw Error('內容過長，請貼入工作室匯出的套組。')
  let value: unknown
  try {
    value = JSON.parse(raw, (key, value) => {
      if (key === '__proto__' || key === 'constructor') throw Error()
      return value
    })
  } catch {
    throw Error('請確認已貼入完整的 JSON。')
  }
  const result = kitSchema.safeParse(value)
  if (!result.success)
    throw Error(
      '套組格式不符，請檢查 ' + (result.error.issues[0].path.join(' · ') || '頂層欄位') + '。',
    )
  return result.data
}

export function exportKit(data: Appearance) {
  const blocks = Object.fromEntries(
    Object.entries(data.blocks).flatMap(([key, { light, dark, shape, fill }]) =>
      [light, dark, shape, fill].some((v) => v != null) ? [[key, { light, dark, shape, fill }]] : [],
    ),
  )
  const { radius, veil, position, fit, sidebarWidth } = data.art ?? {}
  const kit = kitSchema.parse({
    format: 'asterquire-theme-v1',
    fonts: data.fonts,
    syntax: data.syntax,
    blocks,
    art: { radius, veil, position, fit, sidebarWidth },
  })
  return JSON.stringify(kit, null, 2)
}

export function planKit(data: Appearance, kit: ThemeKitData, chosen: Scope[]) {
  const valid = new Set(resolveModules(data).map((m) => m.id))
  const skipped = Object.keys(kit.blocks).filter((id) => !valid.has(id))
  const patch: Partial<Appearance> = {}
  const counts: Record<Scope, number> = { syntax: 0, blocks: 0, fonts: 0, art: 0 }
  for (const key of chosen) {
    if (key === 'art') {
      const art = { ...data.art, ...kit.art }
      const keys = Object.keys(kit.art) as (keyof ThemeKitData['art'])[]
      counts.art = keys.filter((name) => data.art?.[name] !== art[name]).length
      if (counts.art) patch.art = art
      continue
    }
    const next: Record<string, object> = { ...data[key] }
    for (const [name, value] of Object.entries(kit[key])) {
      if (key === 'blocks' && !valid.has(name)) continue
      const original = next[name] ?? {}
      const merged = { ...original, ...value }
      if (JSON.stringify(original) === JSON.stringify(merged)) continue
      next[name] = merged
      counts[key]++
    }
    if (counts[key]) Object.assign(patch, { [key]: next })
  }
  return { patch, counts, skipped }
}

function palette(
  main: [string, string],
  second: [string, string],
  warm: [string, string],
  shape: 'line' | 'outline' | 'tint',
  size: number,
  radius: number,
): ThemeKitData {
  const [light, dark] = main
  const accent = { light: second[0], dark: second[1] }
  const note = { light: warm[0], dark: warm[1] }
  return {
    format: 'asterquire-theme-v1',
    fonts: { article: { size, mobile: Math.min(size, 18) }, literary: { size: size + 1, mobile: 18 } },
    art: { radius },
    syntax: {
      h2: { light, dark },
      h3: accent,
      link: { ...accent, underline: true },
      quote: note,
      inline: { light, dark },
      keyword: { light, dark },
      string: accent,
      number: note,
    },
    blocks: {
      thm: { light, dark, shape, fill: 8 },
      def: { ...accent, shape, fill: 8 },
      lem: { ...note, shape, fill: 8 },
      remark: { ...accent, shape: 'line', fill: 5 },
    },
  }
}
export const presets = [
  {
    name: '星雲',
    hint: '柔紫與湖綠',
    kit: palette(
      ['#61438a', '#d4bfff'],
      ['#176865', '#8edfd7'],
      ['#8c415c', '#f8bad3'],
      'tint',
      20,
      16,
    ),
  },
  {
    name: '松影',
    hint: '墨綠與赭石',
    kit: palette(['#225c52', '#90dfc1'], ['#73451f', '#f3c890'], ['#4d577f', '#b8cafb'], 'line', 19, 8),
  },
  {
    name: '暮海',
    hint: '海藍與晚霞',
    kit: palette(
      ['#294f88', '#aaceff'],
      ['#983e42', '#ffb6af'],
      ['#634884', '#d9bdff'],
      'outline',
      18,
      12,
    ),
  },
]
