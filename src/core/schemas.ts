import { z } from 'zod';

function isValidCalendarDate(value: string): boolean {
  const parts = value.split('-');
  if (parts.length !== 3) {
    return false;
  }
  const year = Number(parts[0]);
  const month = Number(parts[1]);
  const day = Number(parts[2]);
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) {
    return false;
  }
  const utc = new Date(Date.UTC(year, month - 1, day));
  return (
    utc.getUTCFullYear() === year &&
    utc.getUTCMonth() === month - 1 &&
    utc.getUTCDate() === day
  );
}

/** ISO calendar date string (`YYYY-MM-DD`) validated against the real calendar. */
export const IsoDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Expected YYYY-MM-DD date')
  .refine(isValidCalendarDate, 'Invalid calendar date');

/** Lowercase URL-safe slug (`^[a-z0-9][a-z0-9-]*$`). */
export const SlugSchema = z
  .string()
  .regex(/^[a-z0-9][a-z0-9-]*$/, 'Expected lowercase URL-safe slug');

/** Task identifier (`T-NNN`, minimum 3 digits). */
export const TaskIdSchema = z
  .string()
  .regex(/^T-\d{3,}$/, 'Expected task ID like T-001');

/** Architecture Decision Record identifier (`ADR-NNN`, minimum 3 digits). */
export const AdrIdSchema = z
  .string()
  .regex(/^ADR-\d{3,}$/, 'Expected ADR ID like ADR-001');

export const StorageModeSchema = z.enum(['in-repo', 'shadow', 'shadow-symlink']);
export type StorageMode = z.infer<typeof StorageModeSchema>;

export const ConfigDefaultsSchema = z.object({
  port: z.number().int().min(1).max(65535).default(4747),
  shadowRoot: z.string().min(1).default('~/.hangar/shadow'),
  archiveOnDone: z.boolean().default(true),
});
export type ConfigDefaults = z.infer<typeof ConfigDefaultsSchema>;

export const ProjectEntrySchema = z.object({
  id: SlugSchema,
  name: z.string().min(1),
  repoPath: z.string().min(1),
  docsPath: z.string().min(1),
  mode: StorageModeSchema,
  addedAt: z.string().datetime({ offset: true }),
});
export type ProjectEntry = z.infer<typeof ProjectEntrySchema>;

export const HangarConfigSchema = z
  .object({
    version: z.literal(1),
    defaults: ConfigDefaultsSchema,
    projects: z.array(ProjectEntrySchema),
  })
  .superRefine((config, ctx) => {
    const seen = new Set<string>();
    config.projects.forEach((project, index) => {
      if (seen.has(project.id)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `Duplicate project id "${project.id}"`,
          path: ['projects', index, 'id'],
        });
      }
      seen.add(project.id);
    });
  });
export type HangarConfig = z.infer<typeof HangarConfigSchema>;

export const ProjectStatusSchema = z.enum([
  'backlog',
  'planning',
  'active',
  'paused',
  'complete',
  'archived',
]);
export type ProjectStatus = z.infer<typeof ProjectStatusSchema>;

export const PrioritySchema = z.enum(['low', 'medium', 'high']);
export type Priority = z.infer<typeof PrioritySchema>;

export const ProjectFrontmatterSchema = z
  .object({
    id: SlugSchema,
    name: z.string().min(1),
    status: ProjectStatusSchema,
    priority: PrioritySchema,
    stack: z.array(z.string()).optional(),
    repo: z.string().optional(),
    created: IsoDateSchema,
    updated: IsoDateSchema,
  })
  .passthrough();
export type ProjectFrontmatter = z.infer<typeof ProjectFrontmatterSchema>;

export const TaskStatusSchema = z.enum([
  'not_started',
  'in_progress',
  'blocked',
  'done',
]);
export type TaskStatus = z.infer<typeof TaskStatusSchema>;

export const TaskFrontmatterSchema = z
  .object({
    id: TaskIdSchema,
    title: z.string().min(1),
    status: TaskStatusSchema,
    priority: PrioritySchema,
    milestone: z.string().optional(),
    tags: z.array(z.string()).optional(),
    depends_on: z.array(TaskIdSchema).optional(),
    created: IsoDateSchema,
    updated: IsoDateSchema,
    completed: IsoDateSchema.optional(),
    commit: z.string().min(1).optional(),
  })
  .passthrough();
export type TaskFrontmatter = z.infer<typeof TaskFrontmatterSchema>;

export const AdrStatusSchema = z.enum([
  'proposed',
  'accepted',
  'superseded',
  'deprecated',
]);
export type AdrStatus = z.infer<typeof AdrStatusSchema>;

export const AdrFrontmatterSchema = z
  .object({
    id: AdrIdSchema,
    title: z.string().min(1),
    status: AdrStatusSchema,
    date: IsoDateSchema,
  })
  .passthrough();
export type AdrFrontmatter = z.infer<typeof AdrFrontmatterSchema>;
