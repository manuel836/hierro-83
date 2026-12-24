'use client';

import { useCallback, useEffect, useState } from 'react';
import BodyMap from './BodyMap';
import LineChart from './LineChart';
import { dots, type Lift, type Sex } from '../lib/stats/powerlifting';
import type { Stats } from '../lib/stats/store';

const SEX_KEY = 'hierro83-dots-sexo';

const LIFT_TITLES: Record<Lift, string> = {
  squat: 'Sentadilla, 1RM estimado',
  bench: 'Banca sin pausa controlada, 1RM estimado',
  deadlift: 'Peso muerto, 1RM estimado',
};

const CARD = 'flex flex-col gap-3 rounded-lg border border-border bg-surface p-4';

function weekLabel(weekStart: string): string {
  const day = new Intl.DateTimeFormat('es-MX', {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  }).format(new Date(`${weekStart}T00:00:00Z`));
  return `Semana del ${day}`;
}

/** Volumen semanal por músculo, tendencia de 1RM estimado y DOTS. */
export default function StrengthStats() {
  const [stats, setStats] = useState<Stats | null>(null);
  const [error, setError] = useState(false);
  const [week, setWeek] = useState('');
  const [sex, setSex] = useState<Sex>('male');

  const load = useCallback(async () => {
    setError(false);
    try {
      const res = await fetch('/api/stats?weeks=8');
      if (!res.ok) throw new Error('stats_load_failed');
      setStats((await res.json()) as Stats);
    } catch {
      setError(true);
    }
  }, []);

  useEffect(() => {
    void load();
    try {
      if (window.localStorage.getItem(SEX_KEY) === 'female') setSex('female');
    } catch {
      // Sin almacenamiento local: se queda la opción por defecto.
    }
  }, [load]);

  function chooseSex(value: Sex) {
    setSex(value);
    try {
      window.localStorage.setItem(SEX_KEY, value);
    } catch {
      // Sin almacenamiento local: la elección solo dura esta visita.
    }
  }

  if (error || !stats) {
    return (
      <section aria-label="Fuerza y volumen" className={CARD}>
        <h2 className="text-xl font-semibold text-text">Fuerza y volumen</h2>
        {error ? (
          <div role="alert">
            <p className="text-base text-text">No se pudieron cargar las estadísticas.</p>
            <button
              type="button"
              onClick={() => void load()}
              className="mt-3 h-12 rounded-md bg-accent px-5 text-sm font-semibold text-on-accent"
            >
              Reintentar
            </button>
          </div>
        ) : (
          <p className="text-base text-muted">Cargando estadísticas…</p>
        )}
      </section>
    );
  }

  const selected =
    stats.weeklySets.find((w) => w.weekStart === week) ??
    stats.weeklySets[stats.weeklySets.length - 1];
  const lifts = Object.keys(LIFT_TITLES) as Lift[];
  const { total, bodyweightKg } = stats;

  return (
    <>
      <section aria-label="Series por músculo" className={CARD}>
        <h2 className="text-xl font-semibold text-text">Series por músculo</h2>
        {selected && (
          <>
            <label htmlFor="stats-semana" className="text-sm font-semibold text-text">
              Semana
            </label>
            <select
              id="stats-semana"
              value={selected.weekStart}
              onChange={(e) => setWeek(e.target.value)}
              className="h-12 rounded-md border border-border-input bg-surface px-3 text-base text-text"
            >
              {[...stats.weeklySets].reverse().map((w) => (
                <option key={w.weekStart} value={w.weekStart}>
                  {weekLabel(w.weekStart)}
                </option>
              ))}
            </select>
            {Object.keys(selected.groups).length === 0 && (
              <p className="text-base text-muted">
                Sin series esta semana: termina un entreno para verlas en el mapa.
              </p>
            )}
            <BodyMap groups={selected.groups} />
          </>
        )}
      </section>

      <section aria-label="Fuerza estimada" className={CARD}>
        <h2 className="text-xl font-semibold text-text">Fuerza estimada</h2>
        {lifts.map((lift) =>
          stats.lifts[lift].length ? (
            <LineChart key={lift} title={LIFT_TITLES[lift]} points={stats.lifts[lift]} />
          ) : (
            <p key={lift} className="text-sm text-muted">
              {LIFT_TITLES[lift]}: falta una serie de 1 a 10 repeticiones en un entreno terminado.
            </p>
          ),
        )}

        <h3 className="text-base font-semibold text-text">Total estimado</h3>
        {!total ? (
          <p className="text-sm text-muted">
            Para ver el total y los puntos DOTS necesitas los tres levantamientos.
          </p>
        ) : (
          <>
            <p className="text-2xl font-bold text-text">{total.kg} kg estimados</p>
            <p className="text-sm text-muted">
              Sentadilla {total.squatKg} + banca sin pausa controlada {total.benchKg} + peso muerto{' '}
              {total.deadliftKg}. Mejores 1RM estimados; no es una marca de competencia.
            </p>
            {bodyweightKg === null ? (
              <p className="text-sm text-muted">Registra tu peso corporal para ver los puntos DOTS.</p>
            ) : (
              <>
                <div role="group" aria-label="Coeficientes DOTS" className="grid grid-cols-2 gap-2">
                  {(['male', 'female'] as const).map((value) => (
                    <button
                      key={value}
                      type="button"
                      aria-pressed={sex === value}
                      onClick={() => chooseSex(value)}
                      className={
                        sex === value
                          ? 'h-12 rounded-md bg-accent text-sm font-semibold text-on-accent'
                          : 'h-12 rounded-md border border-border-input text-sm font-semibold text-text'
                      }
                    >
                      {value === 'male' ? 'Hombre' : 'Mujer'}
                    </button>
                  ))}
                </div>
                <p className="text-base text-text">
                  DOTS estimado: <strong>{dots(total.kg, bodyweightKg, sex).toFixed(1)}</strong> con{' '}
                  {bodyweightKg} kg de peso corporal.
                </p>
              </>
            )}
          </>
        )}
      </section>
    </>
  );
}
