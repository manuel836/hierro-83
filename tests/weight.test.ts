/**
 * Tests de progreso — peso 90 → 83, medidas, fotos (T7, S16, F05).
 *
 * TDD: estos tests se escribieron antes que la implementación.
 * Regla dura del producto: las medias excluyen los días sin
 * pesaje; un día sin pesaje nunca es cero y nunca cuenta.
 * El eje de la gráfica de peso nunca empieza en cero.
 */
import { describe, expect, test } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  GOAL_WEIGHT_KG,
  START_WEIGHT_KG,
  chartDomain,
  progressToGoal,
  rollingMean7,
  weeklyMean,
  type WeightPoint,
} from '../lib/weight/weight';
import {
  measurementSchema,
  photoSchema,
  weightLogSchema,
  weightQuerySchema,
} from '../lib/validation/weight';
import {
  addPhoto,
  countWeightLogs,
  listMeasurements,
  listPhotos,
  listWeightPoints,
  logMeasurement,
  logWeight,
  signedPhotoUrl,
  type WeightStoreClient,
} from '../lib/weight/store';

const ROOT = path.resolve(__dirname, '..');
const USER_ID = 'usuario-manuel';
const OTHER_USER_ID = 'usuario-otro';

describe('weeklyMean (plan T7, paso 1a)', () => {
  test('media 7 días excluye días sin pesaje', () => {
    expect(weeklyMean([90, 89.5, null, null, 89])).toBeCloseTo(89.5, 1);
  });

  test('un solo pesaje es su propia media', () => {
    expect(weeklyMean([null, 88.2, null])).toBeCloseTo(88.2, 1);
  });

  test('sin pesajes no hay media (null, nunca cero)', () => {
    expect(weeklyMean([null, null])).toBeNull();
    expect(weeklyMean([])).toBeNull();
  });

  test('la media no redondea a entero: 90 y 89 da 89.5', () => {
    expect(weeklyMean([90, 89])).toBeCloseTo(89.5, 1);
  });
});

describe('rollingMean7: media móvil de 7 días por punto', () => {
  const points: WeightPoint[] = [
    { logDate: '2026-12-08', weightKg: 90 },
    { logDate: '2026-12-10', weightKg: 89.5 },
    { logDate: '2026-12-14', weightKg: 89 },
    { logDate: '2026-12-20', weightKg: 88.4 },
  ];

  test('cada punto promedia solo los pesajes de los 7 días previos (incluido él)', () => {
    const out = rollingMean7(points);
    expect(out[0].mean7).toBeCloseTo(90, 1);
    // 10 dic: 90 y 89.5 en 7 días.
    expect(out[1].mean7).toBeCloseTo(89.75, 1);
    // 14 dic: 89.5 y 89 (el del día 8 queda fuera: 6 días antes del 14 es el 8; 14-8=6 días, dentro).
    // Días 8, 10 y 14: del 8 al 14 hay 6 días, así que los tres cuentan.
    expect(out[2].mean7).toBeCloseTo((90 + 89.5 + 89) / 3, 1);
    // 20 dic: solo el del 20 (el del 14 queda a 6 días: 20-14=6, dentro).
    expect(out[3].mean7).toBeCloseTo((89 + 88.4) / 2, 1);
  });

  test('con pesaje diario, el día 8 ya no incluye el día 1', () => {
    const daily = Array.from({ length: 8 }, (_, i) => ({
      logDate: `2026-12-0${i + 1}`,
      weightKg: i === 0 ? 97 : 90,
    }));
    const out = rollingMean7(daily);
    expect(out[6].mean7).toBe(91);
    expect(out[7].mean7).toBe(90);
  });

  test('sin puntos no hay medias', () => {
    expect(rollingMean7([])).toEqual([]);
  });
});

describe('chartDomain: el eje de peso nunca empieza en cero', () => {
  test('el dominio envuelve los puntos y la meta 83, con 1 kg de margen', () => {
    const domain = chartDomain(
      [
        { logDate: '2026-12-14', weightKg: 90 },
        { logDate: '2026-12-20', weightKg: 88.4 },
      ],
      GOAL_WEIGHT_KG,
    );
    expect(domain.min).toBeLessThanOrEqual(83);
    expect(domain.min).toBeGreaterThan(0);
    expect(domain.max).toBeGreaterThanOrEqual(90);
    expect(domain.min).toBe(82);
    expect(domain.max).toBe(91);
  });

  test('sin puntos, el dominio es 83 → 90 (meta y punto de partida)', () => {
    const domain = chartDomain([], GOAL_WEIGHT_KG);
    expect(domain.min).toBe(82);
    expect(domain.max).toBe(91);
    expect(domain.min).toBeGreaterThan(0);
  });
});

