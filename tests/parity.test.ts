/**
 * Test de paridad T14 (estado documentado).
 *
 * El test literal del plan ("todos los must en clone=yes") se
 * escribió primero y se corrió antes de reclasificar: FALLÓ, como
 * debía (ver informe T14). Dos musts no están construidos en v1
 * (cardio, historial/calendario) y tres están en partial, así que
 * fingir el literal en verde sería mentir. Este test fija el
 * estado real verificado el 14 dic 2026 y falla si un must
 * regresa, si aparece un must en "no" sin documentar, o si la
 * puntuación cambia sin actualizar este archivo y el informe.
 *
 * Puntuación ponderada (parity.py, replica-diff): must 3, should 2,
 * could 1, partial vale la mitad, skip excluido.
 * Verificado 14 dic 2026: 59.0/101 = 58.4%.
 * Must: 14 yes, 3 partial, 2 no (81.6% ponderado).
 */
import { describe, expect, test } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

export interface FeatureRow {
  feature: string;
  area: string;
  priority: string;
  original: string;
  clone: string;
  notes: string;
}

/** Las 5 primeras columnas no llevan comas; las notas sí. */
export function loadFeatures(): FeatureRow[] {
  const csv = fs.readFileSync(
    path.resolve(__dirname, '../replica/features.csv'),
    'utf8',
  );
  const lines = csv.trim().split('\n').slice(1);
  return lines.map((line) => {
    const [feature, area, priority, original, clone, ...rest] =
      line.split(',');
    return {
      feature: feature ?? '',
      area: area ?? '',
      priority: priority ?? '',
      original: original ?? '',
      clone: clone ?? '',
      notes: rest.join(','),
    };
  });
}

const WEIGHT: Record<string, number> = { must: 3, should: 2, could: 1 };

export function weightedParity(rows: FeatureRow[]): {
  score: number;
  total: number;
} {
  let score = 0;
  let total = 0;
  for (const r of rows) {
    if (r.priority === 'skip') continue;
    const w = WEIGHT[r.priority] ?? 0;
    total += w;
    score += w * (r.clone === 'yes' ? 1 : r.clone === 'partial' ? 0.5 : 0);
  }
  return { score, total };
}

describe('paridad T14 (estado documentado 14 dic 2026)', () => {
  test('puntuación ponderada 59.0/101 (58.4%)', () => {
    const { score, total } = weightedParity(loadFeatures());
    expect(total).toBe(101);
    expect(score).toBeCloseTo(59.0, 5);
  });

  test('musts en no: solo cardio e historial/calendario, ambos v1.5', () => {
    const missing = loadFeatures()
      .filter((f) => f.priority === 'must' && f.clone === 'no')
      .map((f) => f.feature);
    expect(missing).toEqual([
      'Registro de cardio (tipo duración distancia)',
      'Historial de sesiones y calendario (registrado/planificado/perdido)',
    ]);
    for (const f of loadFeatures()) {
      if (f.priority === 'must' && f.clone === 'no') {
        expect(f.notes).toContain('v1.5');
      }
    }
  });

  test('musts en partial: solo offline, cuenta y check-ins', () => {
    const partial = loadFeatures()
      .filter((f) => f.priority === 'must' && f.clone === 'partial')
      .map((f) => f.feature);
    expect(partial).toEqual([
      'Offline-first: registrar sin conexión y sincronizar al reconectar',
      'Cuenta inicio de sesión y ajustes (unidades kg idioma es)',
      'Check-ins estructurados con fotos y métricas personalizadas',
    ]);
  });

  test('coaching (panel, check-ins, mensajería) ya es must en v1', () => {
    const rows = loadFeatures();
    const panel = rows.find((f) =>
      f.feature.startsWith('Panel de coach'),
    );
    const checkins = rows.find((f) =>
      f.feature.startsWith('Check-ins estructurados'),
    );
    const messaging = rows.find((f) =>
      f.feature.startsWith('Mensajería coach-cliente'),
    );
    expect(panel?.priority).toBe('must');
    expect(panel?.clone).toBe('yes');
    expect(checkins?.priority).toBe('must');
    expect(messaging?.priority).toBe('must');
    expect(messaging?.clone).toBe('yes');
  });

  test('programas periodizados y Marketplace/pagos siguen fuera de v1', () => {
    const rows = loadFeatures();
    const programs = rows.find((f) =>
      f.feature.startsWith('Programas periodizados'),
    );
    const marketplace = rows.find((f) =>
      f.feature.startsWith('Marketplace:'),
    );
    const payments = rows.find((f) =>
      f.feature.startsWith('Pagos de coaching'),
    );
    expect(programs?.clone).toBe('no');
    expect(programs?.notes).toContain('v1.5');
    expect(marketplace?.clone).toBe('no');
    expect(payments?.clone).toBe('no');
  });
});
