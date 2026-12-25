/**
 * Así empiezan las notas de una competencia. De ahí toma su nombre el historial, y por eso sus
 * intentos no cuentan como «la vez anterior»: son máximos, no el peso de una serie de trabajo.
 */
export const MEET_NOTE = 'Competencia.';
export const isMeetNote = (notes: unknown): boolean => String(notes ?? '').startsWith(MEET_NOTE);
