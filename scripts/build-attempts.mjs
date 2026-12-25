#!/usr/bin/env node
/**
 * Hace data/intentos.json con los intentos reales de OpenPowerlifting (dominio público): cuántos
 * salieron válidos según el peso, el salto y si el anterior fue nulo. Solo guarda porcentajes.
 *
 *   curl -O https://openpowerlifting.gitlab.io/opl-csv/files/openipf-latest.zip
 *   unzip -p openipf-latest.zip '*.csv' | node scripts/build-attempts.mjs <fecha de la revisión>
 */
import { writeFileSync } from 'node:fs';
import { createInterface } from 'node:readline';

const revision = process.argv[2];
if (!/^\d{4}-\d{2}-\d{2}$/.test(revision ?? '')) throw new Error('Falta la fecha de la revisión: AAAA-MM-DD');

const LIFTS = { squat: 'Squat', bench: 'Bench', deadlift: 'Deadlift' };
/** Dónde empieza cada tramo, en % de su mejor marca anterior y en % de salto. El último solo cierra. */
const OF_BEST = [80, 85, 88, 90, 92, 94, 96, 98, 100, 102, 104, 107, 110, 120];
const JUMPS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 15];
/** Con menos casos no se dice nada. */
const ENOUGH = 1000;
const DAY = 86_400_000;

const lines = createInterface({ input: process.stdin, crlfDelay: Infinity });
let column = null;
let odd = 0;
let entries = 0;
/** Persona → sus competencias. */
const people = new Map();
for await (const line of lines) {
  const cells = line.split(',');
  if (!column) {
    column = Object.fromEntries(cells.map((name, i) => [name, i]));
    continue;
  }
  if (cells.length !== Object.keys(column).length) {
    odd += 1;
    continue;
  }
  if (cells[column.Event] !== 'SBD' || cells[column.Equipment] !== 'Raw' || cells[column.Date] < '2014') continue;
  const attempts = Object.values(LIFTS).map((lift) =>
    [1, 2, 3].map((n) => Number(cells[column[`${lift}${n}Kg`]] || 0)),
  );
  // Sin los intentos uno por uno no sirve. Quien se fue tras tres nulos en uno, en ese sí cuenta.
  if (attempts.every(([first]) => !first)) continue;
  const name = cells[column.Name];
  if (!people.has(name)) people.set(name, []);
  people.get(name).push({ at: Date.parse(cells[column.Date]), recent: cells[column.Date] >= '2015', attempts });
}

const table = () => new Map();
const note = (map, key, good) => {
  const cell = map.get(key) ?? [0, 0];
  map.set(key, [cell[0] + 1, cell[1] + Number(good)]);
};
const tallies = Object.keys(LIFTS).map(() => ({
  ofBest: [table(), table(), table()],
  jump: [table(), table()],
  repeat: [table(), table()],
  bombed: table(),
  rescued: table(),
}));
const slot = (edges, value) => {
  const i = edges.findLastIndex((edge) => value >= edge - 1e-9);
  return i < 0 || i === edges.length - 1 ? null : edges[i];
};

for (const meets of people.values()) {
  meets.sort((a, b) => a.at - b.at);
  for (const meet of meets) {
    if (meet.recent) entries += 1;
    const before = meets.filter(({ at }) => meet.at - at >= 60 * DAY && meet.at - at <= 365 * DAY);
    meet.attempts.forEach((three, i) => {
      const tally = tallies[i];
      const best = Math.max(0, ...before.flatMap(({ attempts }) => attempts[i]));
      three.forEach((kg, n) => {
        const part = slot(OF_BEST, (Math.abs(kg) / best) * 100);
        if (kg && best && part !== null) note(tally.ofBest[n], part, kg > 0);
      });
      if (!meet.recent) return;
      for (const n of [1, 2]) {
        const [last, kg] = [three[n - 1], three[n]];
        if (!kg) continue;
        if (last < 0 && kg === last) note(tally.repeat[n - 1], 0, false);
        else if (last < 0 && kg === -last) note(tally.repeat[n - 1], 0, true);
        const part = last > 0 ? slot(JUMPS, (Math.abs(kg) / last - 1) * 100) : null;
        if (part !== null) note(tally.jump[n - 1], part, kg > 0);
      }
      if (three[0] < 0) note(tally.bombed, 0, three.every((kg) => kg < 0));
      if (three[0] < 0 && three[1] < 0 && three[2]) note(tally.rescued, 0, three[2] > 0);
    });
  }
}

const percent = ([all, good]) => Math.round((good / all) * 100);
const rows = (edges) => (map) => [
  ...[...map].filter(([, [all]]) => all >= ENOUGH).sort(([a], [b]) => a - b).map(([from, cell]) => [from, percent(cell)]),
  [edges.at(-1), null],
];
const out = Object.fromEntries(
  Object.keys(LIFTS).map((lift, i) => {
    const { ofBest, jump, repeat, bombed, rescued } = tallies[i];
    return [
      lift,
      {
        ofBest: ofBest.map(rows(OF_BEST)),
        jump: jump.map(rows(JUMPS)),
        repeat: repeat.map((map) => percent(map.get(0))),
        noTotal: percent(bombed.get(0)),
        rescue: percent(rescued.get(0)),
      },
    ];
  }),
);
writeFileSync(
  new URL('../data/intentos.json', import.meta.url),
  `${JSON.stringify({ revision, entries, ...out }).replaceAll('},"', '},\n"').replaceAll('],"', '],\n "')}\n`,
);
console.log(`${entries} participaciones; ${odd} renglones raros sin contar`);
