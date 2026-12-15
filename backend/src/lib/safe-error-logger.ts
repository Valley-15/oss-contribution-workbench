type ErrorLogContext = string;

export function logSanitizedError(
  context: ErrorLogContext,
  error: unknown,
): void {
  const errorType = error instanceof Error ? error.name : 'UnknownError';

  console.error(context, {
    errorType,
  });
}
