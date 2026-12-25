/** Las fuentes de docs/evidencia-competencia.md, y por qué se propone cada cosa. */
import { ENTRIES } from './attempts';

interface Source {
  cite: string;
  title: string;
  level: 'A' | 'B' | 'C';
  url?: string;
  doi?: string;
}

export const MEET_EVIDENCE: Record<string, Source> = {
  openpowerlifting: {
    cite: `OpenPowerlifting, 2026: cálculo propio con ${ENTRIES} participaciones`,
    title: 'This page uses data from the OpenPowerlifting project',
    level: 'C',
    url: 'https://www.openpowerlifting.org',
  },
  ipf: {
    cite: 'International Powerlifting Federation, 2026',
    title: 'Technical Rules Book',
    level: 'A',
    url: 'https://www.powerlifting.sport/rules/codes/info/technical-rules',
  },
  'darragh-2026': {
    cite: 'Darragh et al., 2026',
    title: 'Predicting a Successful Attempt in Raw Powerlifting. A Nonlinear Mixed Logistic Regression Analysis',
    level: 'C',
    doi: '10.1519/JSC.0000000000005276',
  },
  'howells-2022': {
    cite: 'Howells et al., 2022',
    title: 'Impacts of squat attempt weight selection and success on powerlifting performance',
    level: 'C',
    doi: '10.23736/S0022-4707.21.12140-1',
  },
  'fradkin-2010': {
    cite: 'Fradkin et al., 2010',
    title: 'Effects of warming-up on physical performance: a systematic review with meta-analysis',
    level: 'A',
    doi: '10.1519/JSC.0b013e3181c643a0',
  },
  'barroso-2013': {
    cite: 'Barroso et al., 2013',
    title: 'The effects of different intensities and durations of the general warm-up on leg press 1RM',
    level: 'B',
    doi: '10.1519/JSC.0b013e3182606cd9',
  },
};

export const PLAN_REASONS = [
  {
    title: 'Abre con algo que casi nunca falles',
    text: 'Entre 88 y 94 % de tu mejor marca salió válido 93 a 97 de cada 100 veces. Más arriba sube el riesgo de tres nulos, que te dejan sin total.',
    evidence: ['openpowerlifting', 'howells-2022'],
  },
  {
    title: 'El tercero se decide ese día',
    text: 'Salió válido casi igual con 98 % que con 107 % de la marca: quien sube más es porque ese día viene mejor. Por eso la app te lo propone según cómo sientas el segundo.',
    evidence: ['openpowerlifting', 'darragh-2026'],
  },
];

export const WARM_REASONS = [
  {
    title: 'Empieza suave, 15 minutos',
    text: 'Caminar o pedalear suave antes subió el máximo 3 % en un ensayo; hacerlo más fuerte lo bajó 4 %.',
    evidence: ['barroso-2013', 'fradkin-2010'],
  },
  {
    title: 'Las series y sus minutos',
    text: 'La última, cerca de 90 % de tu primer intento y 7 minutos antes. Cuenta 1 minuto por intento.',
    evidence: [],
  },
];
