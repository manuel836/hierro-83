/**
 * Los documentos de evidencia en trozos con clave, para que cada respuesta diga
 * de qué estudio salió. `data/estudios.json` sale de `docs/evidencia-*.md` con
 * `scripts/build-ai-studies.mjs`. Puro.
 */
import entries from '../../data/estudios.json';
import { NUTRI_EVIDENCE } from '../nutriplan/evidence';
import { EVIDENCE } from '../planner/evidence';

export interface Study {
  /** «R4» de rutinas, «N12» de nutrición. */
  id: string;
  topic: string;
  text: string;
  /** Enlaces de los estudios que lo apoyan; vacío = criterio práctico de la app. */
  refs: string[];
}

export interface Source {
  cite: string;
  title: string;
  url: string;
  level: 'A' | 'B' | 'C';
}

/** Citados solo en el documento: ninguna regla del plan los usa. */
const EXTRA: Source[] = [
  {
    cite: 'Petré et al., 2021',
    title:
      'Development of Maximal Dynamic Strength During Concurrent Resistance and Endurance Training in Untrained, Moderately Trained, and Trained Individuals: A Systematic Review and Meta-analysis',
    url: 'https://doi.org/10.1007/s40279-021-01426-9',
    level: 'A',
  },
  {
    cite: 'Careau et al., 2021',
    title: 'Energy compensation and adiposity in humans',
    url: 'https://doi.org/10.1016/j.cub.2021.08.016',
    level: 'C',
  },
  {
    cite: 'Zhu et al., 2019',
    title:
      'Effects of sleep restriction on metabolism-related parameters in healthy adults: A comprehensive review and meta-analysis of randomized controlled trials',
    url: 'https://doi.org/10.1016/j.smrv.2019.02.002',
    level: 'A',
  },
  {
    cite: 'Savoie et al., 2015',
    title:
      'Effect of Hypohydration on Muscle Endurance, Strength, Anaerobic Power and Capacity and Vertical Jumping Ability: A Meta-Analysis',
    url: 'https://doi.org/10.1007/s40279-015-0349-0',
    level: 'A',
  },
  {
    cite: 'Plotkin et al., 2022',
    title:
      'Progressive overload without progressing load? The effects of load or repetition progression on muscular adaptations',
    url: 'https://doi.org/10.7717/peerj.14142',
    level: 'B',
  },
  {
    cite: 'Varović et al., 2025',
    title:
      'Does Muscle Length Influence Regional Hypertrophy? A Systematic Review and Meta-Analysis',
    url: 'https://doi.org/10.1055/a-2615-4935',
    level: 'A',
  },
  {
    cite: 'Shonkoff et al., 2023',
    title:
      'AI-based digital image dietary assessment methods compared to humans and ground truth: a systematic review',
    url: 'https://doi.org/10.1080/07853890.2023.2273497',
    level: 'A',
  },
  {
    cite: 'O’Hara et al., 2025',
    title: 'An Evaluation of ChatGPT for Nutrient Content Estimation from Meal Photographs',
    url: 'https://doi.org/10.3390/nu17040607',
    level: 'C',
  },
  {
    cite: 'Yan et al., 2025',
    title:
      'DietAI24 as a framework for comprehensive nutrition estimation using multimodal large language models',
    url: 'https://doi.org/10.1038/s43856-025-01159-0',
    level: 'C',
  },
  {
    cite: 'Whitton et al., 2022',
    title:
      'A Systematic Review Examining Contributors to Misestimation of Food and Beverage Intake Based on Short-Term Self-Report Dietary Assessment Instruments Administered to Adults',
    url: 'https://doi.org/10.1093/advances/nmac085',
    level: 'A',
  },
  {
    cite: 'Yamada et al., 2022',
    title: 'Variation in human water turnover associated with environmental and lifestyle factors',
    url: 'https://doi.org/10.1126/science.abm8668',
    level: 'A',
  },
  {
    cite: 'Barnes et al., 2019',
    title:
      'Normative data for sweating rate, sweat sodium concentration, and sweat sodium loss in athletes: An update and analysis by sport',
    url: 'https://doi.org/10.1080/02640414.2019.1633159',
    level: 'A',
  },
  {
    cite: 'Killer et al., 2014',
    title:
      'No Evidence of Dehydration with Moderate Daily Coffee Intake: A Counterbalanced Cross-Over Study in a Free-Living Population',
    url: 'https://doi.org/10.1371/journal.pone.0084154',
    level: 'B',
  },
  {
    cite: 'ACSM, 2007',
    title: 'American College of Sports Medicine position stand. Exercise and fluid replacement',
    url: 'https://doi.org/10.1249/mss.0b013e31802ca597',
    level: 'A',
  },
];

