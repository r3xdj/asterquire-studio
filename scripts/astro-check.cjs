// Started by the trusted desktop host, with an isolated snapshot as cwd.
const fs = require('node:fs')
const path = require('node:path')
const { fileURLToPath } = require('node:url')

async function run() {
  const root = process.cwd()
  const { AstroCheck } = require('@astrojs/language-server/dist/check.js')
  const config = ['tsconfig.json', 'jsconfig.json'].find((f) => fs.existsSync(f))
  if (!config) {
    const astro = fs.existsSync('node_modules/astro/tsconfigs/base.json')
    fs.writeFileSync(
      'tsconfig.json',
      JSON.stringify({
        ...(astro ? { extends: 'astro/tsconfigs/base' } : {}),
        compilerOptions: {
          target: 'ESNext',
          module: 'ESNext',
          moduleResolution: 'Bundler',
          allowJs: true,
          skipLibCheck: true,
          noEmit: true,
          resolveJsonModule: true,
          jsx: 'preserve',
          types: [],
        },
        include: ['src/**/*', 'scripts/**/*', 'astro.config.mjs', 'studio-env.d.ts'],
      }),
    )
    fs.writeFileSync(
      'studio-env.d.ts',
      (astro ? '/// <reference types="astro/client" />\n' : '') +
        '/// <reference path="' +
        require
          .resolve('@types/node/package.json')
          .replace(/package\.json$/, 'index.d.ts')
          .replaceAll('\\', '/') +
        '" />\n',
    )
  }
  const checker = new AstroCheck(root, require.resolve('typescript'), config || 'tsconfig.json')
  const result = await checker.lint({})
  const issues = []
  for (const { fileUrl, errors } of result.fileResult) {
    const file = path.relative(root, fileURLToPath(fileUrl)).split(path.sep).join('/')
    if (
      file.startsWith('../') ||
      path.isAbsolute(file) ||
      file.startsWith('node_modules/') ||
      file === 'studio-env.d.ts'
    )
      continue
    for (const d of errors) {
      const { start, end } = d.range
      issues.push({
        path: file,
        level: Math.min(d.severity || 1, 3),
        code: String(d.code ?? ''),
        message: d.message
          .replaceAll(root, '.')
          .replaceAll(root.replaceAll('\\', '/'), '.')
          .slice(0, 1200),
        line: start.line + 1,
        column: start.character + 1,
        lastLine: end.line + 1,
        lastColumn: end.character + 1,
      })
    }
  }
  issues.sort(
    (a, b) =>
      a.level - b.level || a.path.localeCompare(b.path) || a.line - b.line || a.column - b.column,
  )
  if (result.status !== 'completed' || !result.fileChecked) throw Error('no files')
  return {
    checked: result.fileChecked,
    generated: !config,
    issues: issues.slice(0, 500),
    total: issues.length,
  }
}
run()
  .then((report) => process.send(report, () => process.exit(0)))
  .catch(() => process.exit(1))
