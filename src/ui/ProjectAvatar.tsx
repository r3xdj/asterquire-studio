import { useEffect, useState } from 'react'
import { api, useStudio } from './studio'

// Only load the current project's own assets. Do not request third-party URLs in the editor.
export function ProjectAvatar({
  className,
  source,
  alt = '',
}: {
  className?: string
  source?: string
  alt?: string
}) {
  const s = useStudio()
  const project = s.project
  const path = source || s.identity.avatar
  const [image, setImage] = useState<{ project: typeof project; path: string; url: string }>()
  useEffect(() => {
    let active = true
    const match = /^\/img\/([^?#]+)/.exec(path)
    if (!project?.trusted || !match) return
    let name: string
    try {
      name = decodeURIComponent(match[1])
    } catch {
      return
    }
    if (name.split('/').some((s) => !s || s === '.' || s === '..' || s.includes('\\'))) return
    void api('image', { path: 'source/about/index.md', name, global: true, thumbnail: true })
      .then((url) => {
        if (active) setImage({ project, path, url })
      })
      .catch(() => {
        if (active) setImage(undefined)
      })
    return () => {
      active = false
    }
  }, [project, path])
  return (
    <img
      className={className}
      src={(image && image.project === project && image.path === path && image.url) || './asterquire.png'}
      alt={alt}
    />
  )
}
