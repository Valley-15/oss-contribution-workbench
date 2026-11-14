import { z } from 'zod';

export const activityIdSchema = z.object({
  id: z.string().uuid(),
});
