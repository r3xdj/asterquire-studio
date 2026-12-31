import { manual } from './handbook.mjs'
import translations from '../src/ui/i18n/handbook.en.json' with { type: 'json' }

// Read every referenced image path through the normal F1 build pipeline.
// A no-op emitter avoids embedding PNGs or writing files during a type check.
const chapters = manual(() => {})
if(chapters.filter(c=>c.html.includes('guideFigure')).length<4) throw Error('Incomplete offline illustrations')
const missing = chapters.filter(({ title }) => {
  const entry = translations[title]
  return !Array.isArray(entry) || !entry[0]?.trim() || !entry[1]?.trim()
})
if (missing.length) throw Error('Missing English handbook entries: ' + missing.map(c=>c.title).join(', '))
console.log('F1: ' + chapters.length + ' chapters with English summaries')
