// Shared validation contract with Asterquire Theme.
import { z } from 'zod';
const siteUrl = z.url({protocol:/^https?$/}).refine(value => {
  const url = new URL(value);
  return !url.username && !url.password && !url.search && !url.hash && url.pathname === '/';
}, 'Use an origin for siteUrl. Set the subdirectory in base.');
const basePath = z.string().regex(/^\/(?:[A-Za-z0-9_-]+\/)*$/);
const id = z.string().regex(/^[A-Za-z0-9_=-]*$/);
const giscus = z.object({
  repo: z.string().regex(/^(?:[A-Za-z0-9-]+\/[\w.-]+)?$/),
  repoId: id, categoryId: id,
  lang: z.enum(['zh-TW','en','auto']),
  mapping: z.enum(['pathname','title','url']),
}).refine(({repo,repoId,categoryId}) => !!repo === !!repoId && !!repoId === !!categoryId,
  'Set all three Giscus identifiers or leave them all empty.');
export const serviceSchema = z.object({
  siteUrl,
  base: basePath,
  icon: z.string().regex(/^\/(?!\/)[^\\<>"\s]+$/),
  contributions: z.union([z.literal(''), z.url({protocol:/^https$/}).refine(url => url.includes('{theme}'))]),
  giscus,
  readerKey: z.string().min(1).optional(),
  themeKey: z.string().min(1).optional(),
});
