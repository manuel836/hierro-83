'use client';

import { ArrowLeft, Check } from 'lucide-react';
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import CardioDriftNote from '../../../components/weekly/CardioDriftNote';
import WeekQuestions from '../../../components/weekly/WeekQuestions';
import WeekSuggestions from '../../../components/weekly/WeekSuggestions';
import { rememberPortions } from '../../../lib/nutriplan/portions';
import type { Area, Half, WeekAnswers, WeekReview } from '../../../lib/weekly/types';

const PRIMARY =
  'flex h-14 w-full items-center justify-center rounded-md bg-accent px-5 text-base font-semibold text-on-accent';
const SECONDARY =
  'flex h-12 w-full items-center justify-center rounded-md bg-surface-muted px-5 text-sm font-semibold text-text';

const longDate = (date: string) =>
  new Intl.DateTimeFormat('es-MX', { day: 'numeric', month: 'long', timeZone: 'UTC' }).format(
    new Date(`${date}T12:00:00Z`),
  );

async function ask(init?: RequestInit): Promise<Response> {
  return fetch('/api/review', { ...init, headers: { 'Content-Type': 'application/json' } });
}

async function read(res: Response): Promise<WeekReview> {
  if (!res.ok) throw new Error('review_failed');
  return ((await res.json()) as { review: WeekReview }).review;
}

const sent = (half: Half | null) => half && { id: half.id, week: half.week };

/** La revisión de la semana: un cuestionario y ajustes de rutina y comida que la persona decide. */
export default function RevisionPage() {
  const [review, setReview] = useState<WeekReview | null>(null);
  const [form, setForm] = useState<Partial<WeekAnswers>>({});
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  /** Al pasar de paso, quien usa lector de pantalla empieza por el título. */
  const moved = useRef(false);

  const show = useCallback((next: WeekReview) => {
    setReview(next);
    // Si acaba de dejar de contar, Hoy no le enseña calorías aunque abra una copia vieja.
    if (next.silent) rememberPortions(true);
    // Lo que ya contó al terminar sus entrenos sale marcado, una sola vez.
    if (next.reported.length > 0) setForm((now) => (now.pain ? now : { ...now, pain: next.reported }));
  }, []);

  const load = useCallback(async () => {
    setFailed(false);
    try {
      show(await read(await ask()));
    } catch {
      setFailed(true);
    }
  }, [show]);
  useEffect(() => void load(), [load]);

  useEffect(() => {
    if (!moved.current) return;
    moved.current = false;
    window.scrollTo({ top: 0 });
    document.querySelector<HTMLElement>('main h1')?.focus({ preventScroll: true });
  }, [review]);

  async function send(method: 'POST' | 'PATCH', body: object) {
    setBusy(true);
    setError('');
    try {
      const res = await ask({ method, body: JSON.stringify(body) });
      moved.current = true;
      if (res.ok) {
        show(await read(res));
      } else {
        // Una de las dos partes pudo quedar guardada: se enseña lo que falta.
        show(await read(await ask()));
        setError(
          res.status === 409
            ? 'Algo cambió mientras tanto. Revisa de nuevo.'
            : 'No se pudo guardar todo. Inténtalo de nuevo.',
        );
      }
    } catch {
      moved.current = false;
      setError('No se pudo guardar. Revisa tu conexión e inténtalo de nuevo.');
    }
    setBusy(false);
  }

  const decide = ({ training, nutrition }: Record<Area, string[]>) =>
    void send('PATCH', {
      training: review?.training && { ...review.training, accepted: training },
      nutrition: review?.nutrition && { ...review.nutrition, accepted: nutrition },
    });

  return (
    <main className="mx-auto flex w-full max-w-md flex-col gap-5 bg-bg p-4">
      <Link
        href="/hoy"
        aria-label="Volver a Hoy"
        className="flex h-12 w-12 items-center justify-center rounded-full bg-surface-muted text-text"
      >
        <ArrowLeft aria-hidden="true" className="h-5 w-5" />
      </Link>

      {failed ? (
        <section role="alert" className="flex flex-col gap-4 rounded-lg border border-border bg-surface p-4">
          <p className="text-base text-text">No se pudo cargar tu revisión.</p>
          <button type="button" onClick={() => void load()} className={PRIMARY}>
            Reintentar
          </button>
        </section>
      ) : !review ? (
        <div role="status" className="h-64 animate-pulse rounded-lg bg-surface-muted">
          <span className="sr-only">Cargando…</span>
        </div>
      ) : review.status === 'questions' ? (
        <WeekQuestions
          review={review}
          form={form}
          onChange={setForm}
          busy={busy}
          onSend={(answers) =>
            void send('POST', {
              training: sent(review.training),
              nutrition: sent(review.nutrition),
              answers,
            })
          }
        />
      ) : review.status === 'suggestions' ? (
        // Otra huella son otras propuestas: lo marcado empieza de nuevo.
        <WeekSuggestions
          key={`${review.training?.seen}/${review.nutrition?.seen}`}
          review={review}
          onDecide={decide}
          busy={busy}
        />
      ) : review.status === 'done' ? (
        <Done review={review} />
      ) : (
        <NotYet review={review} />
      )}

      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}

      {!failed && review?.cardio && (
        <CardioDriftNote drift={review.cardio} />
      )}
    </main>
  );
}

