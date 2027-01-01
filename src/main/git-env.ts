import { activeApp, appEnvironment } from './app-session'
// The chosen worktree owns Git's repository, index and object storage.
// Keep the author's identity, SSH agent and global Git preferences.
export function gitEnvironment(): NodeJS.ProcessEnv {
  const account = activeApp()
  if (account) return appEnvironment(account)
  const env: NodeJS.ProcessEnv = { ...process.env, GIT_TERMINAL_PROMPT: '0' }
  for (const key of Object.keys(env)) {
    if (
      /^GIT_(DIR|WORK_TREE|INDEX_FILE|COMMON_DIR|OBJECT_DIRECTORY|ALTERNATE_OBJECT_DIRECTORIES|PREFIX|NAMESPACE|SHALLOW_FILE|QUARANTINE_PATH)$/i.test(
        key,
      )
    )
      delete env[key]
  }
  return env
}
