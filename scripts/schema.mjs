// Only run against a reviewed, checked-in Blog contract. Never import workspace code.
import ts from 'typescript'
import { readFileSync, writeFileSync } from 'node:fs'
import { format } from 'prettier'
const text = readFileSync(new URL('../contracts/blog-fiction.txt', import.meta.url), 'utf8')
const source = ts.createSourceFile('content.config.ts', text, ts.ScriptTarget.Latest, true)
const declarations = new Map()
for (const statement of source.statements) {
  if (!ts.isVariableStatement(statement)) continue
  for (const variable of statement.declarationList.declarations)
    declarations.set(variable.name.getText(source), variable.initializer)
}
let generated =
  "// Generated from contracts/blog-fiction.txt by scripts/schema.mjs.\nimport {z} from 'zod'\nimport {catalog} from './profile-icons'\nimport {projectIconKind} from './project-icon'\n"
for (const name of [
  'articleMetadata',
  'articleSchema',
  'pages',
  'about',
  'tags',
  'entry',
  'timelineFilters',
  'timeline',
  'groups',
  'projects',
  'resources',
  'progress',
  'goals',
  'links',
]) {
  const expr = declarations.get(name)
  const body =
    ts.isCallExpression(expr) && expr.expression.getText(source) === 'defineCollection'
      ? expr.arguments[0].properties.find((p) => p.name.getText(source) === 'schema')?.initializer
      : expr
  if (!body) throw Error('Missing schema: ' + name)
  generated += 'export const ' + name + ' = ' + body.getText(source) + '\n'
}
const out = new URL('../src/shared/blog-v1.ts', import.meta.url)
const rendered = await format(generated, {
  parser: 'typescript',
  semi: false,
  singleQuote: true,
  printWidth: 104,
})
if (process.argv.includes('--write')) writeFileSync(out, rendered)
else if (readFileSync(out, 'utf8').replaceAll('\r\n', '\n') !== rendered)
  throw Error(
    'Blog contract changed. Review contracts/blog-fiction.txt and regenerate with node scripts/schema.mjs --write',
  )
