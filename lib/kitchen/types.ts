import type { SlotId } from '../nutriplan/types';

/** Con qué cuenta su cocina: cambia los tiempos. */
export interface Gear {
  pressure: boolean;
  oven: boolean;
}

export interface Portion {
  slug: string;
  name: string;
  /** Ya cocido, como se come. */
  grams: number;
  /** «1/2 taza», «180 g». */
  measure: string;
}

export type Store =
  /** Se come recién hecho. */
  | 'now'
  | 'fridge'
  | 'freezer'
  /** Del repaso de media semana: congelado no aguanta. */
  | 'midweek';

export interface Box {
  id: string;
  /** Cuándo se come; en uno para compartir, desde cuándo. */
  date: string;
  /** Hasta cuándo, en uno para compartir. */
  until: string;
  /** null: para compartir entre varias comidas. */
  meal: { slot: SlotId; label: string; title: string } | null;
  /** Lo cocido que lleva desde el principio. */
  foods: Portion[];
  /** Lo que se cuece a media semana y se agrega al servir. */
  later: Portion[];
  /** Lo que se agrega al servir. */
  fresh: Portion[];
  store: Store;
}

export interface Step {
  /** El alimento. */
  id: string;
  name: string;
  /** Lo que se pone a cocer: «850 g de frijol negro». */
  raw: string;
  /** Lo que sale: «12 3/4 tazas». */
  yields: string;
  how: string;
  /** Temperatura al centro, en las carnes. */
  centre: number | null;
  /** En qué minuto se empieza, contando desde el primero. */
  at: number;
  /** Cuánto hay que esperar para empezarlo, porque no cabe otra olla. */
  wait: number;
  /** Minutos con las manos ocupadas. */
  hands: number;
  /** Minutos que se cuece solo, con todas sus rondas. */
  alone: number;
  /** Veces que entra al horno, si no cabe de una. */
  rounds: number;
}

export interface Fish {
  slug: string;
  name: string;
  /** Lo que pesa cruda cada porción, «350 g», y para cuándo es. */
  portions: { date: string; amount: string; store: 'fridge' | 'freezer' }[];
  how: string;
}

export interface Kitchen {
  /** El día en que se cocina, AAAA-MM-DD. */
  day: string;
  /** Lo que se remoja la noche anterior; `id`, el paso en que se cuece. */
  soak: { id: string; raw: string }[];
  steps: Step[];
  fish: Fish[];
  boxes: Box[];
  /** Un repaso corto, si algo no se puede congelar. */
  midweek: { date: string; steps: Step[] } | null;
  minutes: { total: number; hands: number };
}
