export const DEFAULT_NEXT = '/entreno';

/**
 * Destino interno tras iniciar sesión. Solo acepta rutas de esta
 * app: cualquier valor que lleve a otro origen vuelve a /entreno.
 */
export function safeNextPath(raw: string | null): string {
  if (!raw || !raw.startsWith('/')) return DEFAULT_NEXT;
  const base = 'http://interno.invalid';
  try {
    const url = new URL(raw, base);
    if (url.origin !== base) return DEFAULT_NEXT;
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return DEFAULT_NEXT;
  }
}
