/**
 * Strictly validates an incoming postMessage origin against the current app origin
 * (and optional explicitly configured trusted origins). Never uses substring or
 * suffix wildcards like `.endsWith('.run.app')` or `.includes('localhost')`.
 */
export function isTrustedOAuthOrigin(
  incomingOrigin: string,
  expectedOrigin: string,
  extraAllowedOrigins: string[] = []
): boolean {
  if (!incomingOrigin || !expectedOrigin) return false;
  let parsedIncoming: string;
  try {
    parsedIncoming = new URL(incomingOrigin).origin;
  } catch {
    return false;
  }
  if (parsedIncoming === 'null') return false;

  const allowed = new Set<string>();
  try {
    const base = new URL(expectedOrigin).origin;
    if (base !== 'null') allowed.add(base);
  } catch {
    return false;
  }

  for (const extra of extraAllowedOrigins) {
    if (!extra) continue;
    try {
      const origin = new URL(extra).origin;
      if (origin !== 'null') allowed.add(origin);
    } catch {
      // Ignore malformed optional entries
    }
  }

  return allowed.has(parsedIncoming);
}
