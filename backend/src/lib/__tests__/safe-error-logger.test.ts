import assert from 'node:assert/strict';
import test from 'node:test';

import { logSanitizedError } from '../safe-error-logger.js';

test('logs error type without exposing sensitive error details', () => {
  const sensitiveMessage = 'Database password: SECRET_PASSWORD_123';
  const sensitiveStack = 'Sensitive stack trace information';

  const error = new Error(sensitiveMessage);
  error.stack = sensitiveStack;

  const originalConsoleError = console.error;
  const loggedArguments: unknown[][] = [];

  console.error = (...args: unknown[]) => {
    loggedArguments.push(args);
  };

  try {
    logSanitizedError('Test operation failed:', error);
  } finally {
    console.error = originalConsoleError;
  }

  assert.equal(loggedArguments.length, 1);
  assert.equal(loggedArguments[0][0], 'Test operation failed:');
  assert.deepEqual(loggedArguments[0][1], {
    errorType: 'Error',
  });

  const loggedOutput = JSON.stringify(loggedArguments);

  assert.equal(loggedOutput.includes(sensitiveMessage), false);
  assert.equal(loggedOutput.includes(sensitiveStack), false);
  assert.equal(loggedOutput.includes('SECRET_PASSWORD_123'), false);
});

test('handles non-Error values without exposing their contents', () => {
  const originalConsoleError = console.error;
  const loggedArguments: unknown[][] = [];

  console.error = (...args: unknown[]) => {
    loggedArguments.push(args);
  };

  try {
    logSanitizedError('Unexpected failure:', {
      secret: 'PRIVATE_INFORMATION',
    });
  } finally {
    console.error = originalConsoleError;
  }

  assert.deepEqual(loggedArguments, [
    [
      'Unexpected failure:',
      {
        errorType: 'UnknownError',
      },
    ],
  ]);

  assert.equal(
    JSON.stringify(loggedArguments).includes('PRIVATE_INFORMATION'),
    false,
  );
});
