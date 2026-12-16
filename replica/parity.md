# Paridad — Hierro 83 v1 vs Tracked (T14, 14 dic 2026)

Método: `replica-diff` (`parity.py`): ponderación must 3, should 2,
could 1; `partial` vale la mitad; `skip` excluido. `parity.py` falla
con `AttributeError` por las comas sin comillas en las notas del CSV
(preexistente, también con el CSV original); la puntuación se calculó
con un parser propio de las 5 primeras columnas y quedó fijada en
`tests/parity.test.ts` (5 tests PASS).

## Puntuación

| Grupo | Puntos | Total | % |
| --- | --- | --- | --- |
| Must (19 filas) | 46.5 | 57 | 81.6% |
| Should (16 filas) | 12.0 | 32 | 37.5% |
| Could (12 filas) | 0.5 | 12 | 4.2% |
| **Total ponderado** | **59.0** | **101** | **58.4%** |

Must: 14 yes, 3 partial, 2 no. Should: ver `features.csv`.
Could: 1 partial (filtro por equipo Infinity Gym), resto no.

## Musts que faltan (en orden de build)

1. **Registro de cardio** (`no`) — solo existe la tabla
   `cardio_logs` y su export/borrado; sin ruta ni UI. Siguiente
   build: ruta `/api/cardio` + UI en la sesión / página de entreno.
2. **Historial de sesiones y calendario** (`no`) — sin página de
   historial ni calendario (registrado/planificado/perdido).
   Siguiente build: página `/historial` con calendario y filtros.
3. **Offline-first** (`partial`) — sync de series offline OK, pero
   empezar sesión estando offline no está cubierto (la sesión debe
   existir en el servidor).
4. **Cuenta / login / ajustes** (`partial`) — API de magic link OK
   (callback corregido en T14), pero sin UI de login.
5. **Check-ins** (`partial`) — coach los crea y el cliente los ve,
   pero el cliente responde solo por API, sin UI propia.

## Shoulds que faltan (resumen)

- Página Hoy S09 (sin ella, agua/sueño/vídeo solo existen en capa
  de datos, T12), análisis muscular, cambio rápido de peso,
  encuestas UI, recetas, pasos, social, directorio de gimnasios.
- Programas periodizados F04: decisión de Manuel, **v1.5, no v1**.

## Veredicto

**No shippable como clon completo** según las reglas de
`replica-diff`: 2 musts en `no` y 3 en `partial`. v1 se cierra con
huecos conocidos y documentados, no fingiendo paridad.

Lo que sí está completo y verificado: el loop central — registrar
cada serie (peso × reps × RIR) y cada comida, ver si vas en verde
frente a objetivos y si superaste tu última sesión; PRs/1RM Brzycki
con `is_pr` mantenido; offline-first con sync sin duplicar;
importar Strong + exportar/eliminar con anonimización; panel coach
con revisión, check-ins y mensajería; objetivos y diario de
nutrición con los números exactos de Manuel (2600/200/270/80,
descanso 2335/200/215/75, 90→83 kg, TDEE 3,195.4 kcal).

## Pendientes v1.5 (en orden)

1. Cardio + historial/calendario (los 2 musts en `no`).
2. Programas periodizados F04 (decisión de Manuel).
3. Página Hoy S09 + UI agua/sueño/vídeo.
4. UI de login + respuesta a check-ins por el cliente + formulario
   de creación de plantillas.
5. Empezar sesión offline; hábitos/creatina con sync (tabla de
   hábitos); CSP con nonces; rate limiting; Supabase real; repo git.
