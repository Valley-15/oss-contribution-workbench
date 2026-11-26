import { z } from 'zod';

export const createRepositorySchema = z.object({
  platform: z.enum(['GITHUB', 'GITLAB']),
  externalId: z.string().trim().min(1).max(100),
  name: z.string().trim().min(1).max(100),
  fullName: z.string().trim().min(1).max(200),
  url: z.string().url().max(2048),
  description: z.string().trim().max(2000).nullable().optional(),
  defaultBranch: z.string().trim().max(255).nullable().optional(),
});

export const updateRepositorySchema = z
  .object({
    name: z.string().trim().min(1).max(100).optional(),
    fullName: z.string().trim().min(1).max(200).optional(),
    url: z.string().url().max(2048).optional(),
    description: z.string().trim().max(2000).nullable().optional(),
    defaultBranch: z.string().trim().max(255).nullable().optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided',
  });

export const repositoryIdSchema = z.object({
  id: z.string().uuid(),
});

export const repositoryPaginationSchema = z
  .object({
    page: z.coerce.number().int().min(1).optional(),
    limit: z.coerce
      .number()
      .pipe(
        z.union([z.literal(5), z.literal(10), z.literal(20), z.literal(50)]),
      )
      .optional(),
    search: z.string().trim().max(200).optional(),
  })
  .strict();

export type RepositoryPaginationInput = z.infer<
  typeof repositoryPaginationSchema
>;

export type CreateRepositoryInput = z.infer<typeof createRepositorySchema>;

export type UpdateRepositoryInput = z.infer<typeof updateRepositorySchema>;
