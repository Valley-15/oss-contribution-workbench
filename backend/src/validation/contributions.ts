import { z } from 'zod';

export const createContributionSchema = z.object({
  title: z.string().trim().min(1).max(255),
  content: z.string().trim().min(1).max(10000),

  repositoryId: z.string().uuid().nullable().optional(),
  issueId: z.string().uuid().nullable().optional(),
  pullRequestId: z.string().uuid().nullable().optional(),
});

export const updateContributionSchema = z
  .object({
    title: z.string().trim().min(1).max(255).optional(),
    content: z.string().trim().min(1).max(10000).optional(),

    repositoryId: z.string().uuid().nullable().optional(),
    issueId: z.string().uuid().nullable().optional(),
    pullRequestId: z.string().uuid().nullable().optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided',
  });

export const contributionIdSchema = z.object({
  id: z.string().uuid(),
});

export type CreateContributionInput = z.infer<typeof createContributionSchema>;

export type UpdateContributionInput = z.infer<typeof updateContributionSchema>;
