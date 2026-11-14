import { z } from 'zod';

export const createPullRequestSchema = z.object({
  title: z.string().trim().min(1).max(255),
  description: z.string().trim().max(5000).nullable().optional(),
  url: z.string().url().max(2048).nullable().optional(),
  issueId: z.string().uuid().nullable().optional(),
  platformStatus: z.enum(['OPEN', 'CLOSED', 'MERGED']).nullable().optional(),
  reviewStatus: z
    .enum(['PENDING', 'APPROVED', 'CHANGES_REQUESTED', 'COMMENTED'])
    .optional(),
});

export const updatePullRequestSchema = z
  .object({
    title: z.string().trim().min(1).max(255).optional(),
    description: z.string().trim().max(5000).nullable().optional(),
    url: z.string().url().max(2048).nullable().optional(),
    platformStatus: z.enum(['OPEN', 'CLOSED', 'MERGED']).nullable().optional(),
    reviewStatus: z
      .enum(['PENDING', 'APPROVED', 'CHANGES_REQUESTED', 'COMMENTED'])
      .optional(),
    issueId: z.string().uuid().nullable().optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided',
  });

export const pullRequestIdSchema = z.object({
  id: z.string().uuid(),
});

export const repositoryIdSchema = z.object({
  repositoryId: z.string().uuid(),
});

export type CreatePullRequestInput = z.infer<typeof createPullRequestSchema>;

export type UpdatePullRequestInput = z.infer<typeof updatePullRequestSchema>;
