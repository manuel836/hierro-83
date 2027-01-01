'use client';

import { useCallback, useEffect, useState } from 'react';
import ProgressChart from '../../../components/ProgressChart';
import GoalsCard from '../../../components/goals/GoalsCard';
import StrengthStats from '../../../components/StrengthStats';
import CopyNote from '../../../components/session/CopyNote';
import { useSavedFirst } from '../../../components/useSavedFirst';
import { renewal } from '../../../components/ai/useAi';
import type { ProgressChartPr } from '../../../components/ProgressChart';
import type {
  MeasurementPoint,
  ProgressPhoto,
} from '../../../lib/weight/store';
import {
  GOAL_WEIGHT_KG,
  START_WEIGHT_KG,
  chartDomain,
  progressToGoal,
  type WeightPointWithMean,
} from '../../../lib/weight/weight';
import { count } from '../../../lib/format';
import { askFor, readView } from '../../../lib/offline/view';
import { limitText } from '../../../lib/limits/kinds';
import type { MeasurementMetric, PhotoSide } from '../../../lib/validation/weight';

const METRICS: MeasurementMetric[] = [
  'cintura',
  'cadera',
  'pecho',
  'brazo',
  'muslo',
  'cuello',
];

const TABS = [
  ['fuerza', 'Fuerza'],
  ['volumen', 'Volumen'],
  ['cuerpo', 'Cuerpo'],
] as const;
type Tab = (typeof TABS)[number][0];
/** Si las metas tardan más que esto, lo demás ya no espera. */
const GOALS_MS = 4_000;
const TAB_KEY = 'hierro83-progreso-pestana';

const CARD = 'flex flex-col gap-3 rounded-lg border border-border bg-surface p-4';
const FIELD = 'h-12 w-full min-w-0 rounded-md border border-border-input bg-surface px-3 text-base text-text';
const PRIMARY =
  'h-14 rounded-md bg-accent px-5 text-base font-semibold text-on-accent disabled:opacity-50';
const SUMMARY = 'flex h-12 cursor-pointer items-center text-sm font-semibold text-accent';

const SIDES: PhotoSide[] = ['front', 'side', 'back'];
const SIDE_LABELS: Record<PhotoSide, string> = {
  front: 'Frente',
  side: 'Lado',
  back: 'Espalda',
};

/** Fecha de hoy en America/Mexico_City, formato YYYY-MM-DD. */
function todayLocal(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Mexico_City',
  }).format(new Date());
}

interface ProgressResponse {
  points: WeightPointWithMean[];
  mean7: number | null;
  daysCounted: number;
  latest: { logDate: string; weightKg: number } | null;
  goalKg: number;
  startKg: number;
  progressPct: number;
  measurements: MeasurementPoint[];
  photos: ProgressPhoto[];
}

interface ProgressView {
  progress: ProgressResponse;
  /** null: los récords no cargaron. */
  prs: ProgressChartPr[] | null;
}

const VIEW = 'progreso';

async function askProgress(): Promise<ProgressView> {
  const [progress, records] = await Promise.all([
    askFor<ProgressResponse>('/api/progress/weight'),
    askFor<{ prs?: ProgressChartPr[] }>('/api/progress/prs').catch(() => null),
  ]);
  // Si solo fallan los récords, se quedan los de la última vez.
  return { progress, prs: records ? (records.prs ?? []) : (readView<ProgressView>(VIEW)?.prs ?? null) };
}

/** Las fotos no se quedan en el teléfono, y su enlace vence a los 15 minutos. */
const withoutPhotos = (view: ProgressView): ProgressView => ({
  ...view,
  progress: { ...view.progress, photos: [] },
});

/**
 * Página de progreso — peso 90 → 83, medidas, fotos (S16, T7; F05).
 * Gráfica de peso con tendencia y meta 83 kg: el eje nunca
 * empieza en cero (dominio desde chartDomain). Un día sin
 * pesaje no es cero y no cuenta en la media de 7 días. La
 * creatina se registra como hábito local del día, con el aviso
 * de +0.5–2 kg de agua al inicio. Las fotos se suben a Storage
 * y se leen con URLs firmadas de 15 min. Al final, el aviso de
 * que esta app no es consejo médico.
 */
