import { z } from 'zod';

export const createPullRequestSchema = z
  .object({
    url: z.string().trim().url().max(2048),
  })
  .strict();

export const updatePullRequestWorkflowSchema = z
  .object({
    workflowStatus: z.enum([
      'TODO',
      'IN_PROGRESS',
      'IN_REVIEW',
      'CHANGES_REQUESTED',
    ]),
  })
  .strict();

export const pullRequestPaginationSchema = z
  .object({
    page: z.coerce.number().int().min(1).optional(),
    limit: z.coerce
      .number()
      .pipe(
        z.union([z.literal(5), z.literal(10), z.literal(20), z.literal(50)]),
      )
      .optional(),
    search: z.string().trim().max(100).optional(),
    repositoryId: z.string().uuid().optional(),
    platformStatus: z.enum(['OPEN', 'CLOSED', 'MERGED']).optional(),
    reviewStatus: z
      .enum(['PENDING', 'APPROVED', 'CHANGES_REQUESTED', 'COMMENTED'])
      .optional(),
    workflowStatus: z
      .enum([
        'TODO',
        'IN_PROGRESS',
        'IN_REVIEW',
        'CHANGES_REQUESTED',
        'MERGED',
        'CLOSED',
      ])
      .optional(),
  })
  .strict();

export const pullRequestIdSchema = z.object({
  id: z.string().uuid(),
});

export const repositoryIdSchema = z.object({
  repositoryId: z.string().uuid(),
});

export type CreatePullRequestInput = z.infer<typeof createPullRequestSchema>;

export type UpdatePullRequestWorkflowInput = z.infer<
  typeof updatePullRequestWorkflowSchema
>;

export type PullRequestPaginationInput = z.infer<
  typeof pullRequestPaginationSchema
>;