function Done({ review }: { review: WeekReview }) {
  const applied = review.suggestions.filter(({ area, suggestion }) =>
    review[area]?.accepted.includes(suggestion.id),
  );
  return (
    <>
      <span className="flex h-16 w-16 items-center justify-center rounded-full bg-accent text-on-accent">
        <Check aria-hidden="true" className="h-8 w-8" />
      </span>
      <div>
        <h1 tabIndex={-1} className="text-3xl font-extrabold text-text outline-none">
          Semana revisada
        </h1>
        <p className="text-base text-muted">
          {applied.length === 0 ? 'Todo sigue igual.' : 'Esto cambió:'}
        </p>
      </div>
      {applied.length > 0 && (
        <ul className="flex flex-col gap-2 rounded-lg border border-border bg-surface p-4">
          {applied.map(({ area, suggestion }) => (
            <li key={`${area}:${suggestion.id}`} className="text-base font-semibold text-text">
              {suggestion.title}
            </li>
          ))}
        </ul>
      )}
      <p className="text-base text-muted">
        <When review={review} />
      </p>
      <Link href="/hoy" className={PRIMARY}>
        Volver a Hoy
      </Link>
    </>
  );
}

function NotYet({ review }: { review: WeekReview }) {
  const { routine, date } = review.next;
  if (!routine && !date) {
    return (
      <>
        <div>
          <h1 className="text-3xl font-extrabold text-text">Todavía no hay qué revisar</h1>
          <p className="text-base text-muted">
            Cada semana ajusta tu rutina a la medida y tu plan de comida. Crea uno para empezar.
          </p>
        </div>
        <Link href="/programas/personal" className={PRIMARY}>
          Crear mi rutina
        </Link>
        <Link href="/nutricion/plan" className={SECONDARY}>
          Crear mi plan de comida
        </Link>
      </>
    );
  }
  return (
    <div>
      <h1 className="text-3xl font-extrabold text-text">Todavía no toca</h1>
      <p className="text-base text-muted">
        <When review={review} />
      </p>
    </div>
  );
}

/** Con rutina, la marca el entreno; solo con plan de comida, la fecha. */
function When({ review: { next } }: { review: WeekReview }) {
  if (next.routine) {
    return 'La siguiente aparece al terminar los entrenos de la semana, o a los siete días de empezarla.';
  }
  return next.date ? `La siguiente es el ${longDate(next.date)}.` : null;
}
