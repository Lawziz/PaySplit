export function parseBearerToken(value: string | null): string | null {
  const match = value?.trim().match(/^Bearer[ \t]+([^\s,]+)$/i);
  return match?.[1] || null;
}
