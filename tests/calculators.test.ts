/**
 * Tests de calculadoras, TDEE, agua, sueño y vídeos de series (T12).
 *
 * TDD: estos tests se escribieron antes que la implementación.
 * Los stores usan un cliente de datos falso en memoria (patrón
 * T1/T2/T3/T7): la visibilidad la impone RLS en la base de datos;
 * el store nunca amplía lo que RLS permite. La ruta
 * /api/calculators es cálculo puro, sin base ni sesión.
 */
import type { SignedUpload } from '../lib/storage/s3';
import { describe, expect, test } from 'vitest';
import {
  platesFor,
  warmupSets,
  percentOfOneRm,
  volumeOf,
  tdeeMifflin,
  tdeePresets,
  waterGoalMl,
  DEFAULT_PLATES_KG,
} from '../lib/calculators/calculators';
import {
  addWaterMl,
  getWaterMl,
  logSleep,
  getSleepLogs,
  type WellbeingStoreClient,
} from '../lib/wellbeing/store';
import {
  validateVideoUpload,
  videoStoragePath,
  requestSetVideoUpload,
  getSignedVideoUrl,
  MAX_VIDEO_BYTES,
  VIDEO_MIME,
  VIDEO_SIGNED_URL_TTL_S,
} from '../lib/video/video';
import { GET as calculatorsGet } from '../app/api/calculators/route';
import CalculatorSheet, {
  CALCULATOR_TABS,
} from '../components/CalculatorSheet';

const USER_ID = '11111111-1111-4111-8111-111111111111';
const OTHER_ID = '22222222-2222-4222-8222-222222222222';
const SET_ID = '33333333-3333-4333-8333-333333333333';

describe('discos (platesFor)', () => {
  test('discos para 100 kg con discos 25/20/15/10/5/2.5/1.25', () => {
    // platesFor devuelve los discos DE UN LADO: suman weightKg / 2.
    // weightKg es la carga de discos (barra ya restada por quien llama).
    expect(platesFor(100, [25, 20, 15, 10, 5, 2.5, 1.25])).toEqual([
      25, 20, 5,
    ]);
  });
  test('con barra de 20 kg, 100 kg totales son 40 kg por lado', () => {
    expect(platesFor(100, [25, 20, 15, 10, 5, 2.5, 1.25], 20)).toEqual([
      25, 15,
    ]);
  });
  test('sin carga o por debajo de la barra no hay discos', () => {
    expect(platesFor(0, DEFAULT_PLATES_KG)).toEqual([]);
    expect(platesFor(15, DEFAULT_PLATES_KG, 20)).toEqual([]);
  });
  test('la barra de Infinity Gym trae los discos de la semilla', () => {
    expect(DEFAULT_PLATES_KG).toEqual([25, 20, 15, 10, 5, 2.5, 1.25]);
  });
  test('si el resto no se alcanza exacto, usa lo más cercano por debajo', () => {
    expect(platesFor(83, [25, 20, 15, 10, 5, 2.5, 1.25])).toEqual([
      25, 15, 1.25,
    ]);
  });
});

describe('discos repetidos (platesFor)', () => {
  test('180 kg con barra de 20 repite discos: 80 kg por lado', () => {
    expect(platesFor(180, DEFAULT_PLATES_KG, 20)).toEqual([25, 25, 25, 5]);
  });
  test('300 kg con barra de 20 suman 140 kg por lado', () => {
    const side = platesFor(300, DEFAULT_PLATES_KG, 20);
    expect(side.reduce((sum, p) => sum + p, 0)).toBe(140);
  });
});

