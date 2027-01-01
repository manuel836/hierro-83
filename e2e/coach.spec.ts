/** Entrenar a alguien, con la API simulada: conectar, check-in, mensajes y terminar. */
import { expect, test, type Page } from '@playwright/test';
import type { Athlete, AthleteRow, MyCoach } from '../lib/coach/types';
import type { CheckInAnswers } from '../lib/coach/week';

test.use({ serviceWorkers: 'block', viewport: { width: 320, height: 640 }, timezoneId: 'America/Mexico_City' });

const TODAY = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Mexico_City' }).format(new Date());
const ID = '22222222-2222-4222-8222-222222222222';
const hello = { id: 'm1', mine: false, body: '¿Cómo va la rodilla? Cuéntame.', at: '2026-12-30T18:00:00.000Z' };

const connected = (): MyCoach => ({
  coach: { name: 'Memo', day: 0 },
  checkIn: { due: '2026-12-28', answers: null, energy: 'fair' },
  routine: null,
  reviews: [{ id: 'r1', sessionId: 's1', feedback: 'Bajaste parejo en las cuatro.', note: 'Sube a 102.5 kg.', at: '2026-12-29T18:00:00.000Z' }],
  messages: [hello],
});

/** Quien entrena. `box.down`: no hay red para mandar. */
async function mine(page: Page, start: MyCoach = { coach: null, checkIn: null, routine: null, reviews: [], messages: [] }) {
  const box = { mine: start, down: false, puts: [] as { due: string; answers: CheckInAnswers }[] };
  await page.route('**/api/**', (route) => route.fulfill({ json: {} }));
  await page.route('**/api/coach/peek', (route) => {
    const { code } = route.request().postDataJSON() as { code: string };
    if (code === 'ABCD2345') return route.fulfill({ json: { name: 'Memo' } });
    return code === 'MMMM2222'
      ? route.fulfill({ status: 400, json: { error: 'own_code' } })
      : route.fulfill({ status: 404, json: { error: 'code_not_found' } });
  });
  await page.route('**/api/coach/mine', (route) => {
    const method = route.request().method();
    if (method === 'DELETE') {
      box.mine = { coach: null, checkIn: null, routine: null, reviews: [], messages: [] };
      return route.fulfill({ json: { ok: true } });
    }
    if (method === 'POST') {
      box.mine = connected();
      return route.fulfill({ status: 201, json: box.mine });
    }
    return route.fulfill({ json: box.mine });
  });
  await page.route('**/api/check-ins', (route) => {
    if (box.down) return route.abort('failed');
    const put = route.request().postDataJSON() as { due: string; answers: CheckInAnswers };
    box.puts.push(put);
    box.mine.checkIn = { ...box.mine.checkIn!, answers: put.answers };
    return route.fulfill({ json: { ok: true } });
  });
  return box;
}

/** El coach con un atleta. */
async function coaching(page: Page, rows?: AthleteRow[]) {
  const athlete: Athlete = {
    clientId: ID,
    name: 'Ana María Hernández de la Concepción',
    email: 'ana@ejemplo.local',
    day: null,
    week: { workouts: 3, weightKg: 68.4, weightChangeKg: -0.3, sleepHours: null, cardioMin: null, foodDays: 4, kcal: 2150, proteinG: 120 },
    weeks: [
      { due: '2026-12-28', state: 'answered', answers: { energy: 'good', soreness: 'some', stress: 'high', note: 'Mucho trabajo.' } },
      { due: '2026-12-21', state: 'missed', answers: null },
    ],
    sessions: [{ id: 's1', date: '2026-12-29', name: 'Día A: sentadilla y empuje', sets: 14, volumeKg: 4320, lifts: [], reviewed: true }],
    messages: [{ ...hello, body: 'La sentí bien.' }],
  };
  const box = {
    athlete,
    code: 'ABCD2345',
    days: [] as (number | null)[],
    deleted: false,
    rows: rows ?? [{ clientId: ID, name: athlete.name, email: athlete.email, day: 0, state: 'answered' as const }],
  };
  await page.route('**/api/**', (route) => route.fulfill({ json: {} }));
  await page.route('**/api/coach/code', (route) => {
    if (route.request().method() === 'POST') box.code = 'WXYZ6789';
    return route.fulfill({ json: { code: box.code } });
  });
  await page.route('**/api/coach/clients', (route) => route.fulfill({ json: { clients: box.rows } }));
  await page.route(`**/api/coach/clients/${ID}`, (route) => {
    if (route.request().method() !== 'DELETE') return route.fulfill({ json: { athlete: box.athlete } });
    box.deleted = true;
    box.rows = [];
    return route.fulfill({ json: { ok: true } });
  });
  await page.route(`**/api/coach/clients/${ID}/routine`, (route) =>
    route.fulfill({ json: { desk: { sources: [], lifts: {}, current: null, sent: null, last: null } } }),
  );
  await page.route(`**/api/coach/clients/${ID}/day`, (route) => {
    const { day } = route.request().postDataJSON() as { day: number | null };
    box.days.push(day);
    box.athlete = { ...box.athlete, day };
    return route.fulfill({ json: { ok: true } });
  });
  return box;
}

