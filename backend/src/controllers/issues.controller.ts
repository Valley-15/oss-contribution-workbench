import type { Request, Response } from 'express';

export function getIssues(_req: Request, res: Response) {
  res.json({
    issues: [],
  });
}

export function createIssue(req: Request, res: Response) {
  res.status(201).json({
    message: 'Issue created',
    issue: req.body,
  });
}
