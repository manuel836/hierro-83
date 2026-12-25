/**
 * En qué orden se cocina y cuánto tarda, con un par de manos, cuatro hornillas y dos charolas de
 * horno. Primero lo que más tarda solo, y mientras se cuece, lo demás. Puro.
 */

const BURNERS = 4;
const TRAYS = 2;

export interface Job {
  id: string;
  /** Manos para empezar; en sartén, todo. */
  hands: number;
  alone: number;
  /** Manos al terminar. */
  after: number;
  /** La olla ocupa una hornilla mientras se cuece sola; la sartén, mientras se atiende. */
  on: 'pot' | 'pan' | 'oven';
  /** Charolas que ocupa, si va al horno. */
  trays?: number;
}

export interface Placed extends Job {
  at: number;
  /** Minutos sin nada que hacer antes de poder empezarlo. */
  wait: number;
  /** Cuando ya no hay nada que hacerle. */
  end: number;
}

export function placeJobs(jobs: readonly Job[]): { placed: Placed[]; total: number; hands: number } {
  // Lo que tarda solo va primero; entre lo demás, lo largo antes.
  const queue = [...jobs].sort((a, b) => b.alone + b.after - (a.alone + a.after) || b.hands - a.hands || a.id.localeCompare(b.id));
  const placed: Placed[] = [];
  /** Hasta qué hora está ocupada cada olla y cada charola. */
  let pots: number[] = [];
  let trays: number[] = [];
  /** Lo que se está cociendo y al final pide manos. */
  const waiting: Placed[] = [];
  /** A qué hora quedan libres las manos. */
  let free = 0;
  let wait = 0;

  while (queue.length || waiting.length) {
    pots = pots.filter((end) => end > free);
    trays = trays.filter((end) => end > free);
    waiting.sort((a, b) => a.end - b.end);
    if (waiting.length && waiting[0].end <= free) {
      const done = waiting.shift()!;
      free += done.after;
      done.end = free;
      continue;
    }
    // Mientras quede algo de sartén se le guarda su hornilla; con las demás ocupadas, se adelanta eso.
    const most = queue.some(({ on }) => on === 'pan') ? BURNERS - 1 : BURNERS;
    const next = queue.findIndex((job) =>
      job.on === 'pot' ? pots.length < most : job.on === 'oven' ? trays.length + (job.trays ?? 1) <= TRAYS : true,
    );
    if (next < 0) {
      // Nada que hacer: se espera a lo primero que salga de la lumbre o del horno.
      const out = Math.min(...pots, ...trays, ...waiting.map(({ end }) => end));
      if (queue.length) wait += out - free;
      free = out;
      continue;
    }
    const [job] = queue.splice(next, 1);
    const one: Placed = { ...job, at: free, wait, end: free + job.hands + job.alone };
    wait = 0;
    placed.push(one);
    free += job.hands;
    if (job.on === 'pot') pots.push(one.end);
    if (job.on === 'oven') trays.push(...Array.from({ length: job.trays ?? 1 }, () => one.end));
    if (job.after) waiting.push(one);
  }
  return {
    placed,
    total: Math.max(0, ...placed.map(({ end }) => end)),
    hands: jobs.reduce((sum, { hands, after }) => sum + hands + after, 0),
  };
}
