'use client';

import { Camera, ScanBarcode } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import type { LabelDoubt, LabelField } from '../../lib/ai/label';
import { mismatchNote, missingIn, readyToSave, wasSaved, withCode, withLabel, type Draft, type Needed } from '../../lib/foods/draft';
import type { FoodProposal } from '../../lib/foods/openfoodfacts';
import type { FoodRow } from '../../lib/foods/search';
import type { FoodCreateInput, FoodPatchInput } from '../../lib/validation/food';
import LabelReader from '../ai/LabelReader';
import BarcodeScanner from '../BarcodeScanner';

const INPUT = 'h-12 w-full rounded-md border bg-surface px-3 text-base text-text';
const QUIET = 'h-12 rounded-md bg-surface-muted px-5 text-sm font-semibold text-text disabled:opacity-50';

const READ = 'flex h-12 items-center justify-center gap-2 rounded-md bg-surface-muted px-5 text-sm font-semibold text-text disabled:opacity-50';

const NUMBER_FIELDS: [LabelField, string][] = [
  ['kcal', 'Kcal'],
  ['protein', 'Proteína (g)'],
  ['carbs', 'Carbohidratos (g)'],
  ['fat', 'Grasa (g)'],
];
const NEEDED: Record<Needed, string> = {
  name: 'nombre', serving: 'porción', kcal: 'kcal', protein: 'proteína', carbs: 'carbohidratos', fat: 'grasa',
};

interface FoodFormProps {
  draft: Draft;
  /** Con una función: lo que llega tarde se suma a lo que ya se escribió, no lo pisa. */
  onChange: (update: (now: Draft) => Draft) => void;
  /** Devuelven el alimento guardado, o null si no se pudo. */
  onCreate: (input: FoodCreateInput) => Promise<FoodRow | null>;
  onUpdate?: (id: string, input: FoodPatchInput) => Promise<FoodRow | null>;
  onSaved: (food: FoodRow) => void;
  /** Qué hay con ese código; lanza si no se pudo consultar. */
  onCode: (code: string) => Promise<{ food?: FoodRow; proposal?: FoodProposal }>;
  onCancel: () => void;
  /** false si no se pudo borrar. */
  onRemove?: (food: FoodRow) => Promise<boolean>;
  /** De dónde salieron los datos, o por qué faltan. */
  notice: string;
  /** Con el plan por porciones, la app no cuenta calorías. */
  noNumbers: boolean;
}

