import type { Request, Response } from 'express';

export function getContributions(_req: Request, res: Response) {
  res.json({
    contributions: [],
  });
}