describe('progressToGoal: avance 90 → 83', () => {
  test('en 90 es 0 %, en 83 es 100 %', () => {
    expect(progressToGoal(90, 90, 83)).toBe(0);
    expect(progressToGoal(90, 83, 83)).toBe(100);
  });

  test('en 86.5 es 50 %', () => {
    expect(progressToGoal(90, 86.5, 83)).toBeCloseTo(50, 1);
  });

  test('por encima del inicio se recorta a 0 %, por debajo de la meta a 100 %', () => {
    expect(progressToGoal(90, 91, 83)).toBe(0);
    expect(progressToGoal(90, 82, 83)).toBe(100);
  });
});

describe('constantes del plan', () => {
  test('meta 83 kg, punto de partida 90 kg', () => {
    expect(GOAL_WEIGHT_KG).toBe(83);
    expect(START_WEIGHT_KG).toBe(90);
  });
});

describe('validación zod en el borde', () => {
  test('pesaje válido 90 kg el 2026-12-14', () => {
    expect(
      weightLogSchema.safeParse({
        logDate: '2026-12-14',
        weightKg: 90,
        source: 'manual',
      }).success,
    ).toBe(true);
  });

  test('peso 0, 29 o 301 kg se rechaza (check de schema: 30–300)', () => {
    for (const weightKg of [0, 29.9, 300.1, 500]) {
      expect(
        weightLogSchema.safeParse({ logDate: '2026-12-14', weightKg })
          .success,
      ).toBe(false);
    }
  });

  test('fecha rota o ausente se rechaza', () => {
    expect(
      weightLogSchema.safeParse({ logDate: 'no-fecha', weightKg: 90 })
        .success,
    ).toBe(false);
    expect(weightLogSchema.safeParse({ weightKg: 90 }).success).toBe(false);
  });

  test('rango de consulta con fechas válidas o vacío', () => {
    expect(
      weightQuerySchema.safeParse({ from: '2026-12-01', to: '2026-12-14' })
        .success,
    ).toBe(true);
    expect(weightQuerySchema.safeParse({}).success).toBe(true);
    expect(weightQuerySchema.safeParse({ from: 'no-fecha' }).success).toBe(
      false,
    );
  });

  test('medida válida: cintura 85 cm; métrica fuera de lista o valor absurdo se rechaza', () => {
    expect(
      measurementSchema.safeParse({
        logDate: '2026-12-14',
        metric: 'cintura',
        valueCm: 85,
      }).success,
    ).toBe(true);
    expect(
      measurementSchema.safeParse({
        logDate: '2026-12-14',
        metric: 'tobillo',
        valueCm: 85,
      }).success,
    ).toBe(false);
    expect(
      measurementSchema.safeParse({
        logDate: '2026-12-14',
        metric: 'cintura',
        valueCm: 5,
      }).success,
    ).toBe(false);
  });

  test('foto válida: lado front/side/back y ruta no vacía', () => {
    expect(
      photoSchema.safeParse({
        logDate: '2026-12-14',
        side: 'front',
        storagePath: 'uid/2026-12-14/front.jpg',
      }).success,
    ).toBe(true);
    expect(
      photoSchema.safeParse({
        logDate: '2026-12-14',
        side: 'arriba',
        storagePath: 'uid/f.jpg',
      }).success,
    ).toBe(false);
    expect(
      photoSchema.safeParse({
        logDate: '2026-12-14',
        side: 'front',
        storagePath: '',
      }).success,
    ).toBe(false);
  });
});

