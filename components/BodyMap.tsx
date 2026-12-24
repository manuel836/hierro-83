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

const LEVELS: VolumeLevel[] = ['bajo el mínimo', 'eficiente', 'alto', 'muy alto'];
const RANGES: Record<VolumeLevel, string> = {
  'bajo el mínimo': 'menos de 4',
  eficiente: '4 a 10',
  alto: 'más de 10 a 18',
  'muy alto': 'más de 18',
};
const COLORS = [
  'color-mix(in srgb, var(--color-accent) 25%, var(--color-surface))',
  'color-mix(in srgb, var(--color-accent) 50%, var(--color-surface))',
  'color-mix(in srgb, var(--color-accent) 75%, var(--color-surface))',
  'var(--color-accent)',
];
const VIEWS = [
  { type: 'anterior', label: 'Frente' },
  { type: 'posterior', label: 'Espalda' },
] as const;

const format = (n: number) => n.toLocaleString('es-MX');

/**
 * Mapa del cuerpo y barras con las series de una semana por grupo. Una
 * semana sin terminar (`current`) no se clasifica.
 */
export default function BodyMap({
  groups,
  current = false,
}: {
  groups: WeeklySets['groups'];
  current?: boolean;
}) {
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
  const trained = rows.filter((r) => r.sets > 0);
  const untrained = rows.filter((r) => r.sets === 0);

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-2 gap-4">
        {VIEWS.map(({ type, label }, i) => (
          <figure key={type} className="flex flex-col items-center gap-1">
            <div ref={[front, back][i]} aria-hidden="true" className="w-full max-w-40" />
            <figcaption className="text-sm text-muted">{label}</figcaption>
          </figure>
        ))}
      </div>
      <ul aria-label="Intensidad del color" className="grid grid-cols-2 gap-2">
        {LEVELS.map((level, i) => (
          <li key={level} className="flex items-start gap-2 text-xs text-muted">
            <span
              aria-hidden="true"
              className="mt-0.5 h-3 w-3 shrink-0 rounded-sm"
              style={{ backgroundColor: COLORS[i] }}
            />
            <span>
              {level} ({RANGES[level]})
            </span>
          </li>
        ))}
      </ul>
      <ul aria-label="Series por grupo muscular" className="flex flex-col gap-3">
        {trained.map(({ group, sets }) => (
          <li key={group} className="flex flex-col gap-1">
            <p className="flex justify-between gap-2 text-sm text-text">
              <span className="capitalize">{group}</span>
              <span className="text-right tabular-nums">
                {format(sets)} {sets === 1 ? 'serie' : 'series'}
                {!current && ` · ${volumeLevel(sets)}`}
              </span>
            </p>
            <div aria-hidden="true" className="h-2 w-full rounded-full bg-surface-muted">
              <div className="h-2 rounded-full bg-accent" style={{ width: `${(sets / max) * 100}%` }} />
            </div>
          </li>
        ))}
      </ul>
      {untrained.length > 0 && (
        <details>
          <summary className="flex h-12 cursor-pointer items-center text-sm font-semibold text-muted">
            Sin series ({untrained.length})
          </summary>
          <ul className="flex flex-col gap-1">
            {untrained.map(({ group }) => (
              <li key={group} className="text-sm capitalize text-muted">
                {group}
              </li>
            ))}
          </ul>
        </details>
      )}
      <p className="text-sm text-muted">
        Cuenta 1 la serie del músculo principal y media la del que ayuda. Más series ayudan cada vez
        menos (Pelland et al., 2026).
      </p>
    </div>
  );
}
