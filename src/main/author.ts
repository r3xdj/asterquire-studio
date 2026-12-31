import fs from 'node:fs'
import { inside, atomic, read } from './store'

// Install one extra local route in the disposable dev tree only. Public routes,
// reader forms, encrypted bundles, RSS and the production check remain untouched.
export function installAuthorPage(dir: string, key: string) {
  const page = inside(dir, 'src/pages/[...slug].astro')
  const script = inside(dir, 'scripts/seal-posts.mjs')
  if (!fs.existsSync(page) || !fs.existsSync(script)) return ''
  // Series planning adds a second import after getStaticPaths.
  const original = read(page).replace(/(\bfrom\s+["'])\.\.\//g, '$1../../')
  const source = read(script)
  const start = original.indexOf('export async function getStaticPaths()')
  const end = original.indexOf('const isFragment =')
  const cut = source.indexOf('export async function sealProtectedPosts')
  if (start < 0 || end <= start || cut < 0 || !source.slice(0, cut).includes('function embedImages('))
    return ''
  // Reuse the Blog's exact local image resolver and renderer, with no access
  // to the password table. Only execute this adapter for a localhost request.
  const helper = 'author-' + key + '.mjs'
  const prefix = 'studio-' + key
  const helperPath = inside(dir, 'scripts/' + helper)
  const mirror = inside(dir, 'src/pages/' + prefix + '/[...slug].astro')
  const helperText =
    source.slice(0, cut) + '\nexport {embedImages,protectedArticles,readArticle,renderMarkdown};\n'
  const pageText =
    original.slice(0, start) +
    `
import { getLinkResolver } from '../../lib/content';
import { embedImages, protectedArticles, readArticle, renderMarkdown } from '../../../scripts/${helper}';
export async function getStaticPaths() {
  if (!import.meta.env.DEV) return [];
  return [...protectedArticles()].map(entry=>({ params:{slug:entry.slug},props:{entry} }));
}
if (!import.meta.env.DEV || !['localhost','127.0.0.1','[::1]'].includes(Astro.url.hostname))return new Response(null,{status:404});
Astro.response.headers.set('Cache-Control','no-store');
Astro.response.headers.set('Referrer-Policy','no-referrer');
Astro.response.headers.set('X-Robots-Tag','noindex, nofollow');
const {entry}=Astro.props;
const {body}=readArticle(entry.file);
const content=renderMarkdown(body,entry.slug,await getLinkResolver());
const metadata=(await getRoutedPosts()).find(item=>item.slug===entry.slug && item.locked);
if(!metadata)return new Response(null,{status:404});
const post:Post={...metadata, ...content, html:embedImages(content.html,entry),description:'',listed:false};
` +
    original
      .slice(end)
      .replace(
        'post.locked ? <LockedPost {...post.locked} />',
        'post.locked ? <article class="prose" id="article-content" data-studio-author set:html={post.html} />',
      )
      .replace('<span>密碼保護</span>', '<span>作者預覽</span>')
  if (!pageText.includes('data-studio-author')) return ''
  for (const [file, text] of [
    [helperPath, helperText],
    [mirror, pageText],
  ]) {
    if (!fs.existsSync(file)) atomic(file, text, null)
    else if (read(file) !== text) atomic(file, text)
  }
  return '/' + prefix
}
