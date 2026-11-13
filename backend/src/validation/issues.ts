import { z } from 'zod';

export const createIssueSchema = z.object({
  title: z.string().trim().min(1).max(255),
  description: z.string().trim().max(5000).nullable().optional(),
  personalStatus: z.enum(['TODO', 'IN_PROGRESS', 'DONE']),
  repositoryId: z.string().uuid(),
});

export const updateIssueSchema = z
  .object({
    title: z.string().trim().min(1).max(255).optional(),
    description: z.string().trim().max(5000).nullable().optional(),
    personalStatus: z.enum(['TODO', 'IN_PROGRESS', 'DONE']).optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided',
  });

export const issueIdSchema = z.object({
  id: z.string().uuid(),
});

export type CreateIssueInput = z.infer<typeof createIssueSchema>;
export type UpdateIssueInput = z.infer<typeof updateIssueSchema>;
