import { rateLimit } from 'express-rate-limit';

export const forgotPasswordLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 3,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: {
    error: {
      code: 'TOO_MANY_RESET_REQUESTS',
      message: 'Too many password-reset requests. Please try again later.',
    },
  },
});

export const verifyResetCodeLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: {
    error: {
      code: 'TOO_MANY_VERIFICATION_ATTEMPTS',
      message: 'Too many verification attempts. Please try again later.',
    },
  },
});

export const resetPasswordLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: {
    error: {
      code: 'TOO_MANY_PASSWORD_RESET_ATTEMPTS',
      message: 'Too many password-reset attempts. Please try again later.',
    },
  },
});
