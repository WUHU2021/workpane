// @ts-check
import { z } from 'zod'
import { isWorkspaceEmoji, workspaceIconPresets } from './workspace-icons.js'

export const title = z.string().trim().min(1).max(180)
export const folderId = z.uuid().nullable()
const workspace = { workspaceId: z.uuid() }
const content = { ...workspace, contentId: z.uuid() }
const folder = { ...workspace, folderId: z.uuid() }
const flag = z
  .union([z.boolean(), z.enum(['true', 'false']).transform((value) => value === 'true')])
  .default(false)
const pageNumber = z
  .union([z.number(), z.string().regex(/^\d+$/).transform(Number)])
  .pipe(z.number().int().safe())
export const listWorkspacesInput = z
  .object({
    query: z.string().max(180).default(''),
    status: z.enum(['active', 'archived', 'all']).default('active'),
    offset: z.number().int().safe().min(0).max(99_999_999).default(0),
  })
  .strict()
export const workspaceLifecycleInput = z
  .object({
    ...workspace,
    action: z.enum(['archive', 'restore']),
  })
  .strict()
export const listContentsInput = z
  .object({
    ...workspace,
    folderId: z.union([folderId, z.literal('root').transform(() => null)]).optional(),
    search: z.string().trim().max(180).optional(),
    sortBy: z.enum(['createdAt', 'updatedAt', 'name']).default('updatedAt'),
    sortDirection: z.enum(['asc', 'desc']).default('desc'),
    includeArchived: flag,
    includeTrash: flag,
    offset: pageNumber.pipe(z.number().min(0)).default(0),
    limit: pageNumber.pipe(z.number().min(1).max(200)).default(100),
  })
  .strict()
export const updateContentInput = z
  .object({ ...content, title: title.optional(), folderId: folderId.optional() })
  .strict()
export const contentLifecycleInput = z
  .object({
    ...content,
    action: z.enum(['archive', 'trash', 'restore']),
    clearHome: z.boolean().default(false),
  })
  .strict()
const workspaceIcon = z.discriminatedUnion('kind', [
  z
    .object({
      kind: z.literal('emoji'),
      value: z.string().trim().max(32).refine(isWorkspaceEmoji, '请输入一个 Emoji。'),
    })
    .strict(),
  z.object({ kind: z.literal('preset'), value: z.enum(workspaceIconPresets) }).strict(),
])
export const updateWorkspaceInput = z
  .object({
    ...workspace,
    homeContentId: z.uuid().nullable().optional(),
    icon: workspaceIcon.nullable().optional(),
  })
  .strict()
  .refine(
    (input) => input.homeContentId !== undefined || input.icon !== undefined,
    '请指定要更新的工作空间属性。',
  )
export const manageFolderInput = z.discriminatedUnion('action', [
  z
    .object({
      ...workspace,
      action: z.literal('create'),
      name: title,
      parentId: folderId.default(null),
    })
    .strict(),
  z.object({ ...folder, action: z.literal('rename'), name: title }).strict(),
  z.object({ ...folder, action: z.literal('move'), parentId: folderId }).strict(),
  z.object({ ...folder, action: z.literal('delete') }).strict(),
])