describe('calentamiento, %1RM y volumen', () => {
  test('warmupSets(100) sube 40 x 5, 60 x 3, 80 x 1', () => {
    expect(warmupSets(100)).toEqual([
      { percent: 40, reps: 5, weightKg: 40 },
      { percent: 60, reps: 3, weightKg: 60 },
      { percent: 80, reps: 1, weightKg: 80 },
    ]);
  });
  test('los pesos de calentamiento se redondean a 2.5 kg', () => {
    expect(warmupSets(112.5)).toEqual([
      { percent: 40, reps: 5, weightKg: 45 },
      { percent: 60, reps: 3, weightKg: 67.5 },
      { percent: 80, reps: 1, weightKg: 90 },
    ]);
  });
  test('warmupSets sin 1RM válido no inventa series', () => {
    expect(warmupSets(0)).toEqual([]);
    expect(warmupSets(-10)).toEqual([]);
  });
  test('%1RM y volumen', () => {
    expect(percentOfOneRm(100, 70)).toBe(70);
    expect(percentOfOneRm(112.5, 80)).toBe(90);
    expect(percentOfOneRm(100, 0)).toBe(0);
    expect(
      volumeOf([
        { weightKg: 100, reps: 5 },
        { weightKg: 80, reps: 8 },
      ]),
    ).toBe(1140);
    expect(volumeOf([])).toBe(0);
  });
});

describe('TDEE Mifflin-St Jeor', () => {
  test('TDEE Mifflin para Manuel ronda 3100', () => {
    // Sin sexo ni actividad: hombre, activo (6 días/semana).
    // BMR 1852.5 x 1.725 = 3195.4, dentro del 3000–3400 del plan v3.1.
    const tdee = tdeeMifflin({ age: 23, heightCm: 170, weightKg: 90 });
    expect(tdee).toBeGreaterThan(2900);
    expect(tdee).toBeCloseTo(3195.4, 0);
  });
  test('mujer sedentaria: BMR con -161 y factor 1.2', () => {
    // BMR 650 + 1031.25 - 150 - 161 = 1370.25; x 1.2 = 1644.3.
    expect(
      tdeeMifflin({
        sex: 'female',
        age: 30,
        heightCm: 165,
        weightKg: 65,
        activity: 'sedentary',
      }),
    ).toBeCloseTo(1644.3, 0);
  });
  test('presets: déficit -500, mantenimiento, superávit +300', () => {
    expect(tdeePresets(3100)).toEqual({
      cut: 2600,
      maintain: 3100,
      bulk: 3400,
    });
  });
  test('TDEE rechaza entradas imposibles', () => {
    expect(() =>
      tdeeMifflin({ age: 23, heightCm: 170, weightKg: 0 }),
    ).toThrow();
    expect(() =>
      tdeeMifflin({ age: 200, heightCm: 170, weightKg: 90 }),
    ).toThrow();
  });
});

describe('agua: objetivo y registro diario', () => {
  test('objetivo de agua: 35 ml por kg', () => {
    expect(waterGoalMl(90)).toBe(3150);
    expect(waterGoalMl(83)).toBe(2905);
  });

  test('sumar agua acumula el total del día sin duplicar la fila', async () => {
    const fake = fakeClient();
    await addWaterMl(fake, USER_ID, { logDate: '2026-12-14', ml: 500 });
    await addWaterMl(fake, USER_ID, { logDate: '2026-12-14', ml: 250 });
    expect(await getWaterMl(fake, USER_ID, '2026-12-14')).toBe(750);
    expect(await getWaterMl(fake, USER_ID, '2026-12-15')).toBe(0);
    expect(await getWaterMl(fake, OTHER_ID, '2026-12-14')).toBe(0);
  });

  test('sumar agua con ml no positivo se rechaza', async () => {
    const fake = fakeClient();
    await expect(
      addWaterMl(fake, USER_ID, { logDate: '2026-12-14', ml: 0 }),
    ).rejects.toThrow();
    await expect(
      addWaterMl(fake, USER_ID, { logDate: '2026-12-14', ml: -100 }),
    ).rejects.toThrow();
  });
});

describe('sueño: registro manual', () => {
  test('segundo registro el mismo día actualiza, no duplica', async () => {
    const fake = fakeClient();
    await logSleep(fake, USER_ID, {
      logDate: '2026-12-14',
      sleepHours: 7.5,
    });
    await logSleep(fake, USER_ID, {
      logDate: '2026-12-14',
      sleepHours: 8,
      readinessScore: 80,
    });
    const logs = await getSleepLogs(fake, USER_ID, '2026-12-14', '2026-12-14');
    expect(logs).toHaveLength(1);
    expect(logs[0].sleepHours).toBe(8);
    expect(logs[0].readinessScore).toBe(80);
  });

  test('sueño fuera de 0–24 h o readiness fuera de 0–100 se rechaza', async () => {
    const fake = fakeClient();
    await expect(
      logSleep(fake, USER_ID, { logDate: '2026-12-14', sleepHours: 25 }),
    ).rejects.toThrow();
    await expect(
      logSleep(fake, USER_ID, {
        logDate: '2026-12-14',
        sleepHours: 7,
        readinessScore: 101,
      }),
    ).rejects.toThrow();
  });

  test('otro usuario no ve el sueño de Manuel', async () => {
    const fake = fakeClient();
    await logSleep(fake, USER_ID, { logDate: '2026-12-14', sleepHours: 7.5 });
    expect(
      await getSleepLogs(fake, OTHER_ID, '2026-12-14', '2026-12-14'),
    ).toEqual([]);
  });
});