async function home(page: Page) {
  await page.route('**/api/today', (route) =>
    route.fulfill({
      json: {
        today: {
          date: TODAY, name: '', openSession: null, program: null, weekReview: { status: 'none', areas: [] }, silent: false, goals: [],
          week: [{ date: TODAY, trained: false }], streakWeeks: 0, weight: null,
          nutrition: {
            totals: { kcal: 0, proteinG: 0, carbsG: 0, fatG: 0 }, target: { kcal: 2600, proteinG: 200, carbsG: 250, fatG: 80 }, status: 'empty',
          },
        },
      },
    }),
  );
}

const fits = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
const pick = (page: Page, group: string, label: string) =>
  page.getByRole('group', { name: group }).getByText(label, { exact: true }).click();
const send = (page: Page) => page.getByRole('button', { name: 'Mandar a mi coach' }).click();

test('conectar viendo lo que se comparte', async ({ page }) => {
  await mine(page);
  await page.goto('/ajustes');
  await page.getByRole('link', { name: /Mi coach/ }).click();
  const code = page.getByLabel('Código de tu coach');
  await code.fill('abcd');
  await page.getByRole('button', { name: 'Buscar' }).click();
  await expect(page.getByText('El código tiene 8 letras y números. Revísalo.')).toBeVisible();
  await code.fill('abcd-2345 ');
  await page.getByRole('button', { name: 'Buscar' }).click();
  await expect(page.getByRole('heading', { name: 'Vas a conectarte con Memo' })).toBeVisible();
  await expect(page.getByText('Tu peso, tu sueño y tu cardio')).toBeVisible();
  await expect(page.getByText(/Tus molestias, solo si tú se las mandas/)).toBeVisible();
  expect(await fits(page)).toBe(true);
  await page.getByRole('button', { name: 'Conectar y compartir' }).click();
  await expect(page.getByText('Te entrena Memo.')).toBeVisible();
});

test('código malo y código propio', async ({ page }) => {
  await mine(page);
  await page.goto('/ajustes/coach');
  const find = async (code: string) => {
    await page.getByLabel('Código de tu coach').fill(code);
    await page.getByRole('button', { name: 'Buscar' }).click();
  };
  await find('ZZZZ9999');
  await expect(page.getByText('No encontramos ese código.', { exact: false })).toBeVisible();
  await find('MMMM-2222');
  await expect(page.getByText('Ese es tu propio código.', { exact: false })).toBeVisible();
});

test('contestar con la energía ya marcada, lo que falta se avisa y se puede corregir', async ({ page }) => {
  const box = await mine(page, connected());
  await page.goto('/ajustes/coach');
  const energy = page.getByRole('group', { name: '¿Cómo estuvo tu energía?' });
  await expect(energy.getByRole('radio', { name: 'Regular' })).toBeChecked();
  await expect(page.getByText('Lo que dijiste en tu revisión.')).toBeVisible();

  await pick(page, '¿Cuánto dolor muscular traes?', 'Algo');
  await send(page);
  await expect(page.getByRole('group', { name: '¿Cuánto estrés tuviste?' }).getByText('Elige una respuesta.')).toBeVisible();
  await expect(page.getByRole('radio', { name: 'Bajo' })).toBeFocused();
  expect(box.puts).toEqual([]);

  await pick(page, '¿Cuánto estrés tuviste?', 'Medio');
  await page.getByLabel('Nota (opcional)').fill('x'.repeat(401));
  await expect(page.getByText('401 de 500 caracteres')).toBeVisible();
  await page.getByLabel('Nota (opcional)').fill('Dormí poco.');
  await send(page);
  await expect(page.getByText('Ya contestaste.', { exact: false })).toBeVisible();
  await expect(page.getByText('Energía: Regular · Dolor muscular: Algo · Estrés: Medio')).toBeVisible();

  await page.getByRole('button', { name: 'Corregir' }).click();
  await pick(page, '¿Cómo estuvo tu energía?', 'Buena');
  await send(page);
  await expect(page.getByText('Energía: Buena', { exact: false })).toBeVisible();
  expect(box.puts.at(-1)).toEqual({
    due: '2026-12-28', answers: { energy: 'good', soreness: 'some', stress: 'medium', note: 'Dormí poco.' },
  });
  expect(await fits(page)).toBe(true);
});

