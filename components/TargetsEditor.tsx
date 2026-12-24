'use client';

import { useState } from 'react';
import { num } from '../lib/format';
import { macroKcal, macrosMismatch } from '../lib/nutrition/totals';
import type { NutritionTarget, TargetsByDay } from '../lib/foods/store';
import type { AppliesTo } from '../lib/validation/food';

interface TargetsEditorProps {
  targets: TargetsByDay;
  labels: Record<AppliesTo, string>;
  initial: AppliesTo;
  onSaved: () => void;
}

const FIELDS = [
  ['kcal', 'Kcal'],
  ['proteinG', 'Proteína (g)'],
  ['carbsG', 'Carbohidratos (g)'],
  ['fatG', 'Grasa (g)'],
] as const;

type Form = Record<keyof NutritionTarget, string>;

function toForm(t: NutritionTarget): Form {
  return {
    kcal: String(t.kcal),
    proteinG: String(t.proteinG),
    carbsG: String(t.carbsG),
    fatG: String(t.fatG),
  };
}

/** Editar los objetivos de los tres tipos de día. */
export default function TargetsEditor({ targets, labels, initial, onSaved }: TargetsEditorProps) {
  const [type, setType] = useState<AppliesTo>(initial);
  const [form, setForm] = useState<Form>(() => toForm(targets[initial]));
  const [message, setMessage] = useState('');
  const [saving, setSaving] = useState(false);

  const values: NutritionTarget = {
    kcal: Number(form.kcal),
    proteinG: Number(form.proteinG),
    carbsG: Number(form.carbsG),
    fatG: Number(form.fatG),
  };
  // Number('') es 0: un campo vacío no cuenta como cero.
  const incomplete = Object.values(form).some((v) => v.trim() === '');
  const valid =
    !incomplete &&
    values.kcal >= 500 &&
    values.kcal <= 10000 &&
    [values.proteinG, values.carbsG, values.fatG].every((n) => n >= 0 && n <= 1000);

  async function save() {
    setSaving(true);
    setMessage('');
    try {
      const res = await fetch('/api/nutrition/targets', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ appliesTo: type, ...values }),
      });
      if (!res.ok) throw new Error('target_save_failed');
      setMessage(`Objetivo «${labels[type]}» guardado.`);
      onSaved();
    } catch {
      setMessage('No se pudo guardar. Inténtalo otra vez.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="flex flex-col gap-3 border-t border-border pt-4">
      <div role="group" aria-label="Tipo de día a editar" className="flex flex-wrap gap-2">
        {(Object.keys(labels) as AppliesTo[]).map((key) => (
          <button
            key={key}
            type="button"
            aria-pressed={type === key}
            onClick={() => {
              setType(key);
              setForm(toForm(targets[key]));
              setMessage('');
            }}
            className={
              type === key
                ? 'h-12 rounded-md bg-accent px-4 text-sm font-semibold text-on-accent'
                : 'h-12 rounded-md bg-surface-muted px-4 text-sm font-semibold text-text'
            }
          >
            {labels[key]}
          </button>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-2">
        {FIELDS.map(([key, label]) => (
          <label key={key} className="flex flex-col justify-end gap-2">
            <span className="text-sm font-semibold text-text">{label}</span>
            <input
              type="number"
              inputMode="decimal"
              value={form[key]}
              onChange={(e) => setForm({ ...form, [key]: e.target.value })}
              className="h-12 w-full rounded-md border border-border-input bg-surface px-3 text-base text-text"
            />
          </label>
        ))}
      </div>
      {!incomplete && (
        <p className="text-sm text-muted">Tus macros suman {num(macroKcal(values), 0)} kcal.</p>
      )}
      {!incomplete && macrosMismatch(values) && (
        <p role="status" className="text-sm text-danger">
          Aviso: difieren más de 5 % de las {num(values.kcal, 0)} kcal del objetivo.
        </p>
      )}
      <button
        type="button"
        disabled={!valid || saving}
        onClick={() => void save()}
        className="h-12 shrink-0 rounded-md bg-accent px-5 text-sm font-semibold text-on-accent disabled:opacity-50"
      >
        Guardar objetivo
      </button>
      {!valid && (
        <p className="text-sm text-danger">
          {incomplete
            ? 'Completa los cuatro campos.'
            : 'Las kcal van de 500 a 10000 y cada macro de 0 a 1000 g.'}
        </p>
      )}
      {message && (
        <p role="status" className="text-sm text-text">
          {message}
        </p>
      )}
    </div>
  );
}
