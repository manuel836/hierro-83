/**
 * Coaching: revisión de sesión y mensajería (T11, F07).
 *
 * Reglas duras:
 * - Solo el coach activo revisa una sesión; el feedback y la
 *   nota para la siguiente sesión se guardan en
 *   `session_reviews`, y la nota aparece en la siguiente
 *   sesión del cliente (S10) vía `getSession().coachNote`.
 * - Los mensajes van dentro de una relación activa; un extraño
 *   recibe 403 y no queda nada escrito.
 * - El coach_id / sender_id lo pone el servidor desde la
 *   sesión, nunca viene del body.
 */
import { describe, expect, test } from 'vitest';
import { listLinkMessages, sendMessage } from '../lib/coach/messages';
import { reviewSession } from '../lib/coach/review';
import { athleteLink, type CoachStoreClient } from '../lib/coach/store';
import { coachNoteFor, getSession } from '../lib/sessions/store';
import { messageBodySchema, reviewBodySchema } from '../lib/validation/coach';
import { fakeDb as baseDb, type Row } from './fake-db';

const COACH_ID = '11111111-1111-4111-8111-111111111111';
const CLIENT_ID = '22222222-2222-4222-8222-222222222222';
const STRANGER_ID = '33333333-3333-4333-8333-333333333333';
const SESSION_ID = '44444444-4444-4444-8444-444444444444';

/** Base con Manuel como coach activo de un cliente. */
function seededFake() {
  const seed: Record<string, Row[]> = {
    coach_clients: [{ id: 'cc-1', coach_id: COACH_ID, client_id: CLIENT_ID, status: 'active' }],
    workout_sessions: [
      {
        id: SESSION_ID,
        user_id: CLIENT_ID,
        template_id: null,
        status: 'completed',
        started_at: '2026-12-14T17:00:00.000Z',
      },
    ],
    sets: [],
    session_reviews: [],
    coach_messages: [],
  };
  const fake = baseDb(seed, COACH_ID);
  return { tables: fake.tables, client: fake.client as unknown as CoachStoreClient };
}

describe('revisión de sesión (plan T11, paso 1)', () => {
  test('feedback del coach aparece en la siguiente sesión del cliente', async () => {
    const fake = seededFake();
    const review = await reviewSession(fake.client, COACH_ID, {
      sessionId: SESSION_ID,
      feedback: 'Baja 2.5 kg en la 4ª serie',
      nextSessionNote: 'Sentadilla 4x5 a 97.5',
    });
    expect(review.sessionId).toBe(SESSION_ID);
    expect(review.feedback).toBe('Baja 2.5 kg en la 4ª serie');
    expect(review.nextSessionNote).toBe('Sentadilla 4x5 a 97.5');
    // La nota es lo que ve el cliente al empezar su siguiente sesión.
    const note = await coachNoteFor(fake.client, CLIENT_ID);
    expect(note).toContain('97.5');
    expect(fake.tables.session_reviews).toHaveLength(1);
  });

  test('la nota del coach se ve en getSession (S10)', async () => {
    const fake = seededFake();
    await reviewSession(fake.client, COACH_ID, {
      sessionId: SESSION_ID,
      feedback: 'Baja 2.5 kg en la 4ª serie',
      nextSessionNote: 'Sentadilla 4x5 a 97.5',
    });
    const session = await getSession(fake.client, CLIENT_ID, SESSION_ID);
    expect(session.coachNote).toContain('97.5');
  });

  test('la nota se quita al terminar otro entreno o la conexión', async () => {
    const fake = seededFake();
    const save = () =>
      reviewSession(fake.client, COACH_ID, { sessionId: SESSION_ID, feedback: 'Bien', nextSessionNote: 'A 97.5' });
    await save();
    fake.tables.session_reviews[0].created_at = new Date().toISOString();
    fake.tables.workout_sessions.push({
      id: 'otra', user_id: CLIENT_ID, status: 'completed', deleted_at: null, ended_at: new Date(Date.now() + 60_000).toISOString(),
    });
    expect(await coachNoteFor(fake.client, CLIENT_ID)).toBeNull();
    fake.tables.workout_sessions.pop();
    expect(await coachNoteFor(fake.client, CLIENT_ID)).toBe('A 97.5');
    fake.tables.coach_clients[0].status = 'former';
    expect(await coachNoteFor(fake.client, CLIENT_ID)).toBeNull();
  });

  test('un tercero no puede revisar la sesión (403, nada creado)', async () => {
    const fake = seededFake();
    await expect(
      reviewSession(fake.client, STRANGER_ID, {
        sessionId: SESSION_ID,
        feedback: 'Baja 2.5 kg en la 4ª serie',
        nextSessionNote: 'Sentadilla 4x5 a 97.5',
      }),
    ).rejects.toMatchObject({ status: 403 });
    expect(fake.tables.session_reviews).toHaveLength(0);
  });

  test('revisión de sesión inexistente → 404', async () => {
    const fake = seededFake();
    await expect(
      reviewSession(fake.client, COACH_ID, {
        sessionId: '55555555-5555-4555-8555-555555555555',
        feedback: 'Bien',
        nextSessionNote: '',
      }),
    ).rejects.toMatchObject({ status: 404 });
  });

  test('sin revisiones, la nota de la siguiente sesión es null', async () => {
    const fake = seededFake();
    expect(await coachNoteFor(fake.client, CLIENT_ID)).toBeNull();
  });
});