test('sin red no se pierde lo escrito', async ({ page }) => {
  const box = await mine(page, connected());
  box.down = true;
  await page.goto('/ajustes/coach');
  await pick(page, '¿Cuánto dolor muscular traes?', 'Nada');
  await pick(page, '¿Cuánto estrés tuviste?', 'Bajo');
  await page.getByLabel('Nota (opcional)').fill('Semana pesada.');
  await send(page);
  await expect(page.getByText('No se mandó. Revisa tu conexión e inténtalo de nuevo.')).toBeVisible();
  await expect(page.getByLabel('Nota (opcional)')).toHaveValue('Semana pesada.');
  await expect(page.getByRole('radio', { name: 'Nada' })).toBeChecked();
  box.down = false;
  await send(page);
  await expect(page.getByText('Ya contestaste.', { exact: false })).toBeVisible();
});

test('la tarjeta en Hoy y el mensaje leído', async ({ page }) => {
  await mine(page, connected());
  await home(page);
  await page.goto('/hoy');
  const card = page.getByRole('region', { name: 'Tu coach' });
  await expect(card.getByText('Memo quiere saber cómo te fue')).toBeVisible();
  await expect(card.getByText('Tienes un mensaje de Memo')).toBeVisible();
  expect(await fits(page)).toBe(true);
  await card.getByRole('link', { name: 'Contestar' }).click();
  await expect(page.getByText(hello.body)).toBeVisible();
  await expect(page.getByRole('region', { name: 'Tus entrenos revisados' })).toContainText('Para la siguiente: Sube a 102.5 kg.');
  await page.getByRole('navigation', { name: 'Principal' }).getByRole('link', { name: 'Hoy' }).click();
  await expect(card.getByText('Memo quiere saber cómo te fue')).toBeVisible();
  await expect(card.getByText('Tienes un mensaje de Memo')).toHaveCount(0);
});

test('una revisión nueva también avisa en Hoy', async ({ page }) => {
  await mine(page, { ...connected(), checkIn: null, messages: [] });
  await home(page);
  await page.goto('/hoy');
  await expect(page.getByRole('region', { name: 'Tu coach' }).getByText('Memo revisó tu entreno')).toBeVisible();
});

test('sin coach, Hoy no enseña nada de coach', async ({ page }) => {
  await mine(page);
  await home(page);
  const asked = page.waitForResponse('**/api/coach/mine');
  await page.goto('/hoy');
  await asked;
  await expect(page.getByRole('region', { name: 'Entreno de hoy' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Tu coach' })).toHaveCount(0);
});

test('mis atletas: el código, compartirlo y cambiarlo', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'share', {
      value: async ({ text }: { text: string }) => sessionStorage.setItem('shared', text),
    });
  });
  await coaching(page);
  await page.goto('/ajustes');
  await page.getByRole('link', { name: /Mis atletas/ }).click();
  await expect(page.getByText('ABCD-2345')).toBeVisible();
  await expect(page.getByRole('list', { name: 'Atletas' })).toContainText('Contestó');
  await page.getByRole('button', { name: 'Compartir' }).click();
  expect(await page.evaluate(() => sessionStorage.getItem('shared'))).toBe(
    'Conéctate conmigo en Hierro 83: https://hierro-83.vercel.app/ajustes/coach — mi código es ABCD-2345',
  );
  page.once('dialog', (dialog) => {
    expect(dialog.message()).toContain('El código de antes dejará de servir. Tus atletas siguen conectados.');
    void dialog.accept();
  });
  await page.getByRole('button', { name: 'Cambiar código' }).click();
  await expect(page.getByText('WXYZ-6789')).toBeVisible();
  expect(await fits(page)).toBe(true);
});

test('mis atletas sin nadie explica los pasos', async ({ page }) => {
  await coaching(page, []);
  await page.goto('/coach');
  await expect(page.getByRole('region', { name: 'Cómo empezar' }).getByRole('listitem')).toHaveCount(3);
  expect(await fits(page)).toBe(true);
});

test('el coach elige día y lee las respuestas', async ({ page }) => {
  const box = await coaching(page);
  await page.goto(`/coach/${ID}`);
  const week = page.getByRole('region', { name: 'Su semana' });
  await expect(week.getByText('Sin datos')).toHaveCount(2);
  await expect(week.getByText('4 días · 2,150 kcal y 120 g de proteína al día')).toBeVisible();
  const checkIn = page.getByRole('region', { name: 'Check-in' });
  await expect(checkIn.getByRole('button', { name: 'No pedir' })).toHaveAttribute('aria-pressed', 'true');
  await checkIn.getByRole('button', { name: 'Lunes' }).click();
  await expect(checkIn.getByText('Guardado.')).toBeVisible();
  await expect(checkIn.getByRole('button', { name: 'Lunes' })).toHaveAttribute('aria-pressed', 'true');
  expect(box.days).toEqual([0]);
  await expect(checkIn.getByText('Energía: Buena · Dolor muscular: Algo · Estrés: Alto')).toBeVisible();
  await expect(checkIn.getByText('Mucho trabajo.')).toBeVisible();
  await expect(checkIn.getByText('No contestó')).toBeVisible();
  expect(await fits(page)).toBe(true);
});

