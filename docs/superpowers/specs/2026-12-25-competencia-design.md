# Día de competencia (mejora 3)

Lo prometido: «tres intentos, calentamiento por hora y qué hacer si falla uno. La rutina prepara para la fecha
y ahí termina». Autorizada el 25 dic 2026.

## Qué se encontró, y qué se decidió con eso

Fuentes: reglamento técnico de la IPF 2026; OpenPowerlifting (dominio público, revisión del 18 dic 2026), 494 mil
participaciones de tres levantamientos sin equipo desde 2015, y 241 mil de ellas con una competencia de la misma
persona 2 a 12 meses antes; PubMed.

| Hallazgo | Decisión |
| --- | --- |
| Abrir entre 88 y 94 % de la marca anterior sale válido 93 % (sentadilla), 96 % (banca) y 97 % (peso muerto). Desde 96 % baja, y quedarse con tres nulos pasa de 0.3 % a 1 % o más | El primer intento va en 88, 91 o 93 % según qué tanto quiera arriesgar |
| Quien acierta los tres abre en 90 % y hace el segundo en 96 % del tercero (mediana) | Normal: 91, 96.5 y 101 % |
| El tercero sale casi igual con 98 % que con 107 % de la marca: quien sube más es porque ese día viene mejor | El tercero no se decide antes: se propone al sentir el segundo |
| Al subir, lo que más sale son saltos de 5 a 9 % al segundo y 3 a 8 % al tercero; en banca, hasta 5 %. Darragh 2026, con otra parte de los mismos datos, dice lo mismo en kilos | Topes del salto según cómo salió |
| Tras fallar el primero, repetir sale 72 %; entre 11 y 14 % acaba con tres nulos | Repetir, y decirlo |
| Tras fallar el segundo, repetir en el tercero sale 53 % en sentadilla, 36 % en banca y 35 % en peso muerto | Repetir, diciendo cuánto sale: ya hay total y decide la persona |
| Reglas: no se puede bajar; mínimo 2.5 kg más tras uno válido; un minuto para pedirlo, o ponen 2.5 kg más (el mismo, si fue nulo) | La app nunca propone algo que el juez no acepte, y cuenta el minuto |
| Calentar 15 min suave antes subió el máximo 3 %; 15 min moderado lo bajó 4 % (Barroso 2013, ensayo en prensa) | Empieza con 15 min suaves. Las series y sus minutos son criterio práctico, y se dice |

Lo que no se sabe: son datos de lo que la gente eligió, no un experimento. Dicen qué pasó, no qué le va a pasar.

## Cómo funciona

Una pantalla, `/entreno/competencia`, que abre sin señal. Todo vive en el teléfono hasta guardar el resultado.

1. **Antes.** Fecha (la de su rutina, si tiene), su mejor marca con reglas de competencia en cada levantamiento y
   qué tanto quiere arriesgar. Salen los nueve intentos, cada uno editable, con cuántos de cada 10 así salieron
   válidos. El que deje vacío no lo compite.
2. **Horario.** A qué hora empieza la sentadilla, cuántos levantadores y grupos hay, y cuántos van antes. Salen la
   hora de cada intento y la de cada serie de calentamiento, con 1 minuto por intento y el descanso del reglamento
   entre levantamientos (20 min con un grupo, 10 con más).
3. **El día.** Calentamiento con hora, y entre las series, a la suya, el límite para cambiar la apertura (3 minutos
   antes de que empiece su grupo). Tras cada intento: válido o nulo, cómo salió, y qué pedir con el minuto corriendo.
   Si anota uno 5 minutos o más fuera de hora, pregunta si van así; las horas nunca se mueven solas.
4. **Al final.** Total y mejores marcas. Se guardan en su historial como un entreno llamado «Competencia»: cada
   intento válido es una serie de una repetición, así que las marcas personales se actualizan solas; los nulos
   quedan en las notas. No cuentan como «la vez anterior», porque son máximos. Si no se sabe si jala convencional o
   sumo, pregunta: son dos ejercicios.

Se llega desde Entreno y, si faltan 14 días o menos, desde Hoy.

## Qué pide después de cada intento

| Cómo salió | Propone |
| --- | --- |
| Válido, como esperaba | El salto de su plan |
| Válido, le sobró | 2.5 kg más que su plan, o hasta 8 % (banca 7 %) al segundo y 6 % (banca 5 %) al tercero |
| Válido, al límite | 3 % al segundo; 2.5 kg al tercero |
| Nulo | El mismo peso. No se puede bajar |

Nunca más de 15 % (o 5 kg, con pesos ligeros), siempre múltiplos de 2.5 kg.

## Dónde vive

- `lib/meet/`: `attempts.ts` (el plan), `next.ts` (qué pedir), `clock.ts` (horas y calentamiento), `day.ts` (en qué
  va, deshacer), `phone.ts` (lo guardado en el teléfono), `save.ts` (pasa al historial). Puro, menos `phone.ts`.
- `data/intentos.json`, hecho por `scripts/build-attempts.mjs`: solo porcentajes, ningún nombre.
- `components/meet/` y `app/(tabs)/entreno/competencia/page.tsx`. `public/sw.js` la guarda por adelantado.
- **Sin migración.** El entreno que se crea sin señal ahora también lleva sus notas (`workout_sessions.notes`, que ya
  existía); las de una competencia empiezan con «Competencia» y de ahí toma su nombre el historial.

## Lo que más puede fallar

- Pedir un peso ilegal: menor que el anterior, repetido tras uno válido o que no sea múltiplo de 2.5.
- Perder lo anotado si iOS cierra la app entre intentos.
- Un toque equivocado sin cómo corregirlo, con el minuto corriendo.
- Una hora mal calculada: llegar frío o calentar de más.
- Que el resultado no llegue al historial, o llegue dos veces.
