const fs = require('node:fs')
const path = require('node:path')

// POSIX npm installs .bin/astro as a symlink. Our isolated copies deliberately
// skip all links. Recreate only this known command, relative to the copy.
function restoreAstroBin(root) {
  if (process.platform === 'win32') return
  const modules = path.join(root, 'node_modules')
  const cli = path.join(modules, 'astro/bin/astro.mjs')
  const bin = path.join(modules, '.bin')
  if (!fs.lstatSync(cli).isFile()) throw Error('副本缺少 Astro CLI')
  fs.mkdirSync(bin, { recursive: true })
  const command = path.join(bin, 'astro')
  if (!fs.lstatSync(command, { throwIfNoEntry: false }))
    fs.symlinkSync(path.relative(bin, cli), command)
}

module.exports = { restoreAstroBin }
