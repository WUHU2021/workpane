import type { z } from 'zod'
import type { workspaceLifecycleInput, updateContentInput } from './organization-input.js'
import type { publishInput, workspaceInput } from './store.js'
import type { artifactSchema } from './experience/catalog.js'
import type { experienceSchemas } from './experience/contracts.js'
import type { taskCreate, taskState, taskUpdate } from './tasks/inputs.js'

export type WorkspaceCreate = z.input<typeof workspaceInput>
export type WorkspaceId = z.output<typeof workspaceLifecycleInput>['workspaceId']
export type ContentId = z.output<typeof updateContentInput>['contentId']
export type ContentPublication = z.input<typeof publishInput>
export type ExperienceRevision = z.output<(typeof experienceSchemas)['experience-state-read']>
export type ExperienceArtifact = z.output<typeof artifactSchema>
export type ExperienceField = ExperienceArtifact['stateSchema']['fields'][number]
export type HostAction = ExperienceArtifact['actions'][number]
export type ExperienceState = Record<string, unknown>
export type TaskState = z.output<typeof taskState>
export type TaskMutation = z.output<typeof taskCreate> | z.output<typeof taskUpdate>
export type TaskPostponement = NonNullable<z.output<typeof taskUpdate>['deferred']>
export type TaskCompletionSnapshot = { state: TaskState; version: number }
