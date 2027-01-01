export const widths = [1440, 768, 390] as const
export const minWidth = 240
export const maxWidth = 3840
export const validWidth = (px: number) => Number.isInteger(px) && px >= minWidth && px <= maxWidth
export function frameSize(mode: number, custom: number, bounds: { w: number; h: number }) {
  const viewport = mode === 4 && validWidth(custom) ? custom : (widths[mode] ?? bounds.w)
  const factor = Math.min(1, bounds.w / Math.max(1, viewport))
  return {
    viewport,
    factor,
    height: factor > 0 ? Math.ceil(bounds.h / factor) : 0,
    left: Math.max(0, (bounds.w - viewport * factor) / 2),
  }
}