export default function ProgresoPage() {
  const { body, status, load } = useSavedFirst(VIEW, askProgress, withoutPhotos);
  const data = body?.progress ?? null;
  const [weight, setWeight] = useState('');
  const [weightDate, setWeightDate] = useState(todayLocal);
  const [weightError, setWeightError] = useState('');
  const [savingWeight, setSavingWeight] = useState(false);
  const [metric, setMetric] = useState<MeasurementMetric>('cintura');
  const [metricValue, setMetricValue] = useState('');
  const [metricError, setMetricError] = useState('');
  const [photoSide, setPhotoSide] = useState<PhotoSide>('front');
  const [photoError, setPhotoError] = useState('');
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [creatineToday, setCreatineToday] = useState(false);
  const [tab, setTab] = useState<Tab>('fuerza');
  /** La primera vez no se sabe cuántas metas hay: lo de abajo espera para no brincar. */
  const [room, setRoom] = useState(false);
  const makeRoom = useCallback(() => setRoom(true), []);
  useEffect(() => {
    const id = setTimeout(makeRoom, GOALS_MS);
    return () => clearTimeout(id);
  }, [makeRoom]);

  useEffect(() => {
    // Desde Hoy se llega a las metas, aunque la última vez viera otra pestaña.
    if (window.location.hash === '#metas') return;
    try {
      const saved = window.localStorage.getItem(TAB_KEY);
      if (TABS.some(([id]) => id === saved)) setTab(saved as Tab);
    } catch {
      // Sin almacenamiento local: se abre en Fuerza.
    }
  }, []);

  function chooseTab(value: Tab) {
    setTab(value);
    try {
      window.localStorage.setItem(TAB_KEY, value);
    } catch {
      // Sin almacenamiento local: la elección solo dura esta visita.
    }
  }

  useEffect(() => {
    try {
      setCreatineToday(
        window.localStorage.getItem(`hierro83-creatina-${todayLocal()}`) ===
          '1',
      );
    } catch {
      setCreatineToday(false);
    }
  }, []);

  function toggleCreatine(checked: boolean) {
    setCreatineToday(checked);
    try {
      window.localStorage.setItem(
        `hierro83-creatina-${todayLocal()}`,
        checked ? '1' : '0',
      );
    } catch {
      // Sin almacenamiento local: el hábito solo vive en esta sesión.
    }
  }

  async function saveWeight() {
    const value = Number(weight);
    if (!weight || Number.isNaN(value) || value < 30 || value > 300) {
      setWeightError('El peso debe estar entre 30 y 300 kg.');
      return;
    }
    setWeightError('');
    setSavingWeight(true);
    try {
      const res = await fetch('/api/weight', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ logDate: weightDate, weightKg: value }),
      });
      if (!res.ok) throw new Error('save_failed');
      setWeight('');
      await load();
    } catch {
      setWeightError('No se pudo guardar el peso. Reintenta.');
    } finally {
      setSavingWeight(false);
    }
  }

  async function saveMeasurement() {
    const value = Number(metricValue);
    if (!metricValue || Number.isNaN(value) || value < 10 || value > 300) {
      setMetricError('La medida debe estar entre 10 y 300 cm.');
      return;
    }
    setMetricError('');
    try {
      const res = await fetch('/api/measurements', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          logDate: todayLocal(),
          metric,
          valueCm: value,
        }),
      });
      if (!res.ok) throw new Error('save_failed');
      setMetricValue('');
      await load();
    } catch {
      setMetricError('No se pudo guardar la medida. Reintenta.');
    }
  }

  async function uploadPhoto(file: File) {
    setPhotoError('');
    setUploadingPhoto(true);
    try {
      const logDate = todayLocal();
      const permit = await fetch('/api/progress/photos/upload', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          logDate,
          side: photoSide,
          contentType: file.type,
          sizeBytes: file.size,
        }),
      });
      if (permit.status === 400) {
        setPhotoError('Elige una foto JPG o PNG de hasta 5 MB.');
        return;
      }
      if (permit.status === 429) {
        setPhotoError(limitText(renewal()));
        return;
      }
      if (!permit.ok) throw new Error('upload_denied');
      const { url, fields, storagePath } = (await permit.json()) as {
        url: string;
        fields: Record<string, string>;
        storagePath: string;
      };
      const form = new FormData();
      for (const [key, value] of Object.entries(fields)) form.append(key, value);
      form.append('file', file); // el archivo va siempre al final
      const upload = await fetch(url, { method: 'POST', body: form });
      if (!upload.ok) throw new Error('upload_failed');
      const res = await fetch('/api/progress/photos', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ logDate, side: photoSide, storagePath }),
      });
      if (!res.ok) throw new Error('save_failed');
      await load();
    } catch {
      setPhotoError('No se pudo subir la foto. Reintenta.');
    } finally {
      setUploadingPhoto(false);
    }
  }

  const points = data?.points ?? [];
  const domain = chartDomain(points, GOAL_WEIGHT_KG);
  const latest = data?.latest ?? null;
  const progressPct =
    latest === null
      ? 0
      : progressToGoal(START_WEIGHT_KG, latest.weightKg, GOAL_WEIGHT_KG);

  // Última medida por métrica.
  const latestByMetric = new Map<string, MeasurementPoint>();
  for (const m of data?.measurements ?? []) {
    const current = latestByMetric.get(m.metric);
    if (!current || m.logDate >= current.logDate) {
      latestByMetric.set(m.metric, m);
    }
  }

  // Gráfica SVG: x por índice, y por dominio (nunca desde cero).
  const W = 320;
  const H = 160;
  const xFor = (i: number) =>
    points.length <= 1 ? W / 2 : (i / (points.length - 1)) * (W - 16) + 8;
  const yFor = (kg: number) =>
    8 + ((domain.max - kg) / (domain.max - domain.min)) * (H - 16);
  const line = points
    .map((p, i) => `${xFor(i).toFixed(1)},${yFor(p.weightKg).toFixed(1)}`)
    .join(' ');

  const dataState = status === 'loading' ? (
    <div role="status">
      <span className="sr-only">Cargando…</span>
      <div className="h-64 animate-pulse rounded-lg bg-surface-muted" />
    </div>
  ) : status === 'error' ? (
    <div className={CARD}>
      <p className="text-base text-text">No se pudo cargar el progreso.</p>
      <button type="button" onClick={() => void load()} className={PRIMARY}>
        Reintentar
      </button>
    </div>
  ) : null;

  return (
    <main className="mx-auto flex w-full max-w-md flex-col gap-4 bg-bg p-4">
      <h1 className="text-3xl font-extrabold text-text">Progreso</h1>

      <div role="tablist" aria-label="Secciones de progreso" className="grid grid-cols-3 gap-1 rounded-md bg-surface-muted p-1">
        {TABS.map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            onClick={() => chooseTab(id)}
            className={`h-11 rounded-md text-sm font-semibold ${
              tab === id ? 'bg-surface text-accent' : 'text-muted'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Sin desmontarla: al volver a la pestaña no se carga otra vez. */}
      <div className={tab === 'fuerza' ? 'contents' : 'hidden'}>
        <GoalsCard onRoom={makeRoom} />
      </div>
      <div className={room || tab !== 'fuerza' ? 'contents' : 'hidden'}>
      <StrengthStats view={tab === 'fuerza' ? 'strength' : tab === 'volumen' ? 'volume' : null} />

      {tab === 'fuerza' &&
        (dataState ??
          (body?.prs ? (
            <ProgressChart title="Récords personales" prs={body.prs} />
          ) : (
            <p className={`${CARD} text-base text-text`}>No se pudieron cargar tus récords.</p>
          )))}

      {tab === 'cuerpo' &&
        (dataState ?? (
          <>
            {status === 'old' && <CopyNote />}
            <section aria-label="Peso" className={CARD}>
              <h2 className="text-lg font-bold text-text">
                Peso: {START_WEIGHT_KG} → {GOAL_WEIGHT_KG} kg
              </h2>
              {latest === null ? (
                <p className="text-base text-muted">Sin pesajes aún — registra tu primer peso.</p>
              ) : (
                <>
                  <p className="flex flex-wrap items-baseline justify-between gap-2">
                    <span className="numeric text-4xl text-text">{latest.weightKg.toFixed(1)} kg</span>
                    <span className="text-sm font-semibold text-text">{progressPct}% hacia la meta</span>
                  </p>
                  <p className="text-sm text-muted">
                    Media 7 días:{' '}
                    {data?.mean7 === null || data?.mean7 === undefined
                      ? 'sin pesajes en los últimos 7 días'
                      : `${data.mean7.toFixed(1)} kg (media de ${count(data.daysCounted, 'día', 'días')} con pesaje)`}
                  </p>
                <svg
                  viewBox={`0 0 ${W} ${H}`}
                  role="img"
                  aria-label={`Gráfica de peso, de ${domain.min} a ${domain.max} kg, meta ${GOAL_WEIGHT_KG} kg`}
                  className="w-full"
                >
                  <line
                    x1="0"
                    y1={yFor(GOAL_WEIGHT_KG)}
                    x2={W}
                    y2={yFor(GOAL_WEIGHT_KG)}
                    stroke="var(--color-success)"
                    strokeDasharray="4 4"
                  />
                  <text x="4" y={yFor(GOAL_WEIGHT_KG) - 4} fontSize="11" fill="var(--color-text-muted)">
                    Meta {GOAL_WEIGHT_KG} kg
                  </text>
                  {points.length > 0 && (
                    <polyline
                      points={line}
                      fill="none"
                      stroke="var(--color-accent)"
                      strokeWidth="2"
                    />
                  )}
                  {points.map((p, i) => (
                    <circle
                      key={p.logDate}
                      cx={xFor(i)}
                      cy={yFor(p.weightKg)}
                      r="3"
                      fill="var(--color-accent)"
                    />
                  ))}
                  <text x="4" y={H - 4} fontSize="11" fill="var(--color-text-muted)">
                    {domain.min} kg
                  </text>
                  <text x="4" y="12" fontSize="11" fill="var(--color-text-muted)">
                    {domain.max} kg
                  </text>
                </svg>
                  <p className="text-xs text-muted">
                    El eje va de {domain.min} a {domain.max} kg: nunca empieza en cero, para no
                    exagerar la bajada.
                  </p>
                </>
              )}

              <div className="grid grid-cols-2 gap-2">
                <label className="flex min-w-0 flex-col gap-1 text-sm font-semibold text-text">
                  Peso (kg)
                  <input
                    type="number"
                    inputMode="decimal"
                    min={30}
                    max={300}
                    step={0.1}
                    value={weight}
                    onChange={(e) => setWeight(e.target.value)}
                    placeholder="89.8"
                    className={FIELD}
                  />
                </label>
                <label className="flex min-w-0 flex-col gap-1 text-sm font-semibold text-text">
                  Fecha del pesaje
                  <input
                    type="date"
                    value={weightDate}
                    onChange={(e) => setWeightDate(e.target.value)}
                    className={FIELD}
                  />
                </label>
              </div>
              {weightError && (
                <p role="alert" className="text-sm text-danger">
                  {weightError}
                </p>
              )}
              <button
                type="button"
                onClick={() => void saveWeight()}
                disabled={savingWeight}
                className={PRIMARY}
              >
                {savingWeight ? 'Guardando…' : 'Registrar peso'}
              </button>
              <p className="text-xs text-muted">
                Pesarse dos veces el mismo día actualiza el registro, no crea otro.
              </p>

              <label className="flex items-start gap-3 border-t border-border pt-3 text-base text-text">
                <input
                  type="checkbox"
                  checked={creatineToday}
                  onChange={(e) => toggleCreatine(e.target.checked)}
                  className="mt-1 h-5 w-5 shrink-0 accent-accent"
                />
                <span>
                  Creatina 5 g hoy
                  <span className="block text-sm text-muted">
                    La creatina puede subir la báscula +0.5–2 kg de agua al inicio: eso no es grasa.
                  </span>
                </span>
              </label>
            </section>

            <section aria-label="Medidas" className={CARD}>
              <h2 className="text-lg font-bold text-text">Medidas</h2>
              {latestByMetric.size === 0 ? (
                <p className="text-base text-muted">Sin medidas aún — registra tu primera medida.</p>
              ) : (
                <ul className="flex flex-col divide-y divide-border">
                  {[...latestByMetric.values()].map((m) => (
                    <li key={m.metric} className="flex items-center gap-3 py-2">
                      <span className="min-w-0 flex-1">
                        <span className="block text-base capitalize text-text">{m.metric}</span>
                        <span className="block text-sm text-muted">{m.logDate}</span>
                      </span>
                      <span className="numeric shrink-0 text-lg text-text">{m.valueCm} cm</span>
                    </li>
                  ))}
                </ul>
              )}
              <details>
                <summary className={SUMMARY}>Añadir una medida</summary>
                <div className="flex flex-col gap-2">
                  <div className="grid grid-cols-2 gap-2">
                    <label className="flex min-w-0 flex-col gap-1 text-sm font-semibold text-text">
                      Medida
                      <select
                        value={metric}
                        onChange={(e) => setMetric(e.target.value as MeasurementMetric)}
                        className={`${FIELD} capitalize`}
                      >
                        {METRICS.map((m) => (
                          <option key={m} value={m}>
                            {m}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="flex min-w-0 flex-col gap-1 text-sm font-semibold text-text">
                      Valor (cm)
                      <input
                        type="number"
                        inputMode="decimal"
                        min={10}
                        max={300}
                        step={0.1}
                        value={metricValue}
                        onChange={(e) => setMetricValue(e.target.value)}
                        placeholder="85"
                        className={FIELD}
                      />
                    </label>
                  </div>
                  {metricError && (
                    <p role="alert" className="text-sm text-danger">
                      {metricError}
                    </p>
                  )}
                  <button
                    type="button"
                    onClick={() => void saveMeasurement()}
                    className="h-12 rounded-md bg-surface-muted px-5 text-sm font-semibold text-text"
                  >
                    Registrar medida
                  </button>
                </div>
              </details>
            </section>

            <section aria-label="Fotos de progreso" className={CARD}>
              <h2 className="text-lg font-bold text-text">Fotos de progreso</h2>
              {status === 'saved' || status === 'old' ? (
                <p className="text-base text-muted">
                  {status === 'saved' ? 'Cargando tus fotos…' : 'Sin señal no se ven tus fotos.'}
                </p>
              ) : (data?.photos ?? []).length === 0 ? (
                <p className="text-base text-muted">
                  Sin fotos aún — sube tu primera foto de progreso.
                </p>
              ) : (
                <ul className="grid grid-cols-2 gap-2">
                  {(data?.photos ?? []).map((photo) => (
                    <li key={photo.id ?? photo.storagePath} className="flex flex-col gap-1">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={photo.signedUrl}
                        alt={`Foto de progreso ${SIDE_LABELS[photo.side]} del ${photo.logDate}`}
                        className="w-full rounded-md bg-surface-muted"
                      />
                      <p className="text-xs text-muted">
                        {SIDE_LABELS[photo.side]} · {photo.logDate}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
              <label className="flex flex-col gap-1 text-sm font-semibold text-text">
                Lado
                <select
                  value={photoSide}
                  onChange={(e) => setPhotoSide(e.target.value as PhotoSide)}
                  className={FIELD}
                >
                  {SIDES.map((side) => (
                    <option key={side} value={side}>
                      {SIDE_LABELS[side]}
                    </option>
                  ))}
                </select>
              </label>
              <label className="flex flex-col gap-1 text-sm font-semibold text-text">
                Foto (JPG/PNG, hasta 5 MB)
                <input
                  type="file"
                  accept="image/jpeg,image/png"
                  disabled={uploadingPhoto}
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) void uploadPhoto(file);
                  }}
                  className="w-full min-w-0 text-base font-normal text-text file:mr-3 file:h-12 file:rounded-md file:border-0 file:bg-surface-muted file:px-4 file:text-sm file:font-semibold file:text-text"
                />
              </label>
              {photoError && (
                <p role="alert" className="text-sm text-danger">
                  {photoError}
                </p>
              )}
              <p className="text-xs text-muted">
                Las fotos se guardan en Storage y se ven con URLs firmadas de 15 minutos.
              </p>
            </section>
          </>
        ))}

      <p className="text-xs text-muted">
        Esta app no es consejo médico: registra y muestra tu progreso, no diagnostica ni prescribe.
        Si tienes dudas de salud renal o de presión arterial, consúltalas con tu médico.
      </p>
      </div>
    </main>
  );
}
