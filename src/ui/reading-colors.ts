import postcss from 'postcss'
import { appearance, readSiteFields } from '../shared/site-settings'
import { blockNames, type Appearance } from '../shared/appearance-schema'

type Mode = 'light' | 'dark'
type Card = { lb?: string; bar?: string; tint?: string }
export const isHex = (value?: string): value is string => !!value && /^#[0-9a-f]{6}$/i.test(value)

// Read literal values from the Blog's theme files. Never mount a project's CSS in Studio.
export function readingColors(theme = '', reading = '') {
  const tokens: Record<string, string> = {}
  const code: Record<Mode, Map<string, string>> = { light: new Map(), dark: new Map() }
  const cards: Record<Mode, Map<string, Card>> = { light: new Map(), dark: new Map() }
  try {
    if (theme) for (const f of readSiteFields(appearance, theme)) tokens[f.key] = f.value
  } catch {
    /* Older themes may not provide the full Twilight palette. */
  }
  try {
    for (const rule of postcss.parse(reading, { from: undefined }).nodes) {
      if (rule.type !== 'rule') continue
      const mode = /\[data-theme=["']?dark/.test(rule.selector) ? 'dark' : 'light'
      for (const d of rule.nodes) {
        if (d.type !== 'decl' || !isHex(d.value)) continue
        if (/^--(lb|bar|tint)$/.test(d.prop)) {
          for (const [, id] of rule.selector.matchAll(/\.math-([\w-]+)/g)) {
            if (!Object.hasOwn(blockNames, id)) continue
            const card = cards[mode].get(id) || {}
            card[d.prop.slice(2) as keyof Card] = d.value
            cards[mode].set(id, card)
          }
        } else if (d.prop === 'color') {
          // Blog groups dark tokens with :is(), light tokens with commas.
          for (const sel of rule.selectors) {
            if (sel.endsWith('.code-block code')) code[mode].set('code', d.value)
            const tokens = sel.split('.code-block .token')[1]
            if (!tokens) continue
            for (const [, id] of tokens.matchAll(/\.([\w-]+)/g)) code[mode].set(id, d.value)
          }
        }
      }
    }
  } catch {
    /* A stylesheet being edited may not currently parse. */
  }
  return { tokens, cards, code }
}

export function inheritedStyle(
  colors: ReturnType<typeof readingColors>,
  design: Appearance,
  mode: Mode,
  block: boolean,
  id: string,
  proof: boolean,
) {
  const dark = mode === 'dark'
  const designer = design.designer?.tokens
  const palette = dark ? designer?.night : designer?.daylight
  const token = (key: string, a: string, b: string) => colors.tokens[mode + '-' + key] ?? (dark ? b : a)
  const ink = palette?.ink || token('ink', '#272641', '#eeedfc')
  const text = palette?.body || token('body', '#3e3b54', '#d5d4ea')
  const bg = palette?.surface || token('surface', '#fffefe', '#1a1d34')
  const accent = designer?.[mode] || token('accent', '#61558f', '#c1b7fa')
  const card = block ? colors.cards[mode].get(id) : undefined
  function label() {
    if (block) return proof || id === 'remark' ? ink : card?.lb || accent
    if (id === 'link' || id === 'task') return accent
    if (/^h[1-4]$/.test(id)) return ink
    if (id === 'quote') {
      const star = palette?.star || token('star', '#ac7390', '#e7afc5')
      return (
        '#' +
        [1, 3, 5]
          .map((i) =>
            Math.round(
              parseInt(text.slice(i, i + 2), 16) * 0.82 + parseInt(star.slice(i, i + 2), 16) * 0.18,
            )
              .toString(16)
              .padStart(2, '0'),
          )
          .join('')
      )
    }
    if (id === 'mark') return '#ffff00'
    return colors.code[mode].get(id) || text
  }
  const muted = palette?.muted || token('muted', '#65617e', '#afaecb')
  const soft = token('accent-soft', '#eeebfa', '#29294a')
  return { color: label(), card, bg, text, muted, soft }
}
