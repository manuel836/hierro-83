/** Textos de las opciones del cuestionario y de las revisiones. */
import type { SoreArea, VolumeTier } from './types';

export const AREA_OPTIONS: { value: SoreArea; label: string }[] = [
  { value: 'shoulder', label: 'Hombro' },
  { value: 'elbow', label: 'Codo' },
  { value: 'wrist', label: 'Muñeca' },
  { value: 'lower-back', label: 'Espalda baja' },
  { value: 'hip', label: 'Cadera' },
  { value: 'knee', label: 'Rodilla' },
];

/** Tramos de Pelland et al., 2026 (tabla 3). */
export const TIER_LABELS: Record<VolumeTier, string> = {
  'below-minimum': 'bajo el mínimo',
  minimum: 'mínimo eficaz',
  higher: 'más eficiente',
  intermediate: 'volumen alto',
  lower: 'muy alto',
  lowest: 'extremo',
};
