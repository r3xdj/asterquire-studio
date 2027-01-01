// Release notes also appear before a workspace is attached. Keep that
// exception limited to the project's GitHub pages, including the sign-in guide.
export function releaseLink(value: string) {
  try {
    const url = new URL(value)
    if (url.origin !== 'https://github.com' || url.username || url.password) return
    if (
      /^\/(?:r3xdj\/(?:asterquire-studio|astro-theme-asterquire)|apps\/asterquire-studio)(?:\/|$)/.test(url.pathname) ||
      url.pathname === '/login/device'
    ) return url.href
  } catch {
    return
  }
}
