/** UUID determinista: el mismo requestId produce los mismos client_id. */
export async function stableId(requestId: string, key: string): Promise<string> {
  const bytes = new Uint8Array(
    await globalThis.crypto.subtle.digest(
      'SHA-256',
      new TextEncoder().encode(`${requestId}:${key}`),
    ),
  );
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-5${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

/** La clave de cada alimento al registrar una comida del menú. */
export const menuKey = (index: number, slug: string): string => `${index}:${slug}`;
