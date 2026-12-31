/**
 * Un servidor de entrenos de mentira para las pruebas de pantalla: cumple el contrato de
 * lib/sessions/contract.ts, guarda por client_id y recuerda cada subida.
 */
import type { Page } from '@playwright/test';
import type { Draft, Ready, SessionUpload } from '../lib/sessions/contract';
import type { SessionDetail, SetRow } from '../lib/sessions/store';

export const TEMPLATE_ID = '33333333-3333-4333-8333-333333333333';
export const SQUAT_ID = '00000000-0000-4000-8000-000000000000';
export const PRESS_ID = '00000000-0000-4000-8000-000000000001';

const exercise = (id: string, name: string, position: number, sets: number) => ({
  exercise_id: id,
  exercise_name: name,
  position,
  superset: null,
  target_sets: sets,
  target_rep_min: 3,
  target_rep_max: 6,
  target_rir: 2,
  target_rest_s: 240,
  notes: '',
  equipment: ['barra'],
  unilateral: false,
  imageUrl: null,
  planned_sets: [],
});

/** Lo comparten todas las pruebas de un proceso: para cambiar algo, la copia que da `sessionServer`. */
export const EXERCISES: readonly Readonly<ReturnType<typeof exercise>>[] = [
  exercise(SQUAT_ID, 'Sentadilla trasera con barra', 0, 4),
  exercise(PRESS_ID, 'Press de banca', 1, 2),
];
const NAME = 'Día A — Sentadilla';
const PREVIOUS = {
  [SQUAT_ID]: [{ weightKg: 100, reps: 5, rir: 2, side: 'both', setType: 'normal' }],
} as Ready['previous'];

export async function sessionServer(page: Page, previous = PREVIOUS) {
  const exercises = EXERCISES.map((one) => ({ ...one }));
  const template = { id: TEMPLATE_ID, user_id: 'usuario', folder: 'Powerlifting', name: NAME, exercises };
  const draft: Draft = { templateId: TEMPLATE_ID, programDayId: null, title: NAME, exercises };
  const sessions = new Map<string, SessionDetail>();
  const uploads: SessionUpload[] = [];
  /** Playwright contesta lo simulado aunque la página esté sin red: aquí también se corta. */
  const signal = { on: true };

  function create(id: string, start?: SessionUpload['start']): SessionDetail {
    // Como el de verdad: si la petición de empezar llega después que la subida, no la borra.
    const there = sessions.get(id);
    if (there) return there;
    const session: SessionDetail = {
      id,
      client_id: id,
      user_id: 'usuario',
      template_id: start?.templateId ?? TEMPLATE_ID,
      program_day_id: null,
      started_at: start?.startedAt ?? new Date().toISOString(),
      ended_at: null,
      status: 'active',
      sets: [],
      template,
      exercises,
      previous,
      lastSets: { [SQUAT_ID]: { weightKg: 100, reps: 5, rir: 2 } },
      coachNote: null,
      programDayTitle: null,
    };
    sessions.set(id, session);
    return session;
  }

  function apply(id: string, body: SessionUpload): SessionDetail | null {
    const session = sessions.get(id) ?? (body.start ? create(id, body.start) : null);
    if (!session) return null;
    uploads.push(body);
    for (const set of body.sets) {
      const row: SetRow = {
        id: `srv-${set.clientId}`,
        client_id: set.clientId,
        session_id: id,
        user_id: 'usuario',
        exercise_id: set.exerciseId,
        set_index: set.setIndex,
        side: set.side,
        weight_kg: set.weightKg,
        reps: set.reps,
        rir: set.rir,
        is_warmup: set.isWarmup,
        set_type: set.setType,
        notes: set.notes,
        created_at: set.createdAt,
        updated_at: set.updatedAt,
      };
      const i = session.sets.findIndex((s) => s.client_id === set.clientId);
      if (i < 0) session.sets.push(row);
      else session.sets[i] = row;
    }
    session.sets = session.sets.filter((s) => !body.removed.includes(s.client_id));
    if (body.status) {
      session.status = body.status.to;
      session.ended_at = ['completed', 'abandoned'].includes(body.status.to) ? body.status.at : null;
    }
    return session;
  }

  await page.route('**/api/templates', (route) =>
    route.fulfill({ json: { templates: [template], folders: [template.folder] } }),
  );
  await page.route('**/api/programs', (route) => route.fulfill({ json: { active: null } }));
  await page.route('**/api/sessions/ready', (route) =>
    route.fulfill({ json: { ready: { drafts: [draft], previous, coachNote: null } } }),
  );
  await page.route('**/api/sessions', (route) => {
    const { clientId } = route.request().postDataJSON() as { clientId: string };
    return route.fulfill({ status: 201, json: { session: create(clientId) } });
  });
  await page.route(/\/api\/sessions\/[0-9a-f-]{36}$/, (route) => {
    const session = sessions.get(new URL(route.request().url()).pathname.split('/')[3]);
    return session
      ? route.fulfill({ json: { session } })
      : route.fulfill({ status: 404, json: { error: 'session_not_found' } });
  });
  await page.route('**/api/sessions/*/sync', (route) => {
    const id = new URL(route.request().url()).pathname.split('/')[3];
    const session = apply(id, route.request().postDataJSON() as SessionUpload);
    return session
      ? route.fulfill({ json: { session } })
      : route.fulfill({ status: 404, json: { error: 'session_not_found' } });
  });
  await page.route('**/api/**', (route) =>
    signal.on ? route.fallback() : route.abort('failed'),
  );
  return { sessions, uploads, signal, exercises };
}
