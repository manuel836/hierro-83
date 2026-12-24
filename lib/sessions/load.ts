/** Equipo que siempre pesa: con él, una serie de 0 kg es un descuido. */
const LOADED = new Set([
  'barra',
  'barra Z',
  'barra hexagonal',
  'mancuernas',
  'pesa rusa',
  'máquina',
  'polea',
  'multipower',
  'prensa',
  'discos',
  'trineo',
]);

/** ¿Se puede hacer sin carga? Dominadas, planchas, ligas… */
export function allowsNoLoad(equipment: string[] | undefined): boolean {
  if (!equipment || equipment.length === 0) return false;
  return !equipment.some((item) => LOADED.has(item));
}

/** «80 kg», o «sin lastre» cuando la serie es solo con el cuerpo. */
export function loadText(weightKg: number): string {
  return weightKg === 0 ? 'sin lastre' : `${weightKg} kg`;
}
