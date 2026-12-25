/**
 * El entreno en curso vive en una sola pantalla y el id va en el `#`: así el teléfono la guarda
 * una vez y abre cualquiera sin señal.
 */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function sessionHref(id: string): string {
  return `/entreno/sesion#${id}`;
}

export function sessionIdFrom(hash: string): string | null {
  const id = hash.replace(/^#/, '');
  return UUID.test(id) ? id : null;
}
