import { z } from 'zod';

export const createIssueSchema = z.object({
  title: z.string().trim().min(1),
  status: z.enum(['TODO', 'IN_PROGRESS', 'DONE']),
  repositoryId: z.number().int().positive(),
});

export type CreateIssueInput = z.infer<typeof createIssueSchema>;
