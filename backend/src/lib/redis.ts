import { createClient } from 'redis';

const redisUrl = process.env.REDIS_URL;

const isProduction = process.env.NODE_ENV === 'production';

export const redisClient = redisUrl
  ? createClient({
      url: redisUrl,
    })
  : null;

// Handle Redis connection errors without leaving an unhandled event.
redisClient?.on('error', () => {
  console.error('Redis client connection error.');
});

export async function connectRedis(): Promise<void> {
  if (!redisClient) {
    if (isProduction) {
      throw new Error('REDIS_URL must be configured in production.');
    }

    console.log('Redis is not configured. Using in-memory rate limiting.');
    return;
  }

  if (!redisClient.isOpen) {
    await redisClient.connect();
  }

  console.log('Redis connection established.');
}

export async function closeRedis(): Promise<void> {
  if (redisClient?.isOpen) {
    await redisClient.close();
    console.log('Redis connection closed.');
  }
}
