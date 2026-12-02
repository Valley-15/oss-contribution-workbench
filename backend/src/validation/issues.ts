import { z } from 'zod';

export const createIssueSchema = z
  .object({
    url: z.string().trim().url().max(2048),
  })
  .strict();

export const updateIssueSchema = z
  .object({
    personalStatus: z.enum(['TODO', 'IN_PROGRESS', 'DONE']).optional(),
  })
  .strict()
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided',
  });

export const issueIdSchema = z.object({
  id: z.string().uuid(),
});

export const issuePaginationSchema = z
  .object({
    page: z.coerce.number().int().min(1).optional(),

    limit: z.coerce
      .number()
      .pipe(
        z.union([z.literal(5), z.literal(10), z.literal(20), z.literal(50)]),
      )
      .optional(),

    search: z.string().trim().max(100).optional(),

    platformStatus: z.enum(['OPEN', 'CLOSED']).optional(),

    personalStatus: z.enum(['TODO', 'IN_PROGRESS', 'DONE']).optional(),
  })
  .strict();

export type IssuePaginationInput = z.infer<typeof issuePaginationSchema>;

export type CreateIssueInput = z.infer<typeof createIssueSchema>;
export type UpdateIssueInput = z.infer<typeof updateIssueSchema>;
