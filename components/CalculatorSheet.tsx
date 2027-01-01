'use client';

import { useState } from 'react';
import {
  BAR_KG,
  DEFAULT_PLATES_KG,
  platesFor,
  percentOfOneRm,
  volumeOf,
  warmupSets,
} from '../lib/calculators/calculators';
import { num } from '../lib/format';
import { estimateOneRepMax } from '../lib/prs/brzycki';

/** Las 4 calculadoras de la sesión (DESIGN.md, CalculatorSheet). */
export const CALCULATOR_TABS = [
  'discos',
  'porcentaje',
  'calentamiento',
  'volumen',
] as const;

export type CalculatorTab = (typeof CALCULATOR_TABS)[number];

const TAB_LABELS: Record<CalculatorTab, string> = {
  discos: 'Discos',
  porcentaje: '%1RM',
  calentamiento: 'Calentamiento',
  volumen: 'Volumen',
};

interface CalculatorSheetProps {
  oneRepMaxKg?: number;
  targetWeightKg?: number;
  onClose?: () => void;
}

function parseNumber(value: string): number | null {
  if (value.trim() === '') return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

/**
 * CalculatorSheet — bottom sheet con 4 calculadoras (T12).
 * No sale de la sesión: cerrar vuelve a la serie donde estaba.
 * Discos usa los discos del gimnasio activo (semilla Infinity
 * Gym) y la barra olímpica de 20 kg. El 1RM es estimado
 * (Brzycki), nunca de competencia. Solo clases de tokens.
 */
export default function CalculatorSheet({
  oneRepMaxKg,
  targetWeightKg,
  onClose,
}: CalculatorSheetProps) {
  const [tab, setTab] = useState<CalculatorTab>('discos');
  const [totalKg, setTotalKg] = useState(
    String(targetWeightKg ?? 100),
  );
  const [setWeight, setSetWeight] = useState('100');
  const [setReps, setSetReps] = useState('5');
  const [oneRm, setOneRm] = useState(
    oneRepMaxKg != null ? String(oneRepMaxKg) : '100',
  );
  const [percent, setPercent] = useState('70');
  const [volWeight, setVolWeight] = useState('100');
  const [volReps, setVolReps] = useState('5');
  const [volSets, setVolSets] = useState('4');

  const total = parseNumber(totalKg);
  const plates =
    total != null ? platesFor(total, DEFAULT_PLATES_KG, BAR_KG) : [];
  const plateLoad = total != null ? total - BAR_KG : null;
  const reachedKg = BAR_KG + 2 * plates.reduce((sum, p) => sum + p, 0);
  // Solo avisa si se pidió más que la barra y los discos no alcanzan.
  const short =
    total != null && total > BAR_KG && Math.abs(total - reachedKg) > 0.001;

  const seriesWeight = parseNumber(setWeight);
  const seriesReps = parseNumber(setReps);
  const estimated =
    seriesWeight != null && seriesReps != null
      ? estimateOneRepMax(seriesWeight, Math.trunc(seriesReps))
      : null;

  const oneRmValue = parseNumber(oneRm);
  const percentValue = parseNumber(percent);
  const percentWeight =
    oneRmValue != null && percentValue != null
      ? percentOfOneRm(oneRmValue, percentValue)
      : null;
  const warmup = oneRmValue != null ? warmupSets(oneRmValue) : [];

  const volW = parseNumber(volWeight);
  const volR = parseNumber(volReps);
  const volS = parseNumber(volSets);
  const volume =
    volW != null && volR != null && volS != null
      ? volumeOf(
          Array.from({ length: Math.trunc(volS) }, () => ({
            weightKg: volW,
            reps: Math.trunc(volR),
          })),
        )
      : null;

  return (
    <section
      aria-label="Calculadoras"
      className="flex flex-col gap-3 rounded-lg border border-border bg-surface p-4"
    >
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-lg font-semibold text-text">Calculadoras</h2>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            className="h-12 rounded-md bg-surface px-4 text-sm font-semibold text-accent"
          >
            Cerrar
          </button>
        )}
      </div>

      <div className="flex flex-wrap gap-2" role="tablist">
        {CALCULATOR_TABS.map((t) => (
          <button
            key={t}
            type="button"
            role="tab"
            aria-selected={tab === t}
            onClick={() => setTab(t)}
            className={
              tab === t
                ? 'h-11 rounded-full bg-accent px-3.5 text-sm font-semibold text-on-accent'
                : 'h-11 rounded-full bg-surface px-3.5 text-sm font-semibold text-text'
            }
          >
            {TAB_LABELS[t]}
          </button>
        ))}
      </div>

      {tab === 'discos' && (
        <div className="flex flex-col gap-2">
          <label className="text-sm font-semibold text-text" htmlFor="calc-total">
            Peso total en la barra (kg)
          </label>
          <input
            id="calc-total"
            className="h-12 rounded-md border border-border-input bg-surface px-3 text-base text-text"
            inputMode="decimal"
            value={totalKg}
            onChange={(e) => setTotalKg(e.target.value)}
          />
          <p className="text-sm text-muted">
            Barra: {BAR_KG} kg · Discos por lado:{' '}
            {plates.length > 0 ? plates.join(' + ') : '—'}
            {!short && plateLoad != null && plateLoad > 0
              ? ` (${plateLoad} kg de discos)`
              : ''}
            {short ? `. Con estos discos llegas a ${num(reachedKg)} kg.` : ''}
          </p>
        </div>
      )}

      {tab === 'porcentaje' && (
        <div className="flex flex-col gap-2">
          <label className="text-sm font-semibold text-text" htmlFor="calc-set-weight">
            Peso de la serie (kg)
          </label>
          <input
            id="calc-set-weight"
            className="h-12 rounded-md border border-border-input bg-surface px-3 text-base text-text"
            inputMode="decimal"
            value={setWeight}
            onChange={(e) => setSetWeight(e.target.value)}
          />
          <label className="text-sm font-semibold text-text" htmlFor="calc-set-reps">
            Repeticiones
          </label>
          <input
            id="calc-set-reps"
            className="h-12 rounded-md border border-border-input bg-surface px-3 text-base text-text"
            inputMode="decimal"
            value={setReps}
            onChange={(e) => setSetReps(e.target.value)}
          />
          <p className="text-base text-text">
            1RM estimado:{' '}
            {estimated != null ? `${estimated.toFixed(1)} kg (Brzycki)` : '—'}
          </p>
          <label className="text-sm font-semibold text-text" htmlFor="calc-percent">
            Porcentaje del 1RM
          </label>
          <input
            id="calc-percent"
            className="h-12 rounded-md border border-border-input bg-surface px-3 text-base text-text"
            inputMode="decimal"
            value={percent}
            onChange={(e) => setPercent(e.target.value)}
          />
          <p className="text-base text-text">
            {percentValue != null ? `${percentValue}%` : '—'} del 1RM:{' '}
            {percentWeight != null
              ? `${percentWeight.toFixed(1)} kg`
              : '—'}
          </p>
        </div>
      )}

      {tab === 'calentamiento' && (
        <div className="flex flex-col gap-2">
          <label className="text-sm font-semibold text-text" htmlFor="calc-1rm">
            1RM estimado (kg)
          </label>
          <input
            id="calc-1rm"
            className="h-12 rounded-md border border-border-input bg-surface px-3 text-base text-text"
            inputMode="decimal"
            value={oneRm}
            onChange={(e) => setOneRm(e.target.value)}
          />
          {warmup.length === 0 ? (
            <p className="text-base text-muted">
              Escribe un 1RM válido para ver la rampa.
            </p>
          ) : (
            <ul className="flex flex-col gap-1">
              {warmup.map((s) => (
                <li key={s.percent} className="text-base text-text">
                  {s.percent}% × {s.reps}: {s.weightKg} kg
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {tab === 'volumen' && (
        <div className="flex flex-col gap-2">
          <label className="text-sm font-semibold text-text" htmlFor="calc-vol-weight">
            Peso por serie (kg)
          </label>
          <input
            id="calc-vol-weight"
            className="h-12 rounded-md border border-border-input bg-surface px-3 text-base text-text"
            inputMode="decimal"
            value={volWeight}
            onChange={(e) => setVolWeight(e.target.value)}
          />
          <label className="text-sm font-semibold text-text" htmlFor="calc-vol-reps">
            Repeticiones por serie
          </label>
          <input
            id="calc-vol-reps"
            className="h-12 rounded-md border border-border-input bg-surface px-3 text-base text-text"
            inputMode="decimal"
            value={volReps}
            onChange={(e) => setVolReps(e.target.value)}
          />
          <label className="text-sm font-semibold text-text" htmlFor="calc-vol-sets">
            Número de series
          </label>
          <input
            id="calc-vol-sets"
            className="h-12 rounded-md border border-border-input bg-surface px-3 text-base text-text"
            inputMode="decimal"
            value={volSets}
            onChange={(e) => setVolSets(e.target.value)}
          />
          <p className="text-base text-text">
            Volumen total: {volume != null ? `${num(volume)} kg` : '—'}
          </p>
        </div>
      )}
    </section>
  );
}