test('el coach deja de entrenar', async ({ page }) => {
  const box = await coaching(page);
  await page.goto(`/coach/${ID}`);
  page.once('dialog', (dialog) => void dialog.accept());
  await page.getByRole('button', { name: /Dejar de entrenar a Ana/ }).click();
  await expect(page.getByRole('heading', { name: 'Todavía no tienes atletas' })).toBeVisible();
  expect(box.deleted).toBe(true);
});

test('un 403 dice que ya no están conectados', async ({ page }) => {
  await coaching(page);
  await page.route(`**/api/coach/clients/${ID}`, (route) => route.fulfill({ status: 403, json: { error: 'forbidden' } }));
  await page.goto(`/coach/${ID}`);
  await expect(page.getByText('Ya no están conectados.')).toBeVisible();
});

test('quien entrena termina con su coach', async ({ page }) => {
  await mine(page, connected());
  await page.goto('/ajustes/coach');
  page.once('dialog', (dialog) => {
    expect(dialog.message()).toContain('Dejará de ver tus datos. Los mensajes que ya se mandaron se quedan.');
    void dialog.accept();
  });
  await page.getByRole('button', { name: 'Terminar con mi coach' }).click();
  await expect(page.getByLabel('Código de tu coach')).toBeVisible();
});

test('si el coach cambió el día mientras escribía, la nota no se pierde', async ({ page }) => {
  await mine(page, connected());
  await page.route('**/api/check-ins', (route) => route.fulfill({ status: 409, json: { error: 'check_in_closed' } }));
  await page.goto('/ajustes/coach');
  const form = page.getByRole('region', { name: 'Check-in' });
  await form.getByRole('radio', { name: 'Nada' }).check({ force: true });
  await form.getByRole('radio', { name: 'Bajo' }).check({ force: true });
  await form.getByLabel('Nota (opcional)').fill('Dormí mal el martes');
  await form.getByRole('button', { name: 'Mandar a mi coach' }).click();
  await expect(form.getByText('Este check-in ya cerró y no se mandó.', { exact: false })).toBeVisible();
  await expect(form.getByLabel('Nota (opcional)')).toHaveValue('Dormí mal el martes');
});

test('si se pierde la respuesta al conectar, pregunta antes de decir que no', async ({ page }) => {
  const box = await mine(page);
  await page.goto('/ajustes/coach');
  await page.getByLabel('Código de tu coach').fill('ABCD-2345');
  await page.getByRole('button', { name: 'Buscar' }).click();
  await page.route('**/api/coach/mine', (route) => {
    if (route.request().method() !== 'POST') return route.fallback();
    box.mine = connected();
    return route.abort('failed');
  });
  await page.getByRole('button', { name: 'Conectar y compartir' }).click();
  await expect(page.getByText('Te entrena Memo.')).toBeVisible();
});

test('reintentar un mensaje usa el mismo id, y cerrar la revisión no borra lo escrito', async ({ page }) => {
  await coaching(page);
  const ids: string[] = [];
  await page.route('**/messages', (route) => {
    const { id, body } = route.request().postDataJSON() as { id: string; body: string };
    ids.push(id);
    if (ids.length === 1) return route.abort('failed');
    return route.fulfill({ status: 201, json: { message: { id, mine: true, body, at: '2026-12-31T18:00:00.000Z' } } });
  });
  await page.goto(`/coach/${ID}`);
  await page.getByLabel('Mensaje', { exact: true }).fill('Va muy bien');
  await page.getByRole('button', { name: 'Enviar' }).click();
  await expect(page.getByText('No se envió.', { exact: false })).toBeVisible();
  await page.getByRole('button', { name: 'Enviar' }).click();
  await expect(page.getByRole('region', { name: 'Mensajes' }).getByText('Va muy bien')).toBeVisible();
  expect(ids).toEqual([ids[0], ids[0]]);

  const open = () => page.getByRole('region', { name: 'Sus entrenos' }).getByRole('button').first().click();
  await open();
  await page.getByRole('dialog').getByLabel('¿Qué viste?').fill('Buena profundidad');
  await page.getByRole('dialog').getByRole('button', { name: 'Cerrar' }).click();
  await open();
  await expect(page.getByRole('dialog').getByLabel('¿Qué viste?')).toHaveValue('Buena profundidad');
});
