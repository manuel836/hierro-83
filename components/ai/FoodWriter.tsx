'use client';

import { Camera } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { flushSync } from 'react-dom';
import { hand } from '../../lib/ai/handoff';
import { platePhoto } from '../../lib/ai/photo';
import { plateRange, type Sight } from '../../lib/ai/plate';
import { scaleFoodMacros, servingsFor, type FoodRow, type PortionUnit } from '../../lib/foods/search';
import { count, num, parseNumber } from '../../lib/format';
import type { Registered } from '../../lib/nutriplan/today';
import type { MenuMeal } from '../../lib/nutriplan/types';
import AiGate from './AiGate';
import PlannedCard from './PlannedCard';
import { useAi } from './useAi';
import WrittenRow, { type Row } from './WrittenRow';
import { useNoMenu } from '../nutriplan/NoMenuCard';

interface FoodWriterProps {
  foods: FoodRow[];
  /** Porciones que suele anotar, por alimento. */
  usual?: Record<string, number>;
  /** Lo que comió hace poco, para ofrecerlo al cambiar un alimento. */
  recentIds?: string[];
  /** Plan por porciones: no se enseña ni una caloría ni gramos de macros. */
  noNumbers: boolean;
  /** Fecha y comida: si cambian, lo que se guarda ya no es lo mismo. */
  destination?: string;
  /** Lo que ya trae de otra pantalla: se entiende solo, en cuanto haya permiso. */
  given?: { photo?: File; text?: string } | null;
  /** Guarda todo; false si no se pudo (el aviso lo pone este componente). */
  onSave: (items: { foodId: string; servings: number }[], requestId: string) => Promise<boolean>;
  /** Abre el buscador con lo que no se encontró. */
  onSearch: (text: string) => void;
  /** La foto resultó ser de una etiqueta. */
  onLabel: (photo: File) => void;
  /** El menú del día que se está viendo: si lo de la foto es una de sus comidas, se pregunta. */
  planned?: {
    date: string;
    find: (items: { foodId: string; grams: number }[]) => Promise<MenuMeal | null>;
    save: (meal: MenuMeal) => Promise<Registered>;
  };
}

interface Item {
  said: string;
  foodId: string | null;
  portion?: number | null;
  amount?: number;
  grams?: number;
  guessed?: boolean;
}

const PRIMARY =
  'flex min-h-14 w-full items-center justify-center gap-2 rounded-md bg-accent px-5 text-base font-semibold text-on-accent disabled:opacity-50';
const SECONDARY =
  'flex min-h-12 w-full items-center justify-center gap-2 rounded-md bg-surface-muted px-5 text-sm font-semibold text-text disabled:opacity-50';
const CHOICE = 'min-h-12 rounded-md bg-surface px-2 text-sm font-semibold text-text';
const UNREADABLE = 'No pude abrir esa foto. Prueba con otra.';
const NO_FOOD = 'No vi comida en esa foto. Prueba con otra, o escríbelo.';
const NOT_PLANNED: Record<Exclude<Registered, 'saved'>, string> = {
  missing: 'Falta un alimento de este platillo en la biblioteca. Cámbialo en tu menú y regístralo allá.',
  noted: 'Esa comida ya tiene algo anotado. Revisa tu diario.',
  failed: 'No se pudo anotar. Inténtalo otra vez.',
  unsure: 'No sé si alcanzó a anotarse. Cuando vuelva la señal, revisa tu diario antes de guardar otra vez.',
};
/** Mientras no se escribe el peso, el renglón no enseña cifras ni marca error. */
const UNWEIGHED = { kcal: 0, proteinG: 0, carbsG: 0, fatG: 0 };

/** Lo que tenía un renglón antes de vaciarlo para pesar. */
type Before = Pick<Row, 'foodId' | 'portion' | 'amount' | 'guessed'>;