describe('vídeos de series', () => {
  test('MP4 de 50 MB es válido; el límite es 100 MB', () => {
    expect(MAX_VIDEO_BYTES).toBe(100 * 1024 * 1024);
    expect(VIDEO_MIME).toBe('video/mp4');
    expect(
      validateVideoUpload({ mimeType: 'video/mp4', sizeBytes: 50 * 1024 * 1024 })
        .valid,
    ).toBe(true);
  });
  test('otro formato o más de 100 MB se rechaza', () => {
    expect(
      validateVideoUpload({ mimeType: 'video/webm', sizeBytes: 1024 }).valid,
    ).toBe(false);
    expect(
      validateVideoUpload({
        mimeType: 'video/mp4',
        sizeBytes: MAX_VIDEO_BYTES + 1,
      }).valid,
    ).toBe(false);
  });
  test('la ruta de Storage es por usuario y serie', () => {
    expect(videoStoragePath(USER_ID, SET_ID, 'mp4')).toBe(
      `${USER_ID}/${SET_ID}.mp4`,
    );
  });
  test('la subida devuelve URL firmada y queda registrada en la serie', async () => {
    const fake = fakeClient();
    const result = await requestSetVideoUpload(fake, USER_ID, SET_ID, {
      mimeType: 'video/mp4',
      sizeBytes: 1024,
    });
    expect(result.path).toBe(`${USER_ID}/${SET_ID}.mp4`);
    expect(result.uploadUrl).toContain('signed');
    // El permiso firmado limita tipo y tamaño: solo MP4 de hasta 100 MB.
    expect(result.uploadFields).toEqual({
      'Content-Type': 'video/mp4',
      max: String(100 * 1024 * 1024),
    });
    const set = fake.sets.find((s) => s.id === SET_ID);
    expect(set?.video_url).toBe(`${USER_ID}/${SET_ID}.mp4`);
  });
  test('la URL firmada de lectura dura 15 minutos', async () => {
    const fake = fakeClient();
    expect(VIDEO_SIGNED_URL_TTL_S).toBe(900);
    const result = await getSignedVideoUrl(fake, USER_ID, SET_ID);
    expect(result.signedUrl).toContain('signed');
    expect(result.expiresInSeconds).toBe(900);
  });
  test('pedir vídeo para una serie ajena se rechaza', async () => {
    const fake = fakeClient();
    await expect(
      requestSetVideoUpload(fake, OTHER_ID, SET_ID, {
        mimeType: 'video/mp4',
        sizeBytes: 1024,
      }),
    ).rejects.toThrow();
  });
});

