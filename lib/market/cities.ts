import type { Aisle, Good } from './goods';

/** Para estimar: la ciudad con más tiendas y, en frescos, otra con mercado. */
const REFERENCE = '0901';
const SECOND = '1601';
const FRESH: Aisle[] = ['verduras', 'frutas', 'carnes', 'pescados', 'tortilleria'];

/** Otras ciudades que se consultan para estimar un producto. */
export const referencesFor = (good: Good, city: string | null): string[] =>
  (FRESH.includes(good.aisle) ? [REFERENCE, SECOND] : [REFERENCE]).filter((code) => code !== city);

/** Ciudades donde PROFECO levanta precios, con su clave. */
export const CITIES: readonly [code: string, name: string][] = [
  ['1201', 'Acapulco'],
  ['0101', 'Aguascalientes'],
  ['2902', 'Apizaco'],
  ['0401', 'Campeche'],
  ['2301', 'Cancún'],
  ['0801', 'Chihuahua'],
  ['0802', 'Ciudad Juárez'],
  ['0901', 'Ciudad de México'],
  ['1701', 'Cuernavaca'],
  ['2501', 'Culiacán'],
  ['1001', 'Durango'],
  ['1502', 'Estado de México'],
  ['1401', 'Guadalajara'],
  ['2601', 'Hermosillo'],
  ['0301', 'La Paz'],
  ['1602', 'La Piedad'],
  ['1101', 'León'],
  ['1901', 'Monterrey'],
  ['1601', 'Morelia'],
  ['3101', 'Mérida'],
  ['2001', 'Oaxaca'],
  ['3004', 'Orizaba'],
  ['1301', 'Pachuca'],
  ['2303', 'Playa del carmen'],
  ['2101', 'Puebla'],
  ['2201', 'Querétaro'],
  ['0501', 'Saltillo'],
  ['2401', 'San Luis Potosí'],
  ['2804', 'Tampico'],
  ['0201', 'Tijuana'],
  ['2901', 'Tlaxcala'],
  ['1501', 'Toluca'],
  ['0504', 'Torreón'],
  ['2305', 'Tulum'],
  ['0701', 'Tuxtla Gutiérrez'],
  ['3001', 'Veracruz'],
  ['2701', 'Villahermosa'],
  ['3201', 'Zacatecas'],
];