/** En gramos y sin cantidad, apuntando lo que tenía. */
function blank(row: Row, before: Map<number, Before>): Row {
  const { foodId, portion, amount, guessed } = row;
  before.set(row.key, { foodId, portion, amount, guessed });
  return { ...row, portion: null, amount: '', guessed: false };
}

const ELSEWHERE: Record<Exclude<Sight, 'comida'>, { text: string; label: string }> = {
  etiqueta: { text: 'Esa foto es de una etiqueta. Con sus valores puedo crear el alimento.', label: 'Leer la etiqueta' },
  precios: { text: 'En esa foto hay precios. Van en tu lista del súper.', label: 'Llevarla a mi lista' },
};

function toRow(item: Item, key: number, food: FoodRow | undefined, seen: boolean): Row {
  const asked = item.portion ?? null;
  // Con la biblioteca vieja la porción puede no existir: se pasa a gramos.
  const portion = asked !== null && food?.portions?.[asked] ? asked : null;
  const amount = portion === asked ? item.amount : item.grams;
  return {
    key,
    said: item.said,
    seen,
    foodId: food ? item.foodId : null,
    portion,
    amount: String(amount ?? ''),
    guessed: item.guessed === true,
  };
}

function servingsOf(row: Row, food: FoodRow): number | null {
  const unit: PortionUnit =
    row.portion === null
      ? { kind: 'grams' }
      : { kind: 'portion', grams: food.portions![row.portion].grams };
  return servingsFor(unit, parseNumber(row.amount), Number(food.serving_g));
}

