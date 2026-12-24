/**
 * Huella de las sugerencias de una revisión: cambia si cambia alguna cifra.
 * Decidir exige devolverla, para que nadie acepte en una pantalla lo que otra
 * ya sustituyó. Las claves van en orden porque la base no lo conserva.
 */
export function seenOf<T extends { reason: unknown }>(suggestions: T[]): string {
  return suggestions
    .map(({ reason: _reason, ...rest }) =>
      JSON.stringify(Object.entries(rest).sort(([a], [b]) => (a < b ? -1 : 1))),
    )
    .join('|');
}
