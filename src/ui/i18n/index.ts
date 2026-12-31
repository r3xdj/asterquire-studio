import defaults from './defaults.json'
import { shortcutLabel } from '../../shared/platform'
import ui from './interface.en.json'
import common from './en.json'

import books from './books.en.json'
import writing from './writing.en.json'
import operations from './operations.en.json'
import design from './design.en.json'
import tour from './tour.en.json'
const english: Record<string, string> = {
  ...writing,
  ...operations,
  ...books,
  ...design,
  ...ui,
  ...common,
  ...tour,
}
export const isEnglish = () => locale === 'en'
const key = 'asterquire.interfaceLanguage'
export function languageChoice() {
  try {
    const saved = localStorage.getItem(key)
    if (saved === 'zh-TW' || saved === 'en') return saved
  } catch {
    /* Source-only renderers need no storage */
  }
  return ''
}

const current = () => ((languageChoice() || defaults.language) === 'en' ? 'en' : 'zh-TW')
let locale = current()
if (typeof document !== 'undefined') document.documentElement.lang = locale
export function setLanguage(value: string) {
  if (value === 'en' || value === 'zh-TW') localStorage.setItem(key, value)
  else localStorage.removeItem(key)
  locale = current()
  document.documentElement.lang = locale
}
export function tr(value: string): string {
  if (locale !== 'en' || !value) return value
  const key = value.trim().replace(/\s+/g, ' ')
  if (!Object.hasOwn(english, key)) return value
  return value.replace(value.trim(), () => english[key])
}

// Capability IDs stay unchanged in the project contract and are translated only for display.
export function schemaLabel(schema: string) {
  return schema.split(' · ').map(tr).join(' · ')
}

// Only the JSX literal translation pass calls this function. User documents
// and editable settings must never undergo platform-specific substitutions.
export function interfaceLabel(value: string) {
  return shortcutLabel(tr(value),typeof window !== 'undefined' && !!window.studio?.mac)
}
