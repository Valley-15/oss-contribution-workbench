import type { Request, Response } from 'express';

export function getRepositories(_req: Request, res: Response) {
  res.json({
    repositories: [],
  });
}
