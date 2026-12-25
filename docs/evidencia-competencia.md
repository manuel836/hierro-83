# Evidencia del día de competencia

De dónde sale cada número de `lib/meet/`. Revisado el 25 dic 2026. «Práctico» marca lo que ningún estudio fija.

**Niveles.** A: metaanálisis, revisión sistemática o reglamento oficial. B: ensayo aleatorizado. C: evidencia
limitada: datos observados u opinión de expertos.

## Los datos

OpenPowerlifting (dominio público, revisión del 18 dic 2026), federaciones de la IPF, tres levantamientos sin equipo
desde 2015: 494,106 participaciones, hombres y mujeres juntos. Para comparar contra «su mejor marca» se usan las 241
mil que tienen otra competencia de la misma persona 2 a 12 meses antes. Los porcentajes están en
`data/intentos.json`; se rehacen con `scripts/build-attempts.mjs`. Quien se fue tras tres nulos sí cuenta: sin él, todo
se ve más fácil. Nivel C: dicen qué pasó, no qué va a pasar. Cada
quien eligió su peso sabiendo cómo venía ese día.

## Los tres intentos

- **Primero:** entre 88 y 94 % de su mejor marca salió válido 93 % en sentadilla, 95 a 96 % en banca y 96 a 97 %
  en peso muerto. Con 100 a 102 % bajó a 89, 92 y 94 %, y los tres nulos pasaron de cerca de 0.3 % a entre 0.9 y 1.3 %. En otra
  muestra de 10,672 participaciones, la gente abrió con 92 % de lo que acabó levantando (Howells et al. 2022, doi
  10.23736/S0022-4707.21.12140-1, C).
- **Segundo y tercero:** quien acertó los tres hizo el segundo con 96 % del tercero, y abrió con 90 % (medianas).
- **Tercero:** salió válido 65, 54 y 57 % con 98 a 100 % de la marca, y 66, 50 y 56 % con 104 a 107 %. Casi no cambia:
  quien sube más es porque ese día viene mejor.
- **Regla:** seguro, 88, 94 y 98.5 %; normal, 91, 96.5 y 101 %; arriesgado, 93, 98.5 y 103.5 %. Las tres abren donde casi
  nunca se falla. Qué tanto separarlas es práctico.
- **Qué marca usar:** la de una competencia, o una hecha con sus reglas. La estimada por repeticiones es más incierta.

## Qué pedir después

- **Válido:** los saltos que más salieron fueron de 5 a 9 % al segundo (87 % en sentadilla, 83 en banca, 90 en peso
  muerto) y de 3 a 8 % al tercero; en banca, hasta 5 %. Los muy chicos salen menos porque los pide quien ya venía al
  límite. Darragh et al. 2026 (doi 10.1519/JSC.0000000000005276, C; 93,333 personas) llega a lo mismo en kilos: hasta 20
  en sentadilla y peso muerto, menos de 10 en banca, y siempre menos aciertos en el tercero.
- **Saltos de 10 a 15 %:** casi no fallaron más al segundo (85, 80 y 91 %) ni al tercero (68, 42 y 66 %), salvo en banca. Con
  más de 15 % hay muy pocos: la app no da porcentaje.
- **Regla:** como esperaba, el salto de su plan; si le sobró, 2.5 kg más que su plan o hasta 8 % al segundo (banca 7) y 6 %
  al tercero (banca 5); al límite, 3 % al segundo y 2.5 kg al tercero. Nunca más de 15 %, o de 5 kg con pesos ligeros.
- **Tras fallar el primero:** repetirlo salió 72, 71 y 72 %; acabaron con tres nulos 11, 14 y 11 %.
- **Tras fallar el segundo:** repetirlo en el tercero salió 53, 36 y 35 %. Con dos nulos, el tercero salió 61, 45 y 46 %.
- **Si el calentamiento va pesado,** abrir con 3 % menos: práctico.

## Reglamento

Technical Rules Book de la IPF, vigente desde el 1 mar 2026 (A):

- Múltiplos de 2.5 kg y al menos 2.5 kg más tras uno válido, salvo récords. La barra nunca baja en una ronda.
- Un minuto desde las luces para pedir el siguiente. Si no se pide: 2.5 kg más, o el mismo si fue nulo.
- El primero se cambia una vez, hasta 3 minutos antes de la primera ronda. Si no es del primer grupo, antes de los 3
  últimos intentos del grupo anterior. Con más de tres antes, eso pasa sin terminar de calentar: la app pone el límite
  a su hora entre las series. El tercero de peso muerto, hasta dos veces mientras no lo llamen.
- Entre levantamientos, 20 minutos con un grupo y 10 con más. Con menos de seis en el grupo se agrega hasta 3 minutos
  por ronda.
- Tres nulos en un levantamiento dejan sin total.

Otras federaciones cambian algunas: la app pide confirmarlas.

## Calentamiento y horas

- Calentar mejora el rendimiento en 79 % de lo medido (Fradkin et al. 2010, doi 10.1519/JSC.0b013e3181c643a0, A).
- Antes de un máximo en prensa, 15 minutos suaves dieron 3 % más; 15 moderados, 4 % menos; 5 minutos, nada (Barroso et
  al. 2013, doi 10.1519/JSC.0b013e3182606cd9, B).
- **Práctico:** las series (porcentajes del primer intento), terminar 7 minutos antes con cerca de 90 % y contar 1 minuto
  por intento. Si anota uno 5 minutos o más fuera de hora, la app pregunta si van así antes de mover las que faltan:
  quizá lo apuntó después, y moverlas lo haría llegar tarde.

## Qué no hace

- No dice qué intento gana el lugar: no conoce a los demás.
- No promete un porcentaje de éxito propio: son los de otros.
