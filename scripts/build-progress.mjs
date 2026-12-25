#!/usr/bin/env node
/**
 * Hace data/ritmo.json con las competencias de OpenPowerlifting (dominio público): de cada 100
 * competidores, cuántos subieron su mejor marca al menos tanto al cabo de unas semanas, según su
 * nivel. Solo guarda porcentajes, ningún nombre.
 *
 *   curl -O https://openpowerlifting.gitlab.io/opl-csv/files/openipf-latest.zip
 *   unzip -p openipf-latest.zip '*.csv' | node scripts/build-progress.mjs <fecha de la revisión>
 */
import { writeFileSync } from 'node:fs';
import { createInterface } from 'node:readline';

const revision = process.argv[2];
if (!/^\d{4}-\d{2}-\d{2}$/.test(revision ?? '')) throw new Error('Falta la fecha de la revisión: AAAA-MM-DD');

const LIFTS = { squat: 'Squat', bench: 'Bench', deadlift: 'Deadlift' };
/** Semanas entre una competencia y la siguiente: dónde empieza cada tramo. El último solo cierra. */
const WEEKS = [6, 10, 14, 20, 28, 40, 56, 80, 112];
/** Lo que subió, en %. */
const GAINS = [0.5, 2.5, 5, 7.5, 10, 12.5, 15, 20, 25, 30, 40, 50];
const LEVELS = 5;
const DAY = 86_400_000;
/** Los mismos coeficientes que lib/stats/powerlifting.ts. */
const DOTS = {
  M: [[-307.75076, 24.0900756, -0.1918759221, 0.0007391293, -0.000001093], 210],
  F: [[-57.96288, 13.6175032, -0.1126655495, 0.0005158568, -0.0000010706], 150],
};
function dots(kg, bodyweight, sex) {
  const [c, max] = DOTS[sex];
  const bw = Math.min(max, Math.max(40, bodyweight));
  return (kg * 500) / c.reduce((sum, k, i) => sum + k * bw ** i, 0);
}

const lines = createInterface({ input: process.stdin, crlfDelay: Infinity });
let column = null;
/** Persona → sus competencias. */
const people = new Map();
for await (const line of lines) {
  const cells = line.split(',');
  if (!column) {
    column = Object.fromEntries(cells.map((name, i) => [name, i]));
    continue;
  }
  const at = (name) => cells[column[name]];
  if (at('Event') !== 'SBD' || at('Equipment') !== 'Raw' || at('Date') < '2014') continue;
  if (!DOTS[at('Sex')] || !Number(at('BodyweightKg'))) continue;
  const key = `${at('Name')}|${at('Sex')}`;
  if (!people.has(key)) people.set(key, []);
  people.get(key).push({
    at: Date.parse(at('Date')),
    bodyweight: Number(at('BodyweightKg')),
    sex: at('Sex'),
    best: Object.values(LIFTS).map((lift) => Math.max(0, Number(at(`Best3${lift}Kg`)) || 0)),
  });
}

/** Por levantamiento: nivel de partida, tramo de semanas y cuánto subió. */
const rises = Object.keys(LIFTS).map(() => []);
const seen = new Set();
for (const [key, meets] of people) {
  meets.sort((a, b) => a.at - b.at);
  meets.forEach((meet, i) => {
    rises.forEach((list, lift) => {
      // De dónde parte: lo mejor de su último año.
      const from = Math.max(...meets.slice(0, i + 1).filter(({ at }) => meet.at - at <= 365 * DAY).map(({ best }) => best[lift]));
      if (!from) return;
      for (let w = 0; w < WEEKS.length - 1; w += 1) {
        const later = meets.slice(i + 1).filter(
          ({ at, best }) => best[lift] && at - meet.at >= WEEKS[w] * 7 * DAY && at - meet.at < WEEKS[w + 1] * 7 * DAY,
        );
        if (!later.length) continue;
        const top = later.reduce((a, b) => (b.best[lift] > a.best[lift] ? b : a));
        list.push([dots(from, meet.bodyweight, meet.sex), w, (top.best[lift] / from - 1) * 100, (top.at - meet.at) / (7 * DAY)]);
        seen.add(key);
      }
    });
  });
}

const middle = (values) => values.sort((a, b) => a - b)[Math.floor(values.length / 2)];
const out = { revision, people: seen.size, gains: GAINS };
Object.keys(LIFTS).forEach((lift, l) => {
  const levels = rises[l].map(([level]) => level).sort((a, b) => a - b);
  const cuts = Array.from({ length: LEVELS - 1 }, (_, i) => levels[Math.floor((levels.length * (i + 1)) / LEVELS)]);
  const levelOf = (value) => cuts.filter((cut) => value >= cut).length;
  out[lift] = {
    /** El nivel de en medio de cada quinta parte, en puntos DOTS de ese levantamiento. */
    levels: Array.from({ length: LEVELS }, (_, k) => Math.round(levels[Math.floor((levels.length * (k + 0.5)) / LEVELS)])),
    weeks: WEEKS.slice(0, -1).map((_, w) => Math.round(middle(rises[l].filter((r) => r[1] === w).map((r) => r[3])) * 10) / 10),
    /** [nivel][semanas][cuánto subió] → % que subió al menos eso. */
    chance: Array.from({ length: LEVELS }, (_, k) =>
      WEEKS.slice(0, -1).map((__, w) => {
        const group = rises[l].filter((r) => r[1] === w && levelOf(r[0]) === k);
        if (group.length < 1000) throw new Error(`Muy pocos casos: ${lift}, nivel ${k}, tramo ${w}`);
        return GAINS.map((gain) => Math.round((group.filter((r) => r[2] >= gain - 1e-9).length / group.length) * 100));
      }),
    ),
  };
});
writeFileSync(
  new URL('../data/ritmo.json', import.meta.url),
  `${JSON.stringify(out).replaceAll('},"', '},\n"').replaceAll('"chance":[', '"chance":[\n').replaceAll(']],[[', ']],\n[[')}\n`,
);
console.log(`${seen.size} personas; ${rises.map((list) => list.length).join(', ')} comparaciones`);