describe('ruta GET /api/calculators (cálculo puro, sin sesión)', () => {
  test('type=plates devuelve los discos de un lado (barra de 20 kg incluida)', async () => {
    // 100 kg totales - barra 20 = 80 de discos, 40 por lado: 25 + 15.
    const res = await calculatorsGet(
      new Request('http://x/api/calculators?type=plates&weightKg=100'),
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as { plates: number[]; barKg: number };
    expect(body.plates).toEqual([25, 15]);
    expect(body.barKg).toBe(20);
  });
  test('type=plates con barKg=0 devuelve la carga de discos tal cual', async () => {
    const res = await calculatorsGet(
      new Request(
        'http://x/api/calculators?type=plates&weightKg=100&barKg=0',
      ),
    );
    const body = (await res.json()) as { plates: number[] };
    expect(body.plates).toEqual([25, 20, 5]);
  });
  test('type=tdee devuelve el TDEE de Manuel', async () => {
    const res = await calculatorsGet(
      new Request(
        'http://x/api/calculators?type=tdee&age=23&heightCm=170&weightKg=90',
      ),
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as { tdee: number };
    expect(body.tdee).toBeGreaterThan(2900);
  });
  test('type=1rm devuelve el 1RM estimado Brzycki', async () => {
    const res = await calculatorsGet(
      new Request(
        'http://x/api/calculators?type=1rm&weightKg=100&reps=5',
      ),
    );
    const body = (await res.json()) as { oneRepMax: number | null };
    expect(body.oneRepMax).toBeCloseTo(112.5);
  });
  test('tipo desconocido o parámetros inválidos dan 400 genérico', async () => {
    const res = await calculatorsGet(
      new Request('http://x/api/calculators?type=noexiste'),
    );
    expect(res.status).toBe(400);
    const body = (await res.json()) as { error: string };
    expect(body.error).toBe('invalid_input');
  });
});

describe('CalculatorSheet', () => {
  test('existe y ofrece las 4 calculadoras de la sesión', () => {
    expect(typeof CalculatorSheet).toBe('function');
    expect(CALCULATOR_TABS).toEqual([
      'discos',
      'porcentaje',
      'calentamiento',
      'volumen',
    ]);
  });
});

/** Cliente falso en memoria: agua, sueño y series (con Storage). */
function fakeClient(): WellbeingStoreClient & {
  sets: Record<string, unknown>[];
  signedUploads: Array<{ path: string; expiresIn: number }>;
  storage: {
    from: (bucket: string) => {
      createSignedUpload: (
        path: string,
        limits: { contentType: string; maxBytes: number },
      ) => Promise<{ data: SignedUpload | null; error: null }>;
      createSignedUrl: (
        path: string,
        expiresIn: number,
      ) => Promise<{
        data: { signedUrl: string } | null;
        error: null;
      }>;
    };
  };
} {
  const water: Record<string, unknown>[] = [];
  const sleep: Record<string, unknown>[] = [];
  const sets: Record<string, unknown>[] = [
    { id: SET_ID, user_id: USER_ID, video_url: null },
  ];
  const signedUploads: Array<{ path: string; expiresIn: number }> = [];
  let seq = 0;

  function query(table: string) {
    const rows =
      table === 'water_logs'
        ? water
        : table === 'sleep_logs'
          ? sleep
          : sets;
    const filters: Array<(r: Record<string, unknown>) => boolean> = [];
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
      order: () => q,
      limit: () => q,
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
            id: `55555555-5555-4555-8555-5555555555${String(seq).padStart(2, '0')}`,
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
      then: (resolve: (v: { data: unknown[]; error: null }) => void) => {
        const out = rows.filter((r) =>
          filters.every((f) => f(r as Record<string, unknown>)),
        );
        resolve({ data: out, error: null });
      },
    };
    return q;
  }

  return {
    sets,
    signedUploads,
    from: (table: string) => query(table),
    auth: {
      getUser: async () => ({
        data: { user: { id: USER_ID } },
        error: null,
      }),
    },
    storage: {
      from: () => ({
        createSignedUpload: async (
          path: string,
          limits: { contentType: string; maxBytes: number },
        ) => {
          signedUploads.push({ path, expiresIn: 0 });
          return {
            data: {
              signedUrl: `https://storage.example/signed/${path}`,
              fields: {
                'Content-Type': limits.contentType,
                max: String(limits.maxBytes),
              },
            },
            error: null,
          };
        },
        createSignedUrl: async (path: string, expiresIn: number) => {
          signedUploads.push({ path, expiresIn });
          return {
            data: { signedUrl: `https://storage.example/signed/${path}` },
            error: null,
          };
        },
      }),
    },
  } as unknown as WellbeingStoreClient & {
    sets: Record<string, unknown>[];
    signedUploads: Array<{ path: string; expiresIn: number }>;
    storage: {
      from: (bucket: string) => {
        createSignedUpload: (
          path: string,
          limits: { contentType: string; maxBytes: number },
        ) => Promise<{ data: SignedUpload | null; error: null }>;
        createSignedUrl: (
          path: string,
          expiresIn: number,
        ) => Promise<{
          data: { signedUrl: string } | null;
          error: null;
        }>;
      };
    };
  };
}