/** Decir lo que se comió, con una foto o escrito; revisar lo reconocido y guardarlo de una vez. */
export default function FoodWriter({
  foods,
  usual,
  recentIds,
  noNumbers,
  destination = '',
  given = null,
  onSave,
  onSearch,
  onLabel,
  planned,
}: FoodWriterProps) {
  const router = useRouter();
  const ai = useAi('food');
  const eye = useAi('plate');
  const [text, setText] = useState('');
  /** Lo que se agrega a una revisión ya empezada. */
  const [more, setMore] = useState('');
  /** Null mientras se escribe o se elige la foto. */
  const [rows, setRows] = useState<Row[] | null>(null);
  const [photo, setPhoto] = useState('');
  const [opening, setOpening] = useState(false);
  const [photoProblem, setPhotoProblem] = useState('');
  /** Llegó una foto y esta comida sigue sin guardar: la persona dice qué hacer. */
  const [doubling, setDoubling] = useState(false);
  /** La foto no era de comida, sino de algo que va en otra parte. */
  const [other, setOther] = useState<keyof typeof ELSEWHERE | null>(null);
  /** Sin menú no hay lista del súper a donde llevar los precios. */
  const noList = useNoMenu(other === 'precios') && other === 'precios';
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  /** La comida del menú que se parece a la foto, y de qué día. */
  const [offer, setOffer] = useState<{ meal: MenuMeal; date: string } | null>(null);
  const [matching, setMatching] = useState(false);
  const [planning, setPlanning] = useState(false);
  const [planProblem, setPlanProblem] = useState('');
  /** Va a pesar: los renglones se llenan a mano. */
  const [weighing, setWeighing] = useState(false);
  /** Con báscula, lo que traía cada renglón; null si no. En una referencia: una foto puede llegar después. */
  const weighed = useRef<Map<number, Before> | null>(null);
  const list = useRef<HTMLUListElement>(null);
  const busy = useRef(false);
  /** Reintentar lo mismo conserva su id; si cambió, estrena uno. */
  const attempt = useRef<{ key: string; id: string } | null>(null);
  const file = useRef<File | null>(null);
  const next = useRef<File | null>(null);
  /** De qué foto va la cuenta: lo que llegue de una anterior ya no vale. */
  const turn = useRef(0);
  const taken = useRef<FoodWriterProps['given']>(null);
  const area = useRef<HTMLTextAreaElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const reviewing = rows !== null;

  useEffect(() => {
    if (reviewing) heading.current?.focus();
  }, [reviewing]);

  const byId = new Map(foods.map((f) => [f.id, f]));
  const found = (rows ?? []).flatMap((row) => {
    const food = row.foodId ? byId.get(row.foodId) : undefined;
    if (!food) return [];
    const servings = servingsOf(row, food);
    const scaled = servings === null ? null : scaleFoodMacros(food, servings);
    return [{ row, food, servings, scaled }];
  });
  const missing = (rows ?? []).filter((row) => !row.foodId || !byId.has(row.foodId));
  const valid = found.length > 0 && found.every((f) => f.servings !== null);
  const total = found.reduce(
    (sum, f) => ({
      kcal: sum.kcal + (f.scaled?.kcal ?? 0),
      proteinG: sum.proteinG + (f.scaled?.proteinG ?? 0),
    }),
    { kcal: 0, proteinG: 0 },
  );
  const [low, high] = plateRange(total.kcal);
  const byPhoto = (rows ?? []).some((row) => row.seen);
  // Las dos ayudas gastan del mismo tope: el menor es el último dato.
  const lefts = [ai.left, eye.left].filter((n) => n !== null);
  const left = lefts.length > 0 ? Math.min(...lefts) : null;
  const reading = ai.sending || eye.sending || opening || matching;
  const seeing = eye.sending || matching;
  const asking = offer && offer.date === planned?.date ? offer.meal : null;

  /** Pone lo reconocido en la revisión, después de lo que ya tenga. */
  const review = (items: Item[], seen: boolean) =>
    setRows((prev) => {
      const first = Math.max(-1, ...(prev ?? []).map((row) => row.key)) + 1;
      const next = items.map((item, i) =>
        toRow(item, first + i, item.foodId ? byId.get(item.foodId) : undefined, seen),
      );
      const before = weighed.current;
      // Una llave que se repite no hereda lo que tenía la anterior.
      next.forEach((row) => before?.delete(row.key));
      return [...(prev ?? []), ...(before && seen ? next.map((row) => (row.foodId ? blank(row, before) : row)) : next)];
    });

  function stopWeighing() {
    weighed.current = null;
    setWeighing(false);
  }

  function weigh() {
    setFailed(false);
    setOffer(null);
    const before = new Map<number, Before>();
    flushSync(() => {
      weighed.current = before;
      setWeighing(true);
      setRows((prev) => (prev ?? []).map((row) => (row.foodId && byId.has(row.foodId) ? blank(row, before) : row)));
    });
    list.current?.querySelector('input')?.focus();
  }

  /** Lo de la foto regresa solo a los renglones que siguen vacíos. */
  function unweigh() {
    const before = weighed.current;
    stopWeighing();
    setRows((prev) =>
      (prev ?? []).map((row) => {
        const old = before?.get(row.key);
        if (!old || row.amount.trim() !== '') return row;
        if (old.foodId === row.foodId) return { ...row, ...old };
        // Cambió de alimento: la medida era del anterior, los gramos no.
        const grams = old.portion === null ? parseNumber(old.amount) : parseNumber(old.amount) * (byId.get(old.foodId!)?.portions?.[old.portion]?.grams ?? 0);
        return grams > 0 ? { ...row, portion: null, amount: String(Math.round(grams)) } : row;
      }),
    );
  }

  async function understand(said: string) {
    const answer = await ai.ask<{ items: Item[] }>({ text: said.trim() });
    if (!answer) return;
    setFailed(false);
    setPhoto('');
    setPhotoProblem('');
    setOffer(null);
    review(answer.items, false);
  }

  async function add(event: FormEvent) {
    event.preventDefault();
    if (more.trim().length < 2 || ai.sending) return;
    const answer = await ai.ask<{ items: Item[] }>({ text: more.trim() });
    if (!answer) return;
    setFailed(false);
    setMore('');
    // Anotar lo del plan dejaría fuera lo que acaba de agregar.
    setOffer(null);
    review(answer.items, false);
  }

  /** `fresh`: con esta foto empieza la revisión. */
  async function see(image: string, fresh: boolean) {
    const mine = turn.current;
    setPhotoProblem('');
    const answer = await eye.ask<{ sight: Sight; items: Item[] }>({ photo: image });
    if (!answer) return;
    setFailed(false);
    if (answer.sight !== 'comida') setOther(answer.sight);
    else if (answer.items.length === 0) setPhotoProblem(NO_FOOD);
    else {
      let meal: MenuMeal | null = null;
      if (fresh && planned) {
        setMatching(true);
        try {
          meal = await planned.find(
            answer.items.flatMap(({ foodId, grams }) => (foodId && grams ? [{ foodId, grams }] : [])),
          );
        } catch {
          // Sin el menú, la revisión sigue como siempre.
        }
        if (mine !== turn.current) return;
        setMatching(false);
      }
      review(answer.items, true);
      setPlanProblem('');
      setOffer(meal && { meal, date: planned!.date });
    }
  }

  /** `keep`: lo que vea se suma a lo que ya se está revisando. */
  async function look(chosen: File, keep = false) {
    const mine = (turn.current += 1);
    ai.cancel();
    eye.cancel();
    file.current = chosen;
    next.current = null;
    setDoubling(false);
    if (!keep) {
      setRows(null);
      setMore('');
      stopWeighing();
    }
    setOffer(null);
    setMatching(false);
    setOther(null);
    setPhoto('');
    setPhotoProblem('');
    setOpening(true);
    let image = '';
    try {
      image = await platePhoto(chosen);
    } catch {
      // Se dice abajo, si esta foto sigue siendo la que va.
    }
    if (mine !== turn.current) return;
    setPhoto(image);
    setOpening(false);
    if (image) await see(image, !keep);
    else setPhotoProblem(UNREADABLE);
  }

  const ready = ai.state === 'ready';
  useEffect(() => {
    if (!given || !ready || taken.current === given) return;
    taken.current = given;
    if (given.photo && (rows ?? []).length > 0) {
      next.current = given.photo;
      setDoubling(true);
    } else if (given.photo) void look(given.photo);
    else if (given.text) {
      setText(given.text);
      setRows(null);
      void understand(given.text);
    }
    // Solo cuando llega algo nuevo o cuando acaba de aceptar el aviso.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [given, ready]);

  function choose(event: ChangeEvent<HTMLInputElement>) {
    const input = event.target;
    const chosen = input.files?.[0];
    // Vacío, para poder elegir la misma foto otra vez.
    input.value = '';
    // Con una revisión abierta, es el otro plato o la bebida.
    if (chosen) void look(chosen, reviewing);
  }

  function takeElsewhere() {
    if (!file.current || !other) return;
    if (other === 'etiqueta') onLabel(file.current);
    else {
      hand({ to: 'precios', photo: file.current });
      router.push('/nutricion/super');
    }
    setOther(null);
    setPhoto('');
  }

  function change(key: number, patch: Partial<Row>) {
    setFailed(false);
    // Si corrige lo de la foto, ya contestó que no es lo del plan.
    setOffer(null);
    setRows((prev) =>
      (prev ?? []).map((row) => (row.key === key ? { ...row, guessed: false, ...patch } : row)),
    );
  }

  function remove(key: number) {
    setFailed(false);
    setRows((prev) => (prev ?? []).filter((row) => row.key !== key));
    // El botón desaparece: el foco no debe irse al fondo, ni la hoja brincar arriba.
    heading.current?.focus({ preventScroll: true });
  }

  function restart() {
    turn.current += 1;
    ai.cancel();
    eye.cancel();
    next.current = null;
    setFailed(false);
    setMore('');
    setOther(null);
    setPhotoProblem('');
    setOpening(false);
    setDoubling(false);
    setOffer(null);
    setMatching(false);
    stopWeighing();
    flushSync(() => {
      setRows(null);
      setPhoto('');
    });
    area.current?.focus();
  }

  async function save() {
    // A media lectura no: lo que falta por llegar se quedaría fuera.
    if (busy.current || !valid || reading) return;
    busy.current = true;
    setSaving(true);
    setFailed(false);
    const items = found.map((f) => ({ foodId: f.food.id!, servings: f.servings! }));
    const key = JSON.stringify({ destination, items });
    if (attempt.current?.key !== key) attempt.current = { key, id: crypto.randomUUID() };
    const saved = await onSave(items, attempt.current.id);
    if (saved) {
      finish();
    } else {
      setFailed(true);
    }
    busy.current = false;
    setSaving(false);
  }

  /** Ya quedó en el diario: la hoja vuelve a empezar. */
  function finish() {
    attempt.current = null;
    setText('');
    setMore('');
    setPhoto('');
    setRows(null);
    setOffer(null);
    stopWeighing();
    // La foto que esperaba empieza su propia comida.
    if (next.current) void look(next.current);
  }

  async function takePlanned() {
    if (busy.current || !asking || reading) return;
    busy.current = true;
    setPlanning(true);
    setPlanProblem('');
    setFailed(false);
    const result = await planned!.save(asking).catch((): Registered => 'failed');
    if (result === 'saved') finish();
    else setPlanProblem(NOT_PLANNED[result]);
    busy.current = false;
    setPlanning(false);
  }

  function refusePlanned() {
    setOffer(null);
    // El botón desaparece: el foco no debe irse al fondo.
    heading.current?.focus({ preventScroll: true });
  }

  const problem = photoProblem || eye.problem;
  /** Cómo va la foto; vacío si no hay nada que decir. */
  const looking = seeing ? (
    <>
      <p role="status" className="text-base text-text">Viendo tu comida… tarda unos segundos.</p>
      <div aria-hidden="true" className="h-2 animate-pulse rounded-full bg-accent motion-reduce:animate-none" />
      {eye.sending && (
        <button type="button" onClick={eye.cancel} className={SECONDARY}>
          Cancelar
        </button>
      )}
    </>
  ) : other ? (
    <>
      <p role="alert" className="text-base text-text">
        {noList ? 'En esa foto hay precios, no comida. Tu plan va sin lista del súper.' : ELSEWHERE[other].text}
      </p>
      {/* Irse a la lista tiraría la comida que está revisando. */}
      {!noList && !(reviewing && other === 'precios') && (
        <button type="button" onClick={takeElsewhere} className={reviewing ? SECONDARY : PRIMARY}>
          {ELSEWHERE[other].label}
        </button>
      )}
    </>
  ) : (
    <>
      {problem && <p role="alert" className="text-base text-danger">{problem}</p>}
      {opening && <p role="status" className="text-sm text-muted">Abriendo la foto…</p>}
      {photo && !photoProblem && (!reviewing || eye.problem) && (
        <button type="button" onClick={() => void see(photo, !reviewing)} className={reviewing ? SECONDARY : PRIMARY}>
          Reintentar
        </button>
      )}
    </>
  );
  const picture = photo && (
    // eslint-disable-next-line @next/next/no-img-element -- es un data: local
    <img
      src={photo}
      alt="La foto que tomaste"
      className={`${reviewing ? 'max-h-40' : 'max-h-60'} w-full rounded-md border border-border object-contain`}
    />
  );
  const picker = (label: string, main: boolean) => (
    <label
      className={`${main ? PRIMARY : SECONDARY} cursor-pointer text-center focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-accent`}
    >
      <Camera aria-hidden="true" className="h-5 w-5 shrink-0" />
      {label}
      <input type="file" accept="image/*" disabled={opening} onChange={choose} className="sr-only" />
    </label>
  );

  return (
    <AiGate ai={ai}>
      {rows === null ? (
        <div className="flex flex-col gap-3">
          {picture}
          {looking}
          {!ai.sending && !seeing && picker(photo ? 'Usar otra foto' : 'Foto de tu comida', !photo)}
          {!seeing && !other && (
            <>
              <label className="flex flex-col gap-2">
                <span className="text-sm font-semibold text-text">O escribe qué comiste</span>
                <textarea
                  ref={area}
                  rows={3}
                  maxLength={500}
                  value={text}
                  readOnly={ai.sending}
                  onChange={(e) => setText(e.target.value)}
                  placeholder="3 huevos con frijoles, 4 tortillas y un café con leche"
                  aria-describedby="food-writer-help"
                  className="w-full rounded-md border border-border-input bg-surface p-3 text-base text-text"
                />
              </label>
              <p id="food-writer-help" className="text-sm text-muted">
                Con tus palabras. También puedes dictarlo con el micrófono del teclado.
              </p>
              {ai.problem && <p role="alert" className="text-sm text-danger">{ai.problem}</p>}
              <button
                type="button"
                disabled={ai.sending || text.trim().length < 2}
                onClick={() => void understand(text)}
                className={text.trim() ? PRIMARY : SECONDARY}
              >
                {ai.sending ? 'Leyendo…' : 'Entender'}
              </button>
              {ai.sending && (
                <button type="button" onClick={ai.cancel} className={SECONDARY}>
                  Cancelar
                </button>
              )}
              {left !== null && left <= 5 && (
                <p className="text-sm text-muted">
                  {left === 1 ? 'Te queda' : 'Te quedan'} {count(left, 'uso', 'usos')} hoy.
                </p>
              )}
            </>
          )}
        </div>
      ) : (
        <div className="flex min-w-0 flex-col gap-3">
          <h3 ref={heading} tabIndex={-1} className="text-lg font-semibold text-text outline-none">
            {byPhoto ? 'Esto vi en tu foto' : 'Esto entendí'}
          </h3>
          {doubling && (
            <div role="alert" className="flex flex-col gap-2 rounded-lg bg-accent-soft p-3">
              <p className="text-base text-text">Esta comida sigue sin guardar. ¿Qué hago con la foto nueva?</p>
              <div className="grid grid-cols-2 gap-2">
                <button type="button" onClick={() => next.current && void look(next.current, true)} className={CHOICE}>
                  Sumarla
                </button>
                <button type="button" onClick={() => next.current && void look(next.current)} className={CHOICE}>
                  Empezar de cero
                </button>
              </div>
            </div>
          )}
          {asking && (
            <PlannedCard
              meal={asking}
              saving={planning}
              disabled={planning || saving || reading}
              problem={planProblem}
              onYes={() => void takePlanned()}
              onNo={refusePlanned}
            />
          )}
          {picture}
          {looking}
          {weighing ? (
            <p role="status" className="text-base text-text">Pesa cada cosa sin el plato y escribe los gramos.</p>
          ) : (
            byPhoto && found.length > 0 && (
              <p className="text-sm text-muted">Las cantidades son un cálculo. Corrige lo que no cuadre.</p>
            )
          )}
          {(weighing || found.some(({ row }) => row.seen)) && (
            <button type="button" disabled={saving || planning} onClick={weighing ? unweigh : weigh} className={SECONDARY}>
              {weighing ? 'Usar lo de la foto' : 'Voy a pesarlo'}
            </button>
          )}
          {found.length === 0 && missing.length === 0 && (
            <p className="text-base text-text">No reconocí ningún alimento. Escríbelo de otra forma.</p>
          )}
          <fieldset disabled={saving || planning} className="flex min-w-0 flex-col gap-3">
            {found.length > 0 && (
              <ul ref={list} className="flex flex-col gap-3">
                {found.map(({ row, food, scaled }) => (
                  <WrittenRow
                    key={row.key}
                    row={row}
                    food={food}
                    foods={foods}
                    recentIds={recentIds}
                    // Repetido en dos renglones, la porción completa contaría doble.
                    // Con báscula manda el peso, no la costumbre.
                    usual={!weighing && found.filter((f) => f.food.id === food.id).length === 1 ? usual?.[food.id!] : undefined}
                    scaled={weighing && row.amount === '' ? UNWEIGHED : scaled}
                    noNumbers={noNumbers || (weighing && row.amount === '')}
                    onChange={(patch) => change(row.key, patch)}
                    onRemove={() => remove(row.key)}
                  />
                ))}
              </ul>
            )}
            {missing.length > 0 && (
              <ul className="flex flex-col gap-2">
                {missing.map((row) => (
                  <li key={row.key} className="flex items-center gap-2">
                    <p className="min-w-0 flex-1 break-words text-base text-text">No encontré «{row.said}».</p>
                    <button
                      type="button"
                      onClick={() => onSearch(row.said)}
                      className="h-12 shrink-0 rounded-md bg-surface-muted px-4 text-sm font-semibold text-text"
                    >
                      Buscar
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <form onSubmit={(event) => void add(event)} className="flex flex-col gap-2">
              <div className="flex items-end gap-2">
                <label className="flex min-w-0 flex-1 flex-col gap-2 text-sm font-semibold text-text">
                  ¿Falta algo?
                  <input
                    value={more}
                    maxLength={500}
                    readOnly={ai.sending}
                    onChange={(e) => setMore(e.target.value)}
                    placeholder="una cucharada de aceite"
                    aria-describedby={byPhoto ? 'food-writer-hidden' : undefined}
                    className="h-12 w-full min-w-0 rounded-md border border-border-input bg-surface px-3 text-base font-normal text-text"
                  />
                </label>
                <button
                  type="submit"
                  disabled={reading || more.trim().length < 2}
                  className="h-12 shrink-0 rounded-md bg-surface-muted px-4 text-sm font-semibold text-text disabled:opacity-50"
                >
                  {ai.sending ? 'Leyendo…' : 'Agregar'}
                </button>
              </div>
              {byPhoto && (
                <p id="food-writer-hidden" className="text-sm text-muted">
                  En la foto no se ve el aceite, el azúcar ni lo que quedó debajo.
                </p>
              )}
              {ai.problem && <p role="alert" className="text-sm text-danger">{ai.problem}</p>}
            </form>
            {!reading && picker(byPhoto ? 'Sumar otra foto' : 'Sumar una foto', false)}
            <button type="button" onClick={restart} className={SECONDARY}>
              {byPhoto ? 'Empezar de nuevo' : 'Cambiar lo que escribí'}
            </button>
          </fieldset>
          {/* Guardar se queda a la vista; tapa también el margen de abajo de la hoja. Con la pregunta del plan espera. */}
          {!asking && (
            <div className="sticky bottom-[calc(-1*max(1rem,env(safe-area-inset-bottom)))] z-[1] -mx-4 mb-[calc(-1*max(1rem,env(safe-area-inset-bottom)))] flex flex-col gap-2 border-t border-border bg-surface px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3">
              {!noNumbers && valid && (
                <div>
                  <p className="text-base font-semibold text-text">
                    Total: {num(total.kcal, 0)} kcal · {num(total.proteinG, 0)} g de proteína
                  </p>
                  {byPhoto && !weighing && (
                    <p className="text-sm text-muted">
                      Por foto, lo real suele andar entre {num(low, 0)} y {num(high, 0)} kcal.
                    </p>
                  )}
                </div>
              )}
              {failed && (
                <p role="alert" className="text-sm text-danger">
                  No se pudo guardar. Inténtalo otra vez.
                </p>
              )}
              <button type="button" disabled={!valid || saving || planning || reading} onClick={() => void save()} className={PRIMARY}>
                {saving
                  ? 'Guardando…'
                  : found.length === 0
                    ? 'Guardar'
                    : `Guardar ${count(found.length, 'alimento', 'alimentos')}`}
              </button>
            </div>
          )}
        </div>
      )}
    </AiGate>
  );
}
