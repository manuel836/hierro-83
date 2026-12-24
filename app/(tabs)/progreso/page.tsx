'use client';

import { useCallback, useEffect, useState } from 'react';
import ProgressChart from '../../../components/ProgressChart';
import StrengthStats from '../../../components/StrengthStats';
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
import type { MeasurementMetric, PhotoSide } from '../../../lib/validation/weight';

const METRICS: MeasurementMetric[] = [
  'cintura',
  'cadera',
  'pecho',
  'brazo',
  'muslo',
  'cuello',
];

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

/**
 * Página de progreso — peso 90 → 83, medidas, fotos (S16, T7; F05).
 * Gráfica de peso con tendencia y meta 83 kg: el eje nunca
 * empieza en cero (dominio desde chartDomain). Un día sin
 * pesaje no es cero y no cuenta en la media de 7 días. La
 * creatina se registra como hábito local del día, con el aviso
 * de +0.5–2 kg de agua al inicio. Las fotos se suben a Storage
 * y se leen con URLs firmadas de 15 min. Aviso visible: esta
 * app no es consejo médico.
 */
export default function ProgresoPage() {
  const [data, setData] = useState<ProgressResponse | null>(null);
  const [prs, setPrs] = useState<ProgressChartPr[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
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

  const load = useCallback(async () => {
    setLoading(true);
    setError(false);
    try {
      const [progressRes, prsRes] = await Promise.all([
        fetch('/api/progress/weight'),
        fetch('/api/progress/prs'),
      ]);
      if (!progressRes.ok) throw new Error('progress_failed');
      setData((await progressRes.json()) as ProgressResponse);
      if (prsRes.ok) {
        const prsJson = (await prsRes.json()) as { prs: ProgressChartPr[] };
        setPrs(prsJson.prs ?? []);
      }
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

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

  return (
    <main className="mx-auto flex w-full max-w-xl flex-col gap-6 px-4 py-6">
      <h1 className="text-3xl font-bold text-text">Progreso</h1>

      <p className="rounded-lg border border-border bg-surface-muted p-4 text-sm text-muted">
        Esta app no es consejo médico: registra y muestra tu progreso,
        no diagnostica ni prescribe. Si tienes dudas de salud renal o
        de presión arterial, consúltalas con tu médico.
      </p>

      <StrengthStats />

      {loading ? (
        <p className="text-base text-muted">Cargando progreso…</p>
      ) : error ? (
        <div className="rounded-lg border border-border bg-surface p-4">
          <p className="text-base text-text">
            No se pudo cargar el progreso.
          </p>
          <button
            type="button"
            onClick={() => void load()}
            className="mt-2 h-12 rounded-md bg-accent px-5 text-sm font-semibold text-on-accent"
          >
            Reintentar
          </button>
        </div>
      ) : (
        <>
          <section
            aria-label="Peso"
            className="flex flex-col gap-3 rounded-lg border border-border bg-surface p-4"
          >
            <h2 className="text-xl font-semibold text-text">
              Peso: {START_WEIGHT_KG} → {GOAL_WEIGHT_KG} kg
            </h2>
            {latest === null ? (
              <p className="text-base text-muted">
                Sin pesajes aún — registra tu primer peso.
              </p>
            ) : (
              <>
                <p className="text-xl font-bold text-text">
                  {latest.weightKg.toFixed(1)} kg · {progressPct}% hacia la
                  meta
                </p>
                <p className="text-sm text-muted">
                  Media 7 días:{' '}
                  {data?.mean7 === null || data?.mean7 === undefined
                    ? 'sin pesajes en los últimos 7 días'
                    : `${data.mean7.toFixed(1)} kg (media de ${data.daysCounted} días con pesaje)`}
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
                <p className="text-sm text-muted">
                  El eje va de {domain.min} a {domain.max} kg: nunca empieza
                  en cero, para no exagerar la bajada.
                </p>
              </>
            )}

            <div className="flex flex-col gap-2">
              <label htmlFor="peso-fecha" className="text-sm font-semibold text-text">
                Fecha del pesaje
              </label>
              <input
                id="peso-fecha"
                type="date"
                value={weightDate}
                onChange={(e) => setWeightDate(e.target.value)}
                className="h-12 rounded-md border border-border-input bg-surface px-3 text-base text-text"
              />
              <label htmlFor="peso-kg" className="text-sm font-semibold text-text">
                Peso (kg)
              </label>
              <input
                id="peso-kg"
                type="number"
                inputMode="decimal"
                min={30}
                max={300}
                step={0.1}
                value={weight}
                onChange={(e) => setWeight(e.target.value)}
                placeholder="89.8"
                className="h-12 rounded-md border border-border-input bg-surface px-3 text-base text-text"
              />
              {weightError && (
                <p role="alert" className="text-sm text-danger">
                  {weightError}
                </p>
              )}
              <button
                type="button"
                onClick={() => void saveWeight()}
                disabled={savingWeight}
                className="h-12 rounded-md bg-accent px-5 text-sm font-semibold text-on-accent disabled:opacity-50"
              >
                {savingWeight ? 'Guardando…' : 'Registrar peso'}
              </button>
              <p className="text-sm text-muted">
                Pesarse dos veces el mismo día actualiza el registro, no
                crea otro.
              </p>
            </div>

            <label className="flex items-start gap-2 text-base text-text">
              <input
                type="checkbox"
                checked={creatineToday}
                onChange={(e) => toggleCreatine(e.target.checked)}
                className="mt-1 h-5 w-5 accent-accent"
              />
              <span>
                Creatina 5 g hoy
                <span className="block text-sm text-muted">
                  La creatina puede subir la báscula +0.5–2 kg de agua al
                  inicio: eso no es grasa.
                </span>
              </span>
            </label>
          </section>

          <ProgressChart title="Récords personales" prs={prs} />

          <section
            aria-label="Medidas"
            className="flex flex-col gap-3 rounded-lg border border-border bg-surface p-4"
          >
            <h2 className="text-xl font-semibold text-text">Medidas</h2>
            {latestByMetric.size === 0 ? (
              <p className="text-base text-muted">
                Sin medidas aún — registra tu primera medida.
              </p>
            ) : (
              <ul className="flex flex-col gap-1">
                {[...latestByMetric.values()].map((m) => (
                  <li key={m.metric} className="text-base text-text">
                    {m.metric}: {m.valueCm} cm · {m.logDate}
                  </li>
                ))}
              </ul>
            )}
            <div className="flex flex-col gap-2">
              <label htmlFor="medida-metrica" className="text-sm font-semibold text-text">
                Medida
              </label>
              <select
                id="medida-metrica"
                value={metric}
                onChange={(e) => setMetric(e.target.value as MeasurementMetric)}
                className="h-12 rounded-md border border-border-input bg-surface px-3 text-base text-text"
              >
                {METRICS.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
              <label htmlFor="medida-cm" className="text-sm font-semibold text-text">
                Valor (cm)
              </label>
              <input
                id="medida-cm"
                type="number"
                inputMode="decimal"
                min={10}
                max={300}
                step={0.1}
                value={metricValue}
                onChange={(e) => setMetricValue(e.target.value)}
                placeholder="85"
                className="h-12 rounded-md border border-border-input bg-surface px-3 text-base text-text"
              />
              {metricError && (
                <p role="alert" className="text-sm text-danger">
                  {metricError}
                </p>
              )}
              <button
                type="button"
                onClick={() => void saveMeasurement()}
                className="h-12 rounded-md bg-accent px-5 text-sm font-semibold text-on-accent"
              >
                Registrar medida
              </button>
            </div>
          </section>

          <section
            aria-label="Fotos de progreso"
            className="flex flex-col gap-3 rounded-lg border border-border bg-surface p-4"
          >
            <h2 className="text-xl font-semibold text-text">
              Fotos de progreso
            </h2>
            {(data?.photos ?? []).length === 0 ? (
              <p className="text-base text-muted">
                Sin fotos aún — sube tu primera foto de progreso.
              </p>
            ) : (
              <ul className="flex flex-col gap-3">
                {(data?.photos ?? []).map((photo) => (
                  <li key={photo.id ?? photo.storagePath} className="flex flex-col gap-1">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={photo.signedUrl}
                      alt={`Foto de progreso ${SIDE_LABELS[photo.side]} del ${photo.logDate}`}
                      className="w-full rounded-lg border border-border"
                    />
                    <p className="text-sm text-muted">
                      {SIDE_LABELS[photo.side]} · {photo.logDate}
                    </p>
                  </li>
                ))}
              </ul>
            )}
            <p className="text-sm text-muted">
              Las fotos se guardan en Storage y se ven con URLs firmadas de
              15 minutos.
            </p>
            <div className="flex flex-col gap-2">
              <label htmlFor="foto-lado" className="text-sm font-semibold text-text">
                Lado
              </label>
              <select
                id="foto-lado"
                value={photoSide}
                onChange={(e) => setPhotoSide(e.target.value as PhotoSide)}
                className="h-12 rounded-md border border-border-input bg-surface px-3 text-base text-text"
              >
                {SIDES.map((s) => (
                  <option key={s} value={s}>
                    {SIDE_LABELS[s]}
                  </option>
                ))}
              </select>
              <label htmlFor="foto-archivo" className="text-sm font-semibold text-text">
                Foto (JPG/PNG, hasta 5 MB)
              </label>
              <input
                id="foto-archivo"
                type="file"
                accept="image/jpeg,image/png"
                disabled={uploadingPhoto}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void uploadPhoto(file);
                }}
                className="text-base text-text"
              />
              {photoError && (
                <p role="alert" className="text-sm text-danger">
                  {photoError}
                </p>
              )}
            </div>
          </section>
        </>
      )}
    </main>
  );
}
