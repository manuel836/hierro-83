/**
 * ¿La petición salió de otro sitio? Las cookies SameSite=Lax ya frenan lo demás, pero no el
 * entrar y el salir: otra página podía meter a alguien en una cuenta ajena o cerrarle la sesión.
 */
export function fromOtherSite(request: Request): boolean {
  const site = request.headers.get('sec-fetch-site');
  if (site) return site !== 'same-origin' && site !== 'none';
  // Safari anterior a 16.4 no manda ese encabezado, pero sí el origen.
  const origin = request.headers.get('origin');
  if (!origin) return false;
  try {
    return new URL(origin).host !== (request.headers.get('host') ?? new URL(request.url).host);
  } catch {
    // «null»: una página sin origen propio.
    return true;
  }
}