/** Los datos de un alimento propio: para crearlo o para corregirlo. Nada se guarda sin revisarlo. */
export default function FoodForm({ draft, onChange, onCreate, onUpdate, onSaved, onCode, onCancel, onRemove, notice, noNumbers }: FoodFormProps) {
  const [reading, setReading] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [codeNote, setCodeNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const titleRef = useRef<HTMLHeadingElement>(null);
  const id = useId();
  const { food, proposal, label } = draft;

  // Se abre arriba de la lista: que se vea, y que el lector de pantalla lo anuncie.
  useEffect(() => {
    titleRef.current?.scrollIntoView({ block: 'start' });
    titleRef.current?.focus({ preventScroll: true });
  }, [label?.photo]);

  const doubts = label?.doubts ?? [];
  const mismatch = mismatchNote(draft, noNumbers);
  const serving = Number(draft.serving);
  const converted = food !== null && serving > 0 && serving !== Number(food.serving_g);

  const set = (over: Partial<Draft>) => onChange((now) => ({ ...now, ...over }));

  function setNumber(key: LabelDoubt, value: string) {
    onChange((now) => ({
      ...now,
      // Sin calorías a la vista, salen de los gramos.
      ...(noNumbers && key !== 'serving' && { kcal: '' }),
      [key]: value,
      // Lo que ya corrigió deja de estar en duda.
      label: now.label && { ...now.label, doubts: now.label.doubts.filter((one) => one !== key) },
    }));
  }

  async function addCode(code: string) {
    setScanning(false);
    setCodeNote('Buscando el producto…');
    // Sin señal se agrega igual: solo servía para completar el nombre.
    const found = await onCode(code).catch(() => ({}) as Awaited<ReturnType<typeof onCode>>);
    setCodeNote(found.food ? `Ya tienes «${found.food.name}» con ese código.` : '');
    if (!found.food) onChange((now) => withCode(now, code, found.proposal ?? null));
  }

  /** Un reintento devuelve lo guardado la primera vez: si ya se cambió algo, se corrige. */
  async function create(input: FoodCreateInput): Promise<FoodRow | null> {
    const saved = await onCreate(input);
    if (!saved || !onUpdate || wasSaved(saved, input)) return saved;
    const fix = readyToSave({ ...draft, food: saved }, noNumbers);
    return fix?.kind === 'update' ? onUpdate(fix.id, fix.input) : null;
  }

  async function save() {
    const ready = readyToSave(draft, noNumbers);
    if (!ready) {
      const missing = missingIn(draft, noNumbers);
      setError(`Completa: ${missing.map((key) => NEEDED[key]).join(', ')}.`);
      document.getElementById(`${id}-${missing[0]}`)?.focus();
      return;
    }
    setError('');
    setSaving(true);
    const saved = ready.kind === 'create' ? await create(ready.input) : ((await onUpdate?.(ready.id, ready.input)) ?? null);
    setSaving(false);
    if (saved) onSaved(saved);
    else setError('No se pudo guardar. Inténtalo otra vez.');
  }

  async function remove(own: FoodRow) {
    setError('');
    setSaving(true);
    const removed = await onRemove!(own);
    setSaving(false);
    if (!removed) setError('No se pudo borrar. Inténtalo otra vez.');
  }

  const readButton = (
    <button
      type="button"
      onClick={() => setReading(true)}
      className={READ}
    >
      <Camera aria-hidden="true" className="h-5 w-5" />
      {label ? 'Tomar otra foto' : 'Leer la etiqueta con una foto'}
    </button>
  );

  return (
    // Mientras guarda o borra no se toca nada: se perdería lo que se escriba.
    <fieldset disabled={saving} aria-busy={saving} className="flex min-w-0 flex-col gap-3">
      <h3 ref={titleRef} tabIndex={-1} className="scroll-mt-4 text-lg font-semibold text-text focus:outline-none">
        {food ? 'Corregir alimento' : 'Crear alimento propio'}
      </h3>
      {!notice && !label && (
        <p className="text-sm text-muted">
          {food ? 'Lo que ya registraste no cambia.' : 'Solo lo verás tú. Se guarda con tu usuario, no en la base compartida.'}
        </p>
      )}
      {proposal && (
        <p className="text-sm text-muted">
          Datos de{' '}
          <a
            href={`https://world.openfoodfacts.org/product/${proposal.barcode}`}
            target="_blank"
            rel="noreferrer"
            className="text-accent underline"
          >
            Open Food Facts
          </a>
          , disponibles bajo la{' '}
          <a
            href="https://opendatacommons.org/licenses/odbl/1-0/"
            target="_blank"
            rel="noreferrer"
            className="text-accent underline"
          >
            Open Database License
          </a>
        </p>
      )}

      {!label && readButton}
      {(['name', 'brand'] as const).map((key) => (
        <label key={key} className="flex flex-col gap-2">
          <span className="text-sm font-semibold text-text">{key === 'name' ? 'Nombre' : 'Marca (opcional)'}</span>
          <input
            id={`${id}-${key}`}
            type="text"
            value={draft[key]}
            maxLength={key === 'name' ? 100 : 120}
            onChange={(e) => set({ [key]: e.target.value })}
            className={`${INPUT} border-border-input`}
          />
        </label>
      ))}
      {draft.barcode ? (
        <p className="text-sm text-muted">Código: {draft.barcode}</p>
      ) : (
        !food && (
          <button type="button" onClick={() => setScanning(true)} className={`${READ} w-full`}>
            <ScanBarcode aria-hidden="true" className="h-5 w-5" />
            Agregar su código de barras
          </button>
        )
      )}
      <p role="status" className={codeNote ? 'text-sm text-text' : 'sr-only'}>
        {codeNote}
      </p>
      {label && (
        <figure className="flex flex-col gap-2">
          {/* eslint-disable-next-line @next/next/no-img-element -- es un data: local */}
          <img src={label.photo} alt="Tu foto de la etiqueta" className="max-h-80 w-full rounded-md border border-border object-contain" />
          <figcaption className="text-base text-text">
            {NUMBER_FIELDS.every(([key]) => doubts.includes(key))
              ? 'Algo no cuadra: compara cada valor con tu foto.'
              : 'Compara los valores con tu foto antes de guardar.'}
          </figcaption>
          {readButton}
        </figure>
      )}
      <label className="flex flex-col gap-2">
        <span className="text-sm font-semibold text-text">Porción (g)</span>
        <input
          id={`${id}-serving`}
          type="number"
          inputMode="decimal"
          value={draft.serving}
          readOnly={draft.fixed}
          aria-describedby={doubts.includes('serving') ? `${id}-serving-duda` : undefined}
          onChange={(e) => setNumber('serving', e.target.value)}
          className={`${INPUT} ${doubts.includes('serving') ? 'border-2 border-warning' : 'border-border-input'}`}
        />
      </label>
      {doubts.includes('serving') && (
        <p id={`${id}-serving-duda`} className="text-sm font-semibold text-warning">
          La tabla no dice claro de cuánto son sus números: revísalo.
        </p>
      )}
      {label && draft.serving === '' && (
        <p className="text-sm text-text">La etiqueta no deja claro de cuántos gramos son estos valores: escríbelo.</p>
      )}
      {label?.liquid && <p className="text-sm text-muted">La etiqueta viene en mililitros: aquí 1 ml cuenta como 1 g.</p>}
      {converted && (
        <p className="text-sm text-muted">
          Se guarda por {Number(food.serving_g)} g, como estaba, para que tu diario no cambie.
        </p>
      )}
      <div className="grid grid-cols-2 gap-2">
        {NUMBER_FIELDS.filter(([key]) => key !== 'kcal' || !noNumbers).map(([key, text]) => {
          const doubt = doubts.includes(key);
          return (
            // El aviso va arriba del campo: así los dos de la fila quedan parejos.
            <div key={key} className="flex min-w-0 flex-col justify-end gap-2">
              <label htmlFor={`${id}-${key}`} className="text-sm font-semibold text-text">
                {text}
              </label>
              {doubt && (
                <p id={`${id}-${key}-duda`} className="text-sm font-semibold text-warning">
                  No cuadra: revísalo
                </p>
              )}
              <input
                id={`${id}-${key}`}
                type="number"
                inputMode="decimal"
                value={draft[key]}
                aria-describedby={doubt ? `${id}-${key}-duda` : undefined}
                onChange={(e) => setNumber(key, e.target.value)}
                className={`${INPUT} ${doubt ? 'border-2 border-warning' : 'border-border-input'}`}
              />
            </div>
          );
        })}
      </div>
      {mismatch && <p className="text-sm text-warning">{mismatch}</p>}
      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => void save()}
          className="h-12 rounded-md bg-accent px-5 text-sm font-semibold text-on-accent disabled:opacity-50"
        >
          {saving ? 'Un momento…' : food ? 'Guardar cambios' : 'Guardar alimento'}
        </button>
        <button type="button" onClick={onCancel} className={QUIET}>
          Cancelar
        </button>
      </div>
      {food && onRemove && (
        <button
          type="button"
          onClick={() => void remove(food)}
          className="flex h-12 w-fit items-center text-sm font-semibold text-danger disabled:opacity-50"
        >
          Borrar alimento
        </button>
      )}

      {reading && (
        <LabelReader
          onClose={() => setReading(false)}
          onRead={(read, photo) => {
            setReading(false);
            onChange((now) => withLabel(now, read, photo));
          }}
        />
      )}
      {scanning && <BarcodeScanner onCode={(code) => void addCode(code)} onClose={() => setScanning(false)} />}
    </fieldset>
  );
}
