'use client';

import { useEffect, useRef } from 'react';
import { MUSCLE_GROUPS, type MuscleGroup } from '../lib/exercises/muscles';
import { volumeLevel, type VolumeLevel, type WeeklySets } from '../lib/stats/volume';

// Nombres de body-highlighter. En su vista frontal, «abductors» dibuja la
// cara interna del muslo; en la posterior es «adductor».
const REGIONS: Record<MuscleGroup, string[]> = {
  pecho: ['chest'],
  espalda: ['trapezius', 'upper-back'],
  hombros: ['front-deltoids', 'back-deltoids'],
  'bíceps': ['biceps'],
  'tríceps': ['triceps'],
  antebrazo: ['forearm'],
  core: ['abs', 'obliques'],
  lumbar: ['lower-back'],
  'glúteos': ['gluteal'],
  'cuádriceps': ['quadriceps'],
  isquiotibiales: ['hamstring'],
  aductores: ['adductor', 'abductors'],
  pantorrillas: ['calves', 'left-soleus', 'right-soleus'],
};

const LEVELS: VolumeLevel[] = ['bajo', 'en rango', 'alto'];
const COLORS = [
  'color-mix(in srgb, var(--color-accent) 35%, var(--color-surface))',
  'color-mix(in srgb, var(--color-accent) 65%, var(--color-surface))',
  'var(--color-accent)',
];
const VIEWS = [
  { type: 'anterior', label: 'Frente' },
  { type: 'posterior', label: 'Espalda' },
] as const;

const format = (n: number) => n.toLocaleString('es-MX');

/** Mapa del cuerpo y barras con las series de una semana por grupo. */
export default function BodyMap({ groups }: { groups: WeeklySets['groups'] }) {
  const front = useRef<HTMLDivElement>(null);
  const back = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let cancelled = false;
    let maps: { destroy: () => void }[] = [];
    const data = MUSCLE_GROUPS.flatMap((group) => {
      const sets = groups[group] ?? 0;
      return sets > 0
        ? [{ name: group, muscles: REGIONS[group], frequency: LEVELS.indexOf(volumeLevel(sets)) + 1 }]
        : [];
    });
    // Sin el paquete (sin conexión), quedan las barras.
    import('body-highlighter')
      .then(({ default: createBodyHighlighter }) => {
        if (cancelled) return;
        maps = VIEWS.map(({ type }, i) =>
          createBodyHighlighter({
            container: [front, back][i].current,
            type,
            data,
            bodyColor: 'var(--color-border)',
            highlightedColors: COLORS,
            svgStyle: { height: 'auto' },
          }),
        );
      })
      .catch(() => {});
    return () => {
      cancelled = true;
      maps.forEach((m) => m.destroy());
    };
  }, [groups]);

  const rows = MUSCLE_GROUPS.map((group) => ({ group, sets: groups[group] ?? 0 })).sort(
    (a, b) => b.sets - a.sets,
  );
  const max = Math.max(20, ...rows.map((r) => r.sets));

  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-2 gap-4">
        {VIEWS.map(({ type, label }, i) => (
          <figure key={type} className="flex flex-col items-center gap-1">
            <div ref={[front, back][i]} aria-hidden="true" className="w-full max-w-40" />
            <figcaption className="text-sm text-muted">{label}</figcaption>
          </figure>
        ))}
      </div>
      <ul aria-label="Intensidad del color" className="flex flex-wrap gap-3">
        {LEVELS.map((level, i) => (
          <li key={level} className="flex items-center gap-1 text-sm text-muted">
            <span
              aria-hidden="true"
              className="h-3 w-3 rounded-sm"
              style={{ backgroundColor: COLORS[i] }}
            />
            {level}
          </li>
        ))}
      </ul>
      <ul aria-label="Series por grupo muscular" className="flex flex-col gap-2">
        {rows.map(({ group, sets }) => (
          <li key={group} className="flex flex-col gap-1">
            <p className="flex justify-between gap-2 text-sm text-text">
              <span className="capitalize">{group}</span>
              <span>
                {format(sets)} {sets === 1 ? 'serie' : 'series'} · {volumeLevel(sets)}
              </span>
            </p>
            <div aria-hidden="true" className="h-2 w-full rounded-full bg-surface-muted">
              <div className="h-2 rounded-full bg-accent" style={{ width: `${(sets / max) * 100}%` }} />
            </div>
          </li>
        ))}
      </ul>
      <p className="text-sm text-muted">
        Orientación general, no consejo médico: menos de 10 series por semana es «bajo», de 10 a 20
        «en rango» y más de 20 «alto». Un músculo secundario cuenta media serie.
      </p>
    </div>
  );
}
