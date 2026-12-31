// Local author rehearsal. Never use a Git clone, shared index or linked node_modules.
const fs = require('node:fs')
const path = require('node:path')
const { execFileSync, spawn } = require('node:child_process')
const home = path.resolve(__dirname, '..')
const marker = 'Asterquire Studio practice v1\n'
const sourceFiles = [
  'src',
  'scripts',
  'assets',
  'source/about',
  'source/projects',
  'source/resources',
  'source/links',
  'source/goals',
  'source/stickies',
  'source/public',
  'source/img',
  'source/_posts',
  'source/_works',
  'source/_collections/library.json',
  'LICENSE',
  'astro.config.mjs',
  'package.json',
  'package-lock.json',
  '.node-version',
  'node_modules',
]
function regular(file, dir = false) {
  const info = fs.lstatSync(file, { throwIfNoEntry: false })
  if (!info || (dir ? !info.isDirectory() : !info.isFile())) throw Error('缺少一般檔案或目錄 · ' + file)
}
function prepare(base, source) {
  const blog = path.join(base, 'Blog')
  const profile = path.join(base, 'profile')
  const ready = path.join(base, 'practice.txt')
  const env = { ...process.env }
  for (const key of Object.keys(env))
    if (/^(GIT_|ELECTRON_RUN_AS_NODE|ASTERQUIRE_)/i.test(key)) delete env[key]
  Object.assign(env, {
    GIT_CONFIG_NOSYSTEM: '1',
    GIT_CONFIG_GLOBAL: path.join(base, 'gitconfig'),
    GIT_TERMINAL_PROMPT: '0',
    GIT_ALLOW_PROTOCOL: 'file',
    ASTRO_TELEMETRY_DISABLED: '1',
  })
  const git = (...args) =>
    execFileSync('git', args, {
      cwd: blog,
      windowsHide: true,
      env,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    }).trim()
  const args = ['--user-data-dir=' + profile, '.', '--asterquire-practice']
  const existing = fs.lstatSync(base, { throwIfNoEntry: false })
  if (existing) {
    regular(base, true)
    if (source) throw Error('演練副本已存在，不會覆寫。請用 npm run practice 繼續。')
    regular(ready)
    if (fs.readFileSync(ready, 'utf8') !== marker) throw Error('無法驗證演練副本')
  } else {
    if (!source) throw Error('初次請指定本機 Blog，例如 npm run practice -- "../my-site"')
    const from = fs.realpathSync.native(source)
    for (const name of [
      'node_modules/astro/bin/astro.mjs',
      'src/content.config.ts',
      'scripts/dev.mjs',
      'astro.config.mjs',
    ])
      regular(path.join(from, name))
    regular(path.join(from, 'source'), true)
    for (const entry of sourceFiles) {
      const p = path.join(from, entry)
      const rel = path.relative(p, base)
      if (!rel || (!rel.startsWith('..' + path.sep) && rel !== '..' && !path.isAbsolute(rel)))
        throw Error('演練目錄不可位於複製來源內')
    }
    fs.mkdirSync(base, { mode: 0o700 })
    fs.mkdirSync(blog)
    fs.mkdirSync(profile, { mode: 0o700 })
    fs.writeFileSync(path.join(base, 'gitconfig'), '[user]\nname = Asterquire Practice\nemail = practice@localhost.invalid\n')
    console.log('建立本機演練副本，包含網站程式、公開文章、書目、便利貼看板、素材及相依套件。')
    for (const entry of sourceFiles) {
      const origin = path.join(from, entry)
      if (!fs.existsSync(origin)) continue
      fs.cpSync(origin, path.join(blog, entry), {
        recursive: true,
        force: false,
        errorOnExist: true,
        filter: (f) => {
          const name = path.basename(f)
          if (
            /^(\.git|\.env(?:\..*)?|\.npmrc|\.post-passwords\.json|_protected|_drafts|\.astro|\.vite|\.cache)$/i.test(
              name,
            )
          )
            return false
          const info = fs.lstatSync(f)
          return info.isDirectory() || info.isFile()
        },
      })
    }
    require('./astro-bin.cjs').restoreAstroBin(blog)
    fs.writeFileSync(
      path.join(blog, '.gitignore'),
      'node_modules/\ndist/\n.astro/\n.generated-assets/\n.env*\n.npm-cache/\n',
    )
    git('init', '--quiet', '-b', 'main')
    git('config', 'user.name', 'Asterquire Practice')
    git('config', 'user.email', 'practice@localhost.invalid')
    git('config', 'core.autocrlf', 'false')
    git('add', '--all')
    git('commit', '--quiet', '-m', 'Initial practice copy')
    fs.writeFileSync(ready, marker, { flag: 'wx' })
  }
  for (const folder of [blog, profile, path.join(blog, '.git')]) regular(folder, true)
  regular(path.join(base, 'gitconfig'))
  if (
    git('remote') ||
    fs.realpathSync.native(git('rev-parse', '--show-toplevel')) !== fs.realpathSync.native(blog)
  )
    throw Error('演練副本的 Git 已變動，請使用沒有遠端的獨立副本')
  return { blog, profile, args, env, git }
}

function practiceOptions(argv) {
  const { values, positionals } = require('node:util').parseArgs({
    args: argv,
    options: { name: { type: 'string' }, tour: { type: 'boolean' } },
    allowPositionals: true,
  })
  if (positionals.length > 1) throw Error('請將 Blog 路徑以引號括起')
  const name = values.name
  if (name !== undefined && !/^[a-z0-9][a-z0-9_-]{0,39}$/.test(name))
    throw Error('演練名稱限 1 到 40 個小寫英文字母、數字、連字號或底線，開頭請用字母或數字')
  return { folder: name ? 'practice-' + name : 'practice', source: positionals[0], tour: values.tour }
}

if (require.main === module) {
  try {
    const { folder, source, tour } = practiceOptions(process.argv.slice(2))
    const out = path.join(require('node:os').homedir(), 'Asterquire Practice')
    if (!fs.existsSync(out)) fs.mkdirSync(out,{mode:0o700})
    regular(out, true)
    const base = path.join(out, folder)
    const { blog, args, env } = prepare(base, source)
    console.log('本機演練 · ' + blog)
    if (tour) args.push('--asterquire-tour')
    const child = spawn(require('electron'), args, { cwd: home, env, stdio: 'inherit' })
    child.on('exit', (code) => {
      process.exitCode = code ?? 1
    })
    child.on('error', (err) => {
      console.error(err.message)
      process.exitCode = 1
    })
  } catch (error) {
    console.error(error.message)
    process.exitCode = 1
  }
}
module.exports = { prepare, practiceOptions }
