'use client';

import { useCallback, useEffect, useState, use } from 'react';
import CheckInCard from '../../../components/CheckInCard';
import type { CheckIn } from '../../../lib/coach/checkins';
import type { CoachMessage } from '../../../lib/coach/messages';
import type { ClientOverview } from '../../../lib/coach/store';

/**
 * Overview del cliente para el coach (S18, F07): sesiones
 * recientes, peso y nutrición. Desde aquí el coach asigna
 * un programa (nombre + semanas) y/o un objetivo de
 * nutrición (kcal y macros). T11 añade revisión de sesión
 * (feedback + nota para la siguiente sesión), check-ins y
 * mensajería.
 */
export default function CoachClientPage(
  props: {
    params: Promise<{ clientId: string }>;
  }
) {
  const params = use(props.params);
  const [overview, setOverview] = useState<ClientOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [programName, setProgramName] = useState('');
  const [programWeeks, setProgramWeeks] = useState('4');
  const [kcal, setKcal] = useState('');
  const [protein, setProtein] = useState('');
  const [carbs, setCarbs] = useState('');
  const [fat, setFat] = useState('');
  const [assignError, setAssignError] = useState('');
  const [assignOk, setAssignOk] = useState(false);
  const [saving, setSaving] = useState(false);
  // T11: revisión, check-ins y mensajería.
  const [reviewSessionId, setReviewSessionId] = useState('');
  const [feedback, setFeedback] = useState('');
  const [nextSessionNote, setNextSessionNote] = useState('');
  const [reviewError, setReviewError] = useState('');
  const [reviewOk, setReviewOk] = useState(false);
  const [reviewing, setReviewing] = useState(false);
  const [checkIns, setCheckIns] = useState<CheckIn[]>([]);
  const [checkInDueDate, setCheckInDueDate] = useState('');
  const [checkInError, setCheckInError] = useState('');
  const [checkInOk, setCheckInOk] = useState(false);
  const [creatingCheckIn, setCreatingCheckIn] = useState(false);
  const [messages, setMessages] = useState<CoachMessage[]>([]);
  const [messageBody, setMessageBody] = useState('');
  const [messageError, setMessageError] = useState('');
  const [sendingMessage, setSendingMessage] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/coach/clients/${params.clientId}`);
      if (res.status === 403) {
        setError('No tienes acceso a este cliente.');
        return;
      }
      if (!res.ok) throw new Error('load_failed');
      const json = (await res.json()) as { overview: ClientOverview };
      setOverview(json.overview);
    } catch {
      setError('No se pudo cargar el cliente. Inténtalo de nuevo.');
    } finally {
      setLoading(false);
    }
  }, [params.clientId]);

  const loadCheckIns = useCallback(async () => {
    try {
      const res = await fetch(
        `/api/check-ins?clientId=${params.clientId}`,
      );
      if (!res.ok) return;
      const json = (await res.json()) as { checkIns: CheckIn[] };
      setCheckIns(json.checkIns ?? []);
    } catch {
      // La lista de check-ins es secundaria: no tapa el overview.
    }
  }, [params.clientId]);

  const loadMessages = useCallback(async () => {
    try {
      const res = await fetch(
        `/api/coach/clients/${params.clientId}/messages`,
      );
      if (!res.ok) return;
      const json = (await res.json()) as { messages: CoachMessage[] };
      setMessages(json.messages ?? []);
    } catch {
      // La mensajería es secundaria: no tapa el overview.
    }
  }, [params.clientId]);

  useEffect(() => {
    void load();
    void loadCheckIns();
    void loadMessages();
  }, [load, loadCheckIns, loadMessages]);

  async function submitReview() {
    setReviewError('');
    setReviewOk(false);
    const sessionId = reviewSessionId || overview?.sessions[0]?.id;
    if (!sessionId) {
      setReviewError('No hay sesión para revisar todavía.');
      return;
    }
    if (!feedback.trim()) {
      setReviewError('Escribe el feedback de la sesión.');
      return;
    }
    setReviewing(true);
    try {
      const res = await fetch(
        `/api/coach/clients/${params.clientId}/review`,
        {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            sessionId,
            feedback: feedback.trim(),
            nextSessionNote: nextSessionNote.trim(),
          }),
        },
      );
      if (!res.ok) throw new Error('review_failed');
      setReviewOk(true);
      setFeedback('');
      setNextSessionNote('');
    } catch {
      setReviewError('No se pudo guardar la revisión. Inténtalo de nuevo.');
    } finally {
      setReviewing(false);
    }
  }

  async function createCheckIn() {
    setCheckInError('');
    setCheckInOk(false);
    if (!checkInDueDate) {
      setCheckInError('Elige la fecha límite del check-in.');
      return;
    }
    setCreatingCheckIn(true);
    try {
      const res = await fetch('/api/check-ins', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          clientId: params.clientId,
          dueDate: checkInDueDate,
        }),
      });
      if (!res.ok) throw new Error('checkin_failed');
      setCheckInOk(true);
      setCheckInDueDate('');
      await loadCheckIns();
    } catch {
      setCheckInError('No se pudo crear el check-in. Inténtalo de nuevo.');
    } finally {
      setCreatingCheckIn(false);
    }
  }

  async function sendChatMessage() {
    setMessageError('');
    if (!messageBody.trim()) {
      setMessageError('Escribe un mensaje.');
      return;
    }
    setSendingMessage(true);
    try {
      const res = await fetch(
        `/api/coach/clients/${params.clientId}/messages`,
        {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ body: messageBody.trim() }),
        },
      );
      if (!res.ok) throw new Error('message_failed');
      setMessageBody('');
      await loadMessages();
    } catch {
      setMessageError('No se pudo enviar el mensaje. Inténtalo de nuevo.');
    } finally {
      setSendingMessage(false);
    }
  }

  async function assign() {
    setAssignError('');
    setAssignOk(false);
    const body: Record<string, unknown> = {};
    if (programName.trim()) {
      const weeks = Number(programWeeks);
      if (!Number.isInteger(weeks) || weeks < 1 || weeks > 52) {
        setAssignError('Las semanas del programa deben estar entre 1 y 52.');
        return;
      }
      body.program = { name: programName.trim(), weeks };
    }
    if (kcal || protein || carbs || fat) {
      const target = {
        kcal: Number(kcal),
        protein_g: Number(protein),
        carbs_g: Number(carbs),
        fat_g: Number(fat),
      };
      if (
        Object.values(target).some((v) => !Number.isFinite(v) || v < 0) ||
        target.kcal < 500 ||
        target.kcal > 10000
      ) {
        setAssignError(
          'El objetivo necesita kcal entre 500 y 10000 y macros en 0 o más.',
        );
        return;
      }
      body.target = target;
    }
    if (Object.keys(body).length === 0) {
      setAssignError('Escribe un programa o un objetivo para asignar.');
      return;
    }
    setSaving(true);
    try {
      const res = await fetch(
        `/api/coach/clients/${params.clientId}/assign`,
        {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(body),
        },
      );
      if (!res.ok) throw new Error('assign_failed');
      setAssignOk(true);
      setProgramName('');
      setKcal('');
      setProtein('');
      setCarbs('');
      setFat('');
      await load();
    } catch {
      setAssignError('No se pudo asignar. Inténtalo de nuevo.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <main className="mx-auto flex w-full max-w-md flex-col gap-4 bg-bg p-4">
      <h1 className="text-2xl font-bold text-text">
        {overview?.client.name ?? 'Cliente'}
      </h1>
      {loading && <p className="text-sm text-muted">Cargando…</p>}
      {error && (
        <p className="rounded-md border border-border bg-surface p-4 text-sm text-danger">
          {error}
        </p>
      )}
      {overview && (
        <>
          <section className="rounded-lg border border-border bg-surface p-4">
            <h2 className="text-base font-semibold text-text">
              Sesiones recientes
            </h2>
            {overview.sessions.length === 0 ? (
              <p className="mt-1 text-sm text-muted">Sin sesiones todavía.</p>
            ) : (
              <ul className="mt-2 flex flex-col gap-2">
                {overview.sessions.map((s) => (
                  <li key={s.id} className="text-sm text-text">
                    {s.startedAt ? s.startedAt.slice(0, 10) : 'Sin fecha'} ·{' '}
                    {s.status ?? '—'} · {s.setsCount}{' '}
                    {s.setsCount === 1 ? 'serie' : 'series'}
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="rounded-lg border border-border bg-surface p-4">
            <h2 className="text-base font-semibold text-text">Peso</h2>
            {overview.weightLogs.length === 0 ? (
              <p className="mt-1 text-sm text-muted">Sin pesajes todavía.</p>
            ) : (
              <p className="mt-1 text-sm text-text">
                Último: {overview.weightLogs[0].weightKg} kg el{' '}
                {overview.weightLogs[0].logDate} (
                {overview.weightLogs.length}{' '}
                {overview.weightLogs.length === 1 ? 'registro' : 'registros'})
              </p>
            )}
          </section>

          <section className="rounded-lg border border-border bg-surface p-4">
            <h2 className="text-base font-semibold text-text">Nutrición</h2>
            {overview.nutritionTargets.length === 0 ? (
              <p className="mt-1 text-sm text-muted">Sin objetivos todavía.</p>
            ) : (
              <ul className="mt-2 flex flex-col gap-1">
                {overview.nutritionTargets.map((t) => (
                  <li key={t.appliesTo} className="text-sm text-text">
                    {t.appliesTo}: {t.kcal} kcal · {t.proteinG} P /{' '}
                    {t.carbsG} C / {t.fatG} G
                  </li>
                ))}
              </ul>
            )}
            {overview.recentFoodLogs.length > 0 && (
              <p className="mt-2 text-sm text-muted">
                {overview.recentFoodLogs.length}{' '}
                {overview.recentFoodLogs.length === 1
                  ? 'registro reciente'
                  : 'registros recientes'}{' '}
                de comida.
              </p>
            )}
          </section>

          <section className="rounded-lg border border-border bg-surface p-4">
            <h2 className="text-base font-semibold text-text">Asignar</h2>
            <label className="mt-3 block text-sm font-semibold text-text">
              Programa
              <input
                className="mt-1 h-12 w-full rounded-md border border-border-input bg-surface px-3 text-base text-text"
                value={programName}
                onChange={(e) => setProgramName(e.target.value)}
                placeholder="Mesociclo 2 — Fuerza"
              />
            </label>
            <label className="mt-2 block text-sm font-semibold text-text">
              Semanas (1–52)
              <input
                className="mt-1 h-12 w-full rounded-md border border-border-input bg-surface px-3 text-base text-text"
                value={programWeeks}
                onChange={(e) => setProgramWeeks(e.target.value)}
                inputMode="numeric"
              />
            </label>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <label className="block text-sm font-semibold text-text">
                Kcal
                <input
                  className="mt-1 h-12 w-full rounded-md border border-border-input bg-surface px-3 text-base text-text"
                  value={kcal}
                  onChange={(e) => setKcal(e.target.value)}
                  inputMode="decimal"
                />
              </label>
              <label className="block text-sm font-semibold text-text">
                Proteína (g)
                <input
                  className="mt-1 h-12 w-full rounded-md border border-border-input bg-surface px-3 text-base text-text"
                  value={protein}
                  onChange={(e) => setProtein(e.target.value)}
                  inputMode="decimal"
                />
              </label>
              <label className="block text-sm font-semibold text-text">
                Carbohidratos (g)
                <input
                  className="mt-1 h-12 w-full rounded-md border border-border-input bg-surface px-3 text-base text-text"
                  value={carbs}
                  onChange={(e) => setCarbs(e.target.value)}
                  inputMode="decimal"
                />
              </label>
              <label className="block text-sm font-semibold text-text">
                Grasas (g)
                <input
                  className="mt-1 h-12 w-full rounded-md border border-border-input bg-surface px-3 text-base text-text"
                  value={fat}
                  onChange={(e) => setFat(e.target.value)}
                  inputMode="decimal"
                />
              </label>
            </div>
            {assignError && (
              <p className="mt-2 text-sm text-danger">{assignError}</p>
            )}
            {assignOk && (
              <p className="mt-2 text-sm text-success">
                Asignado. El cliente lo verá en su app.
              </p>
            )}
            <button
              type="button"
              onClick={() => void assign()}
              disabled={saving}
              className="mt-3 h-12 w-full rounded-md bg-accent px-5 text-sm font-semibold text-on-accent disabled:opacity-50"
            >
              {saving ? 'Asignando…' : 'Asignar'}
            </button>
          </section>

          <section className="rounded-lg border border-border bg-surface p-4">
            <h2 className="text-base font-semibold text-text">
              Revisión de sesión
            </h2>
            {overview.sessions.length === 0 ? (
              <p className="mt-1 text-sm text-muted">
                Sin sesiones para revisar todavía.
              </p>
            ) : (
              <>
                <label className="mt-3 block text-sm font-semibold text-text">
                  Sesión
                  <select
                    className="mt-1 h-12 w-full rounded-md border border-border-input bg-surface px-3 text-base text-text"
                    value={reviewSessionId || overview.sessions[0].id}
                    onChange={(e) => setReviewSessionId(e.target.value)}
                  >
                    {overview.sessions.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.startedAt ? s.startedAt.slice(0, 10) : 'Sin fecha'}{' '}
                        · {s.setsCount}{' '}
                        {s.setsCount === 1 ? 'serie' : 'series'}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="mt-2 block text-sm font-semibold text-text">
                  Feedback
                  <textarea
                    className="mt-1 min-h-24 w-full rounded-md border border-border-input bg-surface px-3 py-2 text-base text-text"
                    value={feedback}
                    onChange={(e) => setFeedback(e.target.value)}
                    placeholder="Baja 2.5 kg en la 4ª serie"
                  />
                </label>
                <label className="mt-2 block text-sm font-semibold text-text">
                  Nota para la siguiente sesión
                  <input
                    className="mt-1 h-12 w-full rounded-md border border-border-input bg-surface px-3 text-base text-text"
                    value={nextSessionNote}
                    onChange={(e) => setNextSessionNote(e.target.value)}
                    placeholder="Sentadilla 4x5 a 97.5"
                  />
                </label>
                {reviewError && (
                  <p className="mt-2 text-sm text-danger">{reviewError}</p>
                )}
                {reviewOk && (
                  <p className="mt-2 text-sm text-success">
                    Revisión guardada. El cliente la verá en su siguiente
                    sesión.
                  </p>
                )}
                <button
                  type="button"
                  onClick={() => void submitReview()}
                  disabled={reviewing}
                  className="mt-3 h-12 w-full rounded-md bg-accent px-5 text-sm font-semibold text-on-accent disabled:opacity-50"
                >
                  {reviewing ? 'Guardando…' : 'Guardar revisión'}
                </button>
              </>
            )}
          </section>

          <section className="rounded-lg border border-border bg-surface p-4">
            <h2 className="text-base font-semibold text-text">Check-ins</h2>
            {checkIns.length === 0 ? (
              <p className="mt-1 text-sm text-muted">
                Sin check-ins todavía.
              </p>
            ) : (
              <ul className="mt-2 flex flex-col gap-2">
                {checkIns.map((c) => (
                  <li key={c.id}>
                    <CheckInCard checkIn={c} />
                  </li>
                ))}
              </ul>
            )}
            <label className="mt-3 block text-sm font-semibold text-text">
              Fecha límite del próximo check-in
              <input
                type="date"
                className="mt-1 h-12 w-full rounded-md border border-border-input bg-surface px-3 text-base text-text"
                value={checkInDueDate}
                onChange={(e) => setCheckInDueDate(e.target.value)}
              />
            </label>
            {checkInError && (
              <p className="mt-2 text-sm text-danger">{checkInError}</p>
            )}
            {checkInOk && (
              <p className="mt-2 text-sm text-success">
                Check-in creado.
              </p>
            )}
            <button
              type="button"
              onClick={() => void createCheckIn()}
              disabled={creatingCheckIn}
              className="mt-3 h-12 w-full rounded-md bg-accent px-5 text-sm font-semibold text-on-accent disabled:opacity-50"
            >
              {creatingCheckIn ? 'Creando…' : 'Crear check-in'}
            </button>
          </section>

          <section className="rounded-lg border border-border bg-surface p-4">
            <h2 className="text-base font-semibold text-text">Mensajes</h2>
            {messages.length === 0 ? (
              <p className="mt-1 text-sm text-muted">Sin mensajes todavía.</p>
            ) : (
              <ul className="mt-2 flex flex-col gap-2">
                {messages.map((m) => (
                  <li key={m.id} className="text-sm text-text">
                    {m.body}
                  </li>
                ))}
              </ul>
            )}
            <label className="mt-3 block text-sm font-semibold text-text">
              Mensaje
              <input
                className="mt-1 h-12 w-full rounded-md border border-border-input bg-surface px-3 text-base text-text"
                value={messageBody}
                onChange={(e) => setMessageBody(e.target.value)}
                placeholder="Buen trabajo hoy."
              />
            </label>
            {messageError && (
              <p className="mt-2 text-sm text-danger">{messageError}</p>
            )}
            <button
              type="button"
              onClick={() => void sendChatMessage()}
              disabled={sendingMessage}
              className="mt-3 h-12 w-full rounded-md bg-accent px-5 text-sm font-semibold text-on-accent disabled:opacity-50"
            >
              {sendingMessage ? 'Enviando…' : 'Enviar mensaje'}
            </button>
          </section>
        </>
      )}
    </main>
  );
}