describe('store de peso con cliente de datos falso', () => {
  /** Cliente falso con estado en memoria (peso, medidas, fotos). */
  function fakeClient() {
    const weight: Record<string, unknown>[] = [];
    const measurements: Record<string, unknown>[] = [];
    const photos: Record<string, unknown>[] = [];
    let seq = 0;
    const signedUrls: Array<{ path: string; expiresIn: number }> = [];

    function query(table: string) {
      const rows =
        table === 'body_weight_logs'
          ? weight
          : table === 'body_measurements'
            ? measurements
            : photos;
      const filters: Array<(r: Record<string, unknown>) => boolean> = [];
      let orderKey = '';
      let orderAsc = true;
      let mode: 'select' | 'insert' | 'update' = 'select';
      let insertRow: Record<string, unknown> | null = null;
      let updatePatch: Record<string, unknown> | null = null;
      const q: Record<string, unknown> = {
        select: () => q,
        eq: (k: string, v: unknown) => {
          filters.push((r) => r[k] === v);
          return q;
        },
        gte: (k: string, v: unknown) => {
          filters.push((r) => String(r[k]) >= String(v));
          return q;
        },
        lte: (k: string, v: unknown) => {
          filters.push((r) => String(r[k]) <= String(v));
          return q;
        },
        order: (k: string, opts?: { ascending?: boolean }) => {
          orderKey = k;
          orderAsc = opts?.ascending ?? true;
          return q;
        },
        insert: (row: Record<string, unknown>) => {
          mode = 'insert';
          insertRow = row;
          return q;
        },
        update: (patch: Record<string, unknown>) => {
          mode = 'update';
          updatePatch = patch;
          return q;
        },
        single: async () => {
          if (mode === 'insert' && insertRow) {
            seq += 1;
            const row = {
              id: `44444444-4444-4444-8444-4444444444${String(seq).padStart(2, '0')}`,
              ...insertRow,
            };
            rows.push(row);
            return { data: row, error: null };
          }
          if (mode === 'update' && updatePatch) {
            const found = rows.filter((r) =>
              filters.every((f) => f(r as Record<string, unknown>)),
            );
            if (found.length === 0)
              return { data: null, error: { message: 'not found' } };
            Object.assign(found[0], updatePatch);
            return { data: found[0], error: null };
          }
          const found = rows.filter((r) =>
            filters.every((f) => f(r as Record<string, unknown>)),
          );
          if (found.length === 0)
            return { data: null, error: { message: 'not found' } };
          return { data: found[0], error: null };
        },
        then: (
          resolve: (v: { data: unknown[]; error: null }) => void,
        ) => {
          let out = rows.filter((r) =>
            filters.every((f) => f(r as Record<string, unknown>)),
          );
          if (orderKey) {
            out = [...out].sort((a, b) => {
              const cmp = String(
                (a as Record<string, unknown>)[orderKey] ?? '',
              ).localeCompare(
                String((b as Record<string, unknown>)[orderKey] ?? ''),
              );
              return orderAsc ? cmp : -cmp;
            });
          }
          resolve({ data: out, error: null });
        },
      };
      return q;
    }

    const client = {
      from: (table: string) => query(table),
      auth: {
        getUser: async () => ({
          data: { user: { id: USER_ID } },
          error: null,
        }),
      },
      storage: {
        from: () => ({
          createSignedUrl: async (path: string, expiresIn: number) => {
            signedUrls.push({ path, expiresIn });
            return {
              data: { signedUrl: `https://firmada.local/${path}?t=900` },
              error: null,
            };
          },
        }),
      },
    };
    return {
      client: client as unknown as WeightStoreClient,
      weight,
      measurements,
      photos,
      signedUrls,
    };
  }

  test('segundo pesaje el mismo día actualiza, no duplica (plan T7, paso 1b)', async () => {
    const fake = fakeClient();
    await logWeight(fake.client, USER_ID, {
      logDate: '2026-12-14',
      weightKg: 90,
    });
    const updated = await logWeight(fake.client, USER_ID, {
      logDate: '2026-12-14',
      weightKg: 89.8,
    });
    expect(updated.weightKg).toBeCloseTo(89.8, 1);
    expect(updated.logDate).toBe('2026-12-14');
    expect(await countWeightLogs(fake.client, USER_ID, '2026-12-14')).toBe(1);
    expect(fake.weight).toHaveLength(1);
  });

  test('pesajes de días distintos son filas distintas, en orden por fecha', async () => {
    const fake = fakeClient();
    await logWeight(fake.client, USER_ID, {
      logDate: '2026-12-14',
      weightKg: 89.8,
    });
    await logWeight(fake.client, USER_ID, {
      logDate: '2026-12-08',
      weightKg: 90,
    });
    const points = await listWeightPoints(fake.client, USER_ID);
    expect(points.map((p) => p.logDate)).toEqual([
      '2026-12-08',
      '2026-12-14',
    ]);
    expect(points.map((p) => p.weightKg)).toEqual([90, 89.8]);
  });

  test('el rango from/to filtra los puntos', async () => {
    const fake = fakeClient();
    for (const [logDate, weightKg] of [
      ['2026-12-01', 90.5],
      ['2026-12-08', 90],
      ['2026-12-14', 89.8],
    ] as const) {
      await logWeight(fake.client, USER_ID, { logDate, weightKg });
    }
    const points = await listWeightPoints(fake.client, USER_ID, {
      from: '2026-12-08',
      to: '2026-12-14',
    });
    expect(points).toHaveLength(2);
  });

  test('un usuario no ve el peso de otro', async () => {
    const fake = fakeClient();
    await logWeight(fake.client, USER_ID, {
      logDate: '2026-12-14',
      weightKg: 90,
    });
    expect(await listWeightPoints(fake.client, OTHER_USER_ID)).toEqual([]);
    expect(await countWeightLogs(fake.client, OTHER_USER_ID, '2026-12-14')).toBe(0);
  });

  test('medidas: registrar cintura y listar la última por métrica', async () => {
    const fake = fakeClient();
    await logMeasurement(fake.client, USER_ID, {
      logDate: '2026-12-14',
      metric: 'cintura',
      valueCm: 85,
    });
    await logMeasurement(fake.client, USER_ID, {
      logDate: '2026-12-14',
      metric: 'pecho',
      valueCm: 110,
    });
    const all = await listMeasurements(fake.client, USER_ID);
    expect(all).toHaveLength(2);
    expect(all.map((m) => m.metric)).toContain('cintura');
  });

  test('fotos: la URL firmada dura 15 min (900 s) y apunta a la ruta guardada', async () => {
    const fake = fakeClient();
    const url = await signedPhotoUrl(
      fake.client,
      'uid/2026-12-14/front.jpg',
    );
    expect(url).toContain('uid/2026-12-14/front.jpg');
    expect(fake.signedUrls[0].expiresIn).toBe(900);
    await addPhoto(fake.client, USER_ID, {
      logDate: '2026-12-14',
      side: 'front',
      storagePath: 'uid/2026-12-14/front.jpg',
    });
    const photos = await listPhotos(fake.client, USER_ID);
    expect(photos).toHaveLength(1);
    expect(photos[0].signedUrl).toContain('uid/2026-12-14/front.jpg');
  });
});

