import { rateLimit } from 'express-rate-limit';
import { RedisStore, type RedisReply } from 'rate-limit-redis';

import { redisClient } from '../lib/redis.js';

function createRateLimitStore(prefix: string): RedisStore | undefined {
  const client = redisClient;

  if (!client) {
    return undefined;
  }

  return new RedisStore({
    prefix,
    sendCommand: async (...args: string[]): Promise<RedisReply> => {
      const result = await client.sendCommand(args);

      return result as unknown as RedisReply;
    },
  });
}

export const forgotPasswordLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 3,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  store: createRateLimitStore('rl:forgot-password:'),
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
  store: createRateLimitStore('rl:verify-reset-code:'),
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
  store: createRateLimitStore('rl:reset-password:'),
  message: {
    error: {
      code: 'TOO_MANY_PASSWORD_RESET_ATTEMPTS',
      message: 'Too many password-reset attempts. Please try again later.',
    },
  },
});
