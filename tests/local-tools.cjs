const { randomUUID } = require('node:crypto')
const { execFileSync } = require('node:child_process')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')

// The caller owns and removes the temporary directory, including the mock CLI.
function localTools(tempDir) {
  const parent = fs.realpathSync.native(process.env.RUNNER_TEMP || os.tmpdir())
  const dir = fs.realpathSync.native(tempDir)
  const relative = path.relative(parent, dir)
  if (!relative || relative.startsWith('..') || path.isAbsolute(relative))
    throw Error('Expected a disposable directory inside the system temp folder')
  const home = fs.mkdtempSync(path.join(dir, 'home-'))
  const env = { ...process.env }
  const current = env.PATH || env.Path
  for (const key of Object.keys(env)) {
    if (/^(?:GIT_|GH_|GITHUB_|SSH_|PATH$|EMAIL$|HOME$|USERPROFILE$|XDG_CONFIG_HOME$)/i.test(key))
      delete env[key]
  }
  const user = 'u' + randomUUID().replaceAll('-', '')
  Object.assign(env, {
    HOME: home,
    USERPROFILE: home,
    XDG_CONFIG_HOME: home,
    GH_CONFIG_DIR: home,
    GIT_CONFIG_NOSYSTEM: '1',
    GIT_CONFIG_GLOBAL: path.join(home, '.gitconfig'),
    GIT_TERMINAL_PROMPT: '0',
    GIT_ALLOW_PROTOCOL: 'file',
    PATH: home + path.delimiter + current,
    ASTERQUIRE_OFFLINE: '1',
    LOCAL_CLI_USER: user,
  })
  const options = { cwd: home, env, windowsHide: true }
  for (const [key, value] of [
    ['user.name', user],
    ['user.email', user + '@example.invalid'],
  ])
    execFileSync('git', ['config', '--global', key, value], options)
  if (process.platform === 'win32') {
    // Use a native executable because the application never invokes gh through a shell.
    const compiler = path.join(
      process.env.SystemRoot,
      'Microsoft.NET',
      'Framework64',
      'v4.0.30319',
      'csc.exe',
    )
    fs.writeFileSync(
      path.join(home, 'cli.cs'),
      [
        'using System; class Cli { static int Main(string[] a) {',
        'if (a[0] == "api" && Environment.GetEnvironmentVariable("LOCAL_CLI_OFFLINE") == "1")',
        '{ Console.Error.WriteLine("dial tcp"); return 1; }',
        'if (a[0] == "--version") Console.WriteLine("gh version " + Environment.Version);',
        'else if (a[0] == "api" && a[1] == "user" || a[0] == "config")',
        'Console.WriteLine(Environment.GetEnvironmentVariable("LOCAL_CLI_USER"));',
        'else return 1; return 0; }}',
      ].join('\n'),
    )
    execFileSync(compiler, ['/nologo', '/out:gh.exe', 'cli.cs'], options)
  } else {
    fs.writeFileSync(
      path.join(home, 'gh'),
      [
        '#!/bin/sh',
        'if [ "$1" = api ] && [ "$LOCAL_CLI_OFFLINE" = 1 ]; then echo "dial tcp" >&2; exit 1; fi',
        'case "$1 $2" in',
        '"--version " ) echo "gh version 2" ;;',
        '"api user"|"config get") echo "$LOCAL_CLI_USER" ;;',
        '*) exit 1 ;; esac',
      ].join('\n'),
      { mode: 0o700 },
    )
  }
  return env
}
exports.localTools = localTools