describe('página de progreso (S16)', () => {
  const src = () =>
    fs.readFileSync(
      path.join(ROOT, 'app', '(tabs)', 'progreso', 'page.tsx'),
      'utf8',
    );

  test('gráfica de peso con meta 83 kg, media 7 días y estado vacío', () => {
    expect(src()).toContain('83');
    expect(src()).toContain('Sin pesajes aún');
    expect(src()).toContain('media');
    expect(src()).toContain('ProgressChart');
  });

  test('aviso visible de que no es consejo médico y aviso de creatina (+0.5–2 kg de agua)', () => {
    expect(src()).toContain('no es consejo médico');
    expect(src()).toContain('creatina');
    expect(src()).toContain('0.5');
    expect(src()).toContain('2 kg');
  });

  test('medidas y fotos presentes, con URLs firmadas', () => {
    expect(src()).toContain('cintura');
    expect(src()).toContain('/api/progress/photos/upload');
    expect(src()).toContain('signedUrl');
  });

  test('usa solo clases de tokens, sin hex crudo', () => {
    expect(src()).not.toMatch(/#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})\b/);
    expect(src()).toContain('bg-surface');
    expect(src()).toContain('text-muted');
  });

  test('el dominio del eje viene de chartDomain, nunca de cero fijo', () => {
    expect(src()).toContain('chartDomain');
  });
});

describe('rutas sin entorno de Neon', () => {
  test('POST /api/weight con body inválido: 400 invalid_input antes de tocar la base', async () => {
    const { POST } = await import('../app/api/weight/route');
    const res = await POST(
      new Request('http://localhost/api/weight', {
        method: 'POST',
        body: JSON.stringify({ logDate: '2026-12-14', weightKg: 0 }),
      }),
    );
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: 'invalid_input' });
  });

  test('POST /api/weight con body válido sin entorno: 500 server_error genérico', async () => {
    const { POST } = await import('../app/api/weight/route');
    const res = await POST(
      new Request('http://localhost/api/weight', {
        method: 'POST',
        body: JSON.stringify({ logDate: '2026-12-14', weightKg: 89.8 }),
      }),
    );
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: 'server_error' });
  });

  test('GET /api/progress/weight con fechas inválidas: 400 invalid_input', async () => {
    const { GET } = await import('../app/api/progress/weight/route');
    const res = await GET(
      new Request('http://localhost/api/progress/weight?from=no-fecha'),
    );
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: 'invalid_input' });
  });

  test('GET /api/progress/weight sin entorno: 500 server_error genérico', async () => {
    const { GET } = await import('../app/api/progress/weight/route');
    const res = await GET(
      new Request('http://localhost/api/progress/weight'),
    );
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: 'server_error' });
  });
});
