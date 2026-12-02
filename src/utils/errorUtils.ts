/**
 * Safely extracts a human-readable message from an unknown thrown value.
 */
export function getErrorMessage(error: unknown, fallback = 'Unexpected error'): string {
  if (error instanceof Error && error.message.trim().length > 0) {
    return error.message;
  }
  if (typeof error === 'string' && error.trim().length > 0) {
    return error;
  }
  if (
    error &&
    typeof error === 'object' &&
    'message' in error &&
    typeof (error as { message?: unknown }).message === 'string' &&
    (error as { message: string }).message.trim().length > 0
  ) {
    return (error as { message: string }).message;
  }
  return fallback;
}

export function getErrorName(error: unknown): string | undefined {
  if (error instanceof Error && error.name) {
    return error.name;
  }
  if (
    error &&
    typeof error === 'object' &&
    'name' in error &&
    typeof (error as { name?: unknown }).name === 'string'
  ) {
    return (error as { name: string }).name;
  }
  return undefined;
}

/**
 * Wraps or clones an unknown error with a specific `Error.name` without unsafe `any` casts.
 */
export function withErrorName(error: unknown, name: string, fallbackMessage?: string): Error {
  const base = error instanceof Error ? error : new Error(getErrorMessage(error, fallbackMessage));
  base.name = name;
  return base;
}
