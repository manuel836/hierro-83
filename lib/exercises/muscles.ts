/**
 * Músculos — ids de la biblioteca (columnas primary_muscles y
 * secondary_muscles) con su nombre en español y su grupo. El volumen
 * semanal se cuenta por grupo.
 */
export const MUSCLE_GROUPS = [
  'pecho',
  'espalda',
  'hombros',
  'bíceps',
  'tríceps',
  'antebrazo',
  'core',
  'lumbar',
  'glúteos',
  'cuádriceps',
  'isquiotibiales',
  'aductores',
  'pantorrillas',
] as const;
export type MuscleGroup = (typeof MUSCLE_GROUPS)[number];

export const MUSCLES: Record<string, { label: string; group: MuscleGroup }> = {
  pectoralis_major: { label: 'Pectoral mayor', group: 'pecho' },
  serratus_anterior: { label: 'Serrato anterior', group: 'pecho' },
  latissimus_dorsi: { label: 'Dorsal ancho', group: 'espalda' },
  rhomboids: { label: 'Romboides', group: 'espalda' },
  trapezius: { label: 'Trapecio', group: 'espalda' },
  infraspinatus_teres_minor: { label: 'Infraespinoso y redondo menor', group: 'espalda' },
  anterior_deltoid: { label: 'Deltoides anterior', group: 'hombros' },
  lateral_deltoid: { label: 'Deltoides lateral', group: 'hombros' },
  posterior_deltoid: { label: 'Deltoides posterior', group: 'hombros' },
  supraspinatus: { label: 'Supraespinoso', group: 'hombros' },
  biceps_brachii: { label: 'Bíceps', group: 'bíceps' },
  brachialis: { label: 'Braquial', group: 'bíceps' },
  triceps_brachii: { label: 'Tríceps', group: 'tríceps' },
  brachioradialis: { label: 'Braquiorradial', group: 'antebrazo' },
  forearm_extensors: { label: 'Extensores del antebrazo', group: 'antebrazo' },
  forearm_flexors: { label: 'Flexores del antebrazo', group: 'antebrazo' },
  forearms: { label: 'Antebrazos', group: 'antebrazo' },
  rectus_abdominis: { label: 'Recto abdominal', group: 'core' },
  transverse_abdominis: { label: 'Transverso abdominal', group: 'core' },
  obliques: { label: 'Oblicuos', group: 'core' },
  erector_spinae: { label: 'Erectores espinales', group: 'lumbar' },
  quadratus_lumborum: { label: 'Cuadrado lumbar', group: 'lumbar' },
  gluteus_maximus: { label: 'Glúteo mayor', group: 'glúteos' },
  gluteus_medius: { label: 'Glúteo medio', group: 'glúteos' },
  abductors: { label: 'Abductores', group: 'glúteos' },
  quadriceps: { label: 'Cuádriceps', group: 'cuádriceps' },
  hip_flexors: { label: 'Flexores de cadera', group: 'cuádriceps' },
  hamstrings: { label: 'Isquiotibiales', group: 'isquiotibiales' },
  adductors: { label: 'Aductores', group: 'aductores' },
  gastrocnemius: { label: 'Gemelos', group: 'pantorrillas' },
  soleus: { label: 'Sóleo', group: 'pantorrillas' },
  tibialis_anterior: { label: 'Tibial anterior', group: 'pantorrillas' },
};

/** Grupos sin repetir de una lista de ids de músculo. */
export function groupsOf(muscles: readonly string[]): MuscleGroup[] {
  return [
    ...new Set(muscles.flatMap((id) => (MUSCLES[id] ? [MUSCLES[id].group] : []))),
  ];
}
