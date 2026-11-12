import type { NextFunction, Request, Response } from 'express';

const trustedOrigin = 'http://localhost:3000';

const stateChangingMethods = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

export function csrfProtection(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  if (!stateChangingMethods.has(req.method)) {
    next();
    return;
  }

  const origin = req.get('origin');

  if (!origin || origin !== trustedOrigin) {
    res.status(403).json({
      error: {
        code: 'CSRF_VALIDATION_FAILED',
        message: 'Request origin is not allowed',
      },
    });
    return;
  }

  next();
}
