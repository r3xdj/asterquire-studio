import { z } from 'zod'
import * as site from './blog-v1'
import { monthOf } from './site-data'
export const stickies = z
  .object({
    intro: z.string().max(300),
    notes: z
      .array(
        z
          .object({
            id: z.string().regex(/^[a-z0-9][a-z0-9_-]{0,63}$/),
            date: z
              .string()
              .regex(/^\d{4}-\d{2}-\d{2}$/)
              .refine(
                (v) => !isNaN(Date.parse(v)) && new Date(v).toISOString().slice(0, 10) === v,
                '請使用有效日期',
              ),
            state: z.enum(['draft', 'public', 'archived']),
            text: z
              .string()
              .max(5000)
              .refine((s) => !!s.trim(), '請寫一點內容'),
            title: z.string().max(100).optional(),
            label: z.string().max(40).optional(),
            pinned: z.boolean().optional(),
            color: z.enum(['violet', 'sky', 'rose', 'mint', 'sand']).optional(),
          })
          .strict(),
      )
      .refine((rows) => new Set(rows.map((n) => n.id)).size === rows.length, '便利貼 ID 不可重複'),
  })
  .strict()
export const articleSchema = site.articleSchema.extend({
  tags: z
    .union([z.array(z.string().trim().min(1).max(32)), z.string().trim().min(1).max(32)])
    .nullish(),
})
export const pages = site.pages
const link = z.string().refine((s) => {
  if (!s || /[\x00-\x20\\]/.test(s)) return false
  if (/^\/(?!\/)|^#[^\s#]+$/.test(s)) return true
  try {
    return /^https?:\/\//i.test(s) && !!new URL(s).hostname
  } catch {
    return false
  }
}, '請使用 http(s) 網址、站內 / 路徑或錨點')
const avatar = z.union([
  link,
  z
    .string()
    .regex(
      /^(?:data:image\/(?:svg\+xml|png|webp|gif|jpe?g|avif)(?:;base64)?,.+|(?:\.\/)?[\p{L}\p{N}_.\/-]+|)$/iu,
    ),
])
const required = z.string().trim().min(1, '不可空白')
export const about = site.about.extend({
  avatar,
  socials: z.object({
    GitHub: z.union([link, z.literal('')]),
    YouTube: z.union([link, z.literal('')]),
    Instagram: z.union([link, z.literal('')]),
    LinkedIn: z.union([link, z.literal('')]),
  }),
})

const tags = site.tags
const entry = site.entry.extend({
  date: z.string().refine((s) => !!monthOf(s), '日期需以 YYYY/MM 或 YYYY-MM 開頭'),
  title: required,
})
const timelineGroup = site.timeline.shape.groups.unwrap().element.extend({ items: z.array(entry) })
export const timeline = site.timeline
  .extend({
    groups: z.array(timelineGroup).optional(),
    certificate: z.array(entry).optional(),
    competition: z.array(entry).optional(),
    activity: z.array(entry).optional(),
  })
  .refine((v) => v.groups || v.certificate || v.competition || v.activity, '缺少經歷清單')

// The first beta checkout renders three fixed lists and restricts categories.
const legacyCategories = {
  competition: z.enum(['cyber', 'oi', 'math', 'physics', 'dev']),
  activity: z.enum(['conference', 'camp', 'workshop', 'other']),
}
export const legacyTimeline = z.object({
  groups: z.never().optional(),
  certificate: z.array(entry),
  competition: z.array(entry.extend({ category: legacyCategories.competition })),
  activity: z.array(entry.extend({ category: legacyCategories.activity })),
})

const groups = <T extends z.ZodType>(item: T) =>
  z.object({
    groups: z
      .array(
        z.object({
          id: z
            .string()
            .min(1)
            .refine((s) => !/[#\s]/.test(s), '群組 ID 不可含空格或 #'),
          title: z.string(),
          items: z.array(item),
        }),
      )
      .superRefine((items, ctx) => {
        const seen = new Set<string>()
        items.forEach(({ id }, i) => {
          if (seen.has(id)) ctx.addIssue({ code: 'custom', path: [i, 'id'], message: '群組 ID 重複' })
          seen.add(id)
        })
      }),
  })

export const projects = groups(
  z.object({
    title: z.string(),
    relatedArticles: site.projects.shape.groups.element.shape.items.element.shape.relatedArticles,
    icon: site.projects.shape.groups.element.shape.items.element.shape.icon,
    kind: z.string(),
    description: z.string(),
    details: z.string().optional(),
    links: z.array(z.object({ label: required, url: link })).default([]),
    note: z.string().optional(),
  }),
)

export const resources = groups(
  z.object({
    title: z.string(),
    url: link,
    kind: z.string(),
    badge: z.string().optional(),
    description: z.string().optional(),
    note: z.string().optional(),
  }),
)

const progress = site.progress
export const goals = groups(
  z.object({
    title: z.string(),
    period: z.string(),
    status: z.string(),
    achieved: z.boolean().optional(),
    tags,
    progress: progress
      .refine(({ completed, total }) => completed <= total, {
        path: ['completed'],
        message: '完成數超過總數',
      })
      .optional(),
    tasks: z
      .array(
        progress.extend({ title: z.string() }).refine(({ completed, total }) => completed <= total, {
          path: ['completed'],
          message: '完成數超過總數',
        }),
      )
      .optional(),
  }),
)

export const links = z.object({
  friends: z.array(
    z.object({
      name: z.string().min(1),
      link,
      avatar: avatar.optional(),
      descr: z.string().optional(),
    }),
  ),
})
