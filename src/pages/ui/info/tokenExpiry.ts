export function getJWTExpirationMs(token: string): number | undefined {
  const parts = token.split(".");
  if (parts.length !== 3) return undefined;

  try {
    const { exp } = JSON.parse(atob(parts[1].replace(/-/g, "+").replace(/_/g, "/")));
    return Number.isSafeInteger(exp) ? exp * 1000 : undefined;
  } catch {
    return undefined;
  }
}

export function getJWTRenainingTime(token: string): number {
  const parts = token.split(".");
  if (parts.length !== 3) return 0;

  try {
    const payload = JSON.parse(atob(parts[1].replace(/-/g, "+").replace(/_/g, "/")));
    const { exp, iat } = payload;
    const lifetime = exp - iat;
    if (!Number.isSafeInteger(exp) || !Number.isSafeInteger(iat) || !Number.isSafeInteger(lifetime) || lifetime <= 0) {
      return 0;
    }

    const now = Math.floor(Date.now() / 1000);
    return Math.max(0, exp - now);
  } catch {
    return 0;
  }
}

export function formatTokenLifetime(seconds: number): string {
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor((seconds % 86400) / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const secs = seconds % 60;
  return [
    ...(days ? [`${days}d`] : []),
    ...(days || hours ? [`${hours}h`] : []),
    ...(days || hours || minutes ? [`${minutes}m`] : []),
    ...(secs || (!days && !hours && !minutes) ? [`${secs}s`] : []),
  ].join(" ");
}
