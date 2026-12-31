import type { Layout } from '../shared/writing-layout'
export const studioColors = {
  bg: '底色',
  side: '面板',
  rail: '工具列',
  line: '邊界',
  text: '文字',
  mut: '輔助文字',
  accent: '強調色',
  sel: '選取底色',
  green: '成功提示',
}
const defaultAccent = {
  sky: ['#175a9d', '#9dceff'],
  lagoon: ['#106958', '#84dbc4'],
  rose: ['#a0325f', '#f8b7cf'],
  amber: ['#8f5011', '#ffcc90'],
  violet: ['#6944b4', '#c6b4ff'],
}
export const defaultStudioColors = (mode: 'light' | 'dark', tone: Layout['accent']) => {
  const light = mode === 'light'
  const accent = defaultAccent[tone][light ? 0 : 1]
  const colors = light
    ? {
        bg: '#ffffff',
        side: '#f6f6fb',
        rail: '#f0eff7',
        line: '#dedfec',
        text: '#28293d',
        mut: '#686d83',
        sel: '#ebe5ff',
        green: '#15826d',
      }
    : {
        bg: '#10121e',
        side: '#141625',
        rail: '#10111c',
        line: '#292c40',
        text: '#e6e7f5',
        mut: '#9ba0bb',
        sel: '#302b4c',
        green: '#79d7bd',
      }
  if (tone !== 'violet') {
    colors.sel =
      '#' +
      [1, 3, 5]
        .map((i) =>
          Math.round(
            parseInt(accent.slice(i, i + 2), 16) * 0.17 +
              parseInt(colors.side.slice(i, i + 2), 16) * 0.83,
          )
            .toString(16)
            .padStart(2, '0'),
        )
        .join('')
  }
  return { ...colors, accent }
}
let last: Layout['colors'] | undefined, lastMode: boolean | undefined
export function paintStudio(colors: Layout['colors'], light: boolean) {
  if (last === colors && light === lastMode) return
  last = colors
  lastMode = light
  const active = colors?.[light ? 'light' : 'dark']
  for (const key of Object.keys(studioColors) as (keyof typeof studioColors)[]) {
    const val = active?.[key]
    if (val) document.body.style.setProperty('--' + key, val)
    else document.body.style.removeProperty('--' + key)
  }
}

export function contrast(a: string, b: string) {
  function luminance(hex: string) {
    return [1, 3, 5].reduce((v, c, i) => {
      const n = parseInt(hex.slice(c, c + 2), 16) / 255
      return v + [0.2126, 0.7152, 0.0722][i] * (n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4)
    }, 0.05)
  }
  const x = luminance(a),
    y = luminance(b)
  return Math.max(x, y) / Math.min(x, y)
}