describe('mensajería coach-cliente', () => {
  test('las dos partes escriben y leen en orden, cada una con lo suyo marcado', async () => {
    const fake = seededFake();
    const link = await athleteLink(fake.client, COACH_ID, CLIENT_ID);
    await sendMessage(fake.client, COACH_ID, link.id, { id: 'm1', body: 'Buen trabajo hoy.' });
    await sendMessage(fake.client, CLIENT_ID, link.id, { id: 'm2', body: 'Gracias, mañana toca banca.' });
    const list = await listLinkMessages(fake.client, COACH_ID, link.id);
    expect(list.map(({ body, mine }) => [body, mine])).toEqual([
      ['Buen trabajo hoy.', true],
      ['Gracias, mañana toca banca.', false],
    ]);
    expect(list[0].at).toMatch(/Z$/);
  });

  test('solo salen los 50 más nuevos, de viejo a nuevo', async () => {
    const fake = seededFake();
    for (let i = 0; i < 55; i += 1) await sendMessage(fake.client, COACH_ID, 'cc-1', { id: `id${i}`, body: `m${i}` });
    const list = await listLinkMessages(fake.client, COACH_ID, 'cc-1');
    expect(list).toHaveLength(50);
    expect([list[0].body, list[49].body]).toEqual(['m5', 'm54']);
  });

  test('un extraño o un coach que ya terminó no llega al hilo (403)', async () => {
    const fake = seededFake();
    await expect(athleteLink(fake.client, STRANGER_ID, CLIENT_ID)).rejects.toMatchObject({ status: 403 });
    fake.tables.coach_clients[0].status = 'former';
    await expect(athleteLink(fake.client, COACH_ID, CLIENT_ID)).rejects.toMatchObject({ status: 403 });
  });
});

describe('validación zod en el borde', () => {
  test('reviewBodySchema exige feedback y sesión válida', () => {
    const ok = { sessionId: SESSION_ID, feedback: 'Baja 2.5 kg', nextSessionNote: 'Sentadilla 4x5 a 97.5' };
    expect(reviewBodySchema.safeParse(ok).success).toBe(true);
    expect(reviewBodySchema.safeParse({ ...ok, feedback: '' }).success).toBe(false);
    expect(reviewBodySchema.safeParse({ ...ok, sessionId: 'no-uuid' }).success).toBe(false);
  });

  test('el mensaje se recorta: de 1 a 2000 caracteres y nada más', () => {
    const id = COACH_ID;
    expect(messageBodySchema.parse({ id, body: '  hola ' })).toEqual({ id, body: 'hola' });
    expect(messageBodySchema.safeParse({ id, body: '   ' }).success).toBe(false);
    expect(messageBodySchema.safeParse({ id, body: 'x'.repeat(2000) }).success).toBe(true);
    expect(messageBodySchema.safeParse({ id, body: 'x'.repeat(2001) }).success).toBe(false);
    expect(messageBodySchema.safeParse({ id, body: 'hola', sender_id: COACH_ID }).success).toBe(false);
    expect(messageBodySchema.safeParse({ body: 'hola' }).success).toBe(false);
  });
});