/** Por enlace, porque dos estudios pueden compartir autor y año. */
export const SOURCES: ReadonlyMap<string, Source> = new Map(
  [
    ...Object.values(EVIDENCE).map(
      ({ cite, title, doi, level }): Source => ({ cite, title, url: `https://doi.org/${doi}`, level }),
    ),
    ...Object.values(NUTRI_EVIDENCE).map(
      ({ cite, title, url, level }): Source => ({ cite, title, url, level }),
    ),
    ...EXTRA,
  ].map((source) => [source.url, source]),
);

export const STUDIES: readonly Study[] = entries;

/** Detalles de cómo se cargan los alimentos: no ayudan a contestar. */
const SKIP = new Set(['Alimentos']);

const clean = (text: string) =>
  text
    .replace(/https?:\/\/[^\s)]+/g, '')
    // Un DOI puede llevar paréntesis dentro: 10.1016/S0140-6736(18)30225-6.
    .replace(/doi 10\.\d{4,9}\/(?:[^\s(),;]|\([^\s()]*\))+|PMID \d+/g, '')
    .replace(/[*`]/g, '')
    .replace(/\s+/g, ' ')
    .replace(/\(\s*[,;:]\s*/g, '(')
    .replace(/\s*\(\s*\)/g, '')
    .replace(/ ([,.;:)])/g, '$1')
    .replace(/,(?:\s*,)+/g, ',')
    .replace(/,(?=[;)])/g, '')
    .trim();

const doiOf = ({ url }: Source) => url.replace('https://doi.org/', '').toLowerCase();
const surnameOf = ({ cite }: Source) => cite.split(/ et al| y |,/)[0].split(' ').at(-1)!;
const yearOf = ({ cite }: Source) => /\d{4}/.exec(cite)?.[0] ?? '';

/** Por su DOI; si el trozo no trae ninguno, por el apellido: «Pelland, tabla 4». */
function refsOf(raw: string): string[] {
  const text = raw.toLowerCase();
  const all = [...SOURCES.values()];
  const byDoi = all.filter((source) =>
    source.url.includes('pubmed')
      ? text.includes(source.url.split('/').filter(Boolean).at(-1)!)
      : text.includes(doiOf(source)),
  );
  const found = byDoi.length
    ? byDoi
    : all.filter((source) => {
        const name = surnameOf(source);
        const alone = all.filter((other) => surnameOf(other) === name).length === 1;
        return name.length > 3 && raw.includes(name) && (alone || raw.includes(yearOf(source)));
      });
  return found.map((source) => source.url);
}

const HAS_STUDY = /doi 10\.|PMID \d/;

/** Una viñeta con varios estudios, en un trozo por estudio y con su mismo título. */
function split(raw: string): string[] {
  const title = /^\*\*(.+?)\*\*/.exec(raw)?.[1].replace(/[.:]$/, '');
  // No se corta en las iniciales: «E. Nunes et al.».
  const sentences = raw.split(/(?<!\b[A-ZÁÉÍÓÚ]\.)(?<=[.;])\s+(?=[A-ZÁÉÍÓÚÑ«])/);
  const parts: string[] = [];
  for (const sentence of sentences) {
    const last = parts.length - 1;
    if (last < 0 || (HAS_STUDY.test(sentence) && HAS_STUDY.test(parts[last]))) parts.push(sentence);
    else parts[last] += ` ${sentence}`;
  }
  return parts.map((part, i) => (i > 0 && title ? `${title}. ${part}` : part));
}

/** Un documento de evidencia en trozos. */
export function parseStudies(markdown: string, prefix: string): Study[] {
  const blocks: { topic: string; raw: string }[] = [];
  let topic = '';
  let open = false;
  for (const line of markdown.split('\n')) {
    if (line.startsWith('#')) {
      topic = line.startsWith('## ') ? line.slice(3).trim() : '';
      open = false;
    } else if (!line.trim()) {
      open = false;
    } else if (topic && !SKIP.has(topic)) {
      if (line.startsWith('- ') || !open) blocks.push({ topic, raw: line.replace(/^- /, '') });
      else blocks[blocks.length - 1].raw += ` ${line.trim()}`;
      open = true;
    }
  }
  return blocks
    .flatMap(({ topic: about, raw }) => split(raw).map((part) => ({ about, part })))
    .map(({ about, part }, i) => ({
      id: `${prefix}${i + 1}`,
      topic: about,
      text: clean(part),
      refs: refsOf(part),
    }));
}

/** Los dos documentos, listos para guardar. */
export const buildStudies = (rutinas: string, nutricion: string): Study[] => [
  ...parseStudies(rutinas, 'R'),
  ...parseStudies(nutricion, 'N'),
];
