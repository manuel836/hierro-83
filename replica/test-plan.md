# Plan de pruebas — Hierro 83 v1 (T14, cierre)

Fuentes: skill `replica-test`, `~/workspace/tracked-replica/replica/recon.md`
(9 flujos F01–F09), `replica/features.csv` (52 filas).

## Suites automatizadas (14 dic 2026, cierre T14)

| Suite | Comando | Resultado |
| --- | --- | --- |
| Vitest (16 archivos) | `npx vitest run` | **337/337 PASS** |
| Playwright E2E (6 specs) | `npx playwright test` | **6/6 PASS** (2ª corrida; ver nota flaky) |
| TypeScript | `npx tsc --noEmit` | 0 errores |
| Build producción | `npm run build` | OK; rutas `/` y `/auth/callback` presentes |
| Contraste AA | `npm run contrast` | **9/9 PASS** |

Playwright: F01 (sesión), F01-offline (serie sin conexión → sync),
F02 (nutrición), F07 (coaching), T14-cierre (raíz → `/entreno`,
callback sin código → `?auth=error`). Nota: en la 1ª corrida tras el
fix de CSP falló F01-offline una vez; pasó solo (11.3 s) y en la
repetición completa (6/6). Flaky de arranque en frío del dev server,
no de la app: queda registrado en `bugs.md` (S4).

## Edge cases del recon, ejecutados

| Caso | Dónde se cubre | Resultado |
| --- | --- | --- |
| Sesión pausada | `tests/sessions.test.ts` (pausar/reanudar; segunda sesión activa → 409) + F01 E2E (timer) | PASS |
| Peso 0 / reps 0 | `tests/sets.test.ts` (peso 0 y reps 0 → 400) | PASS |
| Día sin registros | `tests/nutrition.test.ts` (día vacío = empty, no cero) | PASS |
| CSV con fecha rota | `tests/import-export.test.ts` (fecha rota → unmatched, no rompe la importación) | PASS |
| Reimportar no duplica | `tests/import-export.test.ts` (mismo `client_id` no duplica) | PASS |
| 100 lb = 45.36 kg | `tests/import-export.test.ts` | PASS |
| Brzycki 100 kg × 5 = 112.5 kg; 12 reps → null | `tests/prs.test.ts` | PASS |
| Calentamiento no crea PR | `tests/prs.test.ts` + fix (c) T14 (`is_pr` sincronizado) | PASS |
| Media 7 días excluye días sin pesaje | `tests/weight.test.ts` | PASS |
| Conflicto con valor vacío nunca sobrescribe | `tests/sync.test.ts` | PASS |
| Tercero → 403 (coach/mensajería) | `tests/coach.test.ts`, `tests/messaging.test.ts` | PASS |
| Check-in vencido = missed | `tests/checkins.test.ts` | PASS |
| Discos 100 kg → [25, 20, 5] | `tests/calculators.test.ts` | PASS |
| TDEE Manuel 3,195.4 kcal | `tests/calculators.test.ts` | PASS |

## Casos NO cubiertos en v1 (huecos conocidos, van a v1.5)

- Empezar sesión estando offline (T8): la sesión debe existir en el servidor.
- Responder check-ins por el cliente: solo API, sin UI propia (T11).
- Crear plantilla: solo API, sin formulario UI (T2).
- Añadir ejercicio fuera de la plantilla durante la sesión (T3).
- Agua/sueño/vídeo: solo capa de datos, sin UI (T12).
- Login: solo API (magic link), sin UI de login.
- Cardio e historial/calendario: sin ruta ni UI (musts en `no`, ver `parity.md`).
