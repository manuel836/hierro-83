/** Reseñas para el cuestionario: metodologías y formas de repartir la semana. */
import type {
  EvidenceId,
  HypertrophyMethod,
  PowerliftingMethod,
  SplitPreference,
} from './types';

export const METHODS: Record<
  HypertrophyMethod | PowerliftingMethod,
  { name: string; pitch: string; bestFor: string; evidence: EvidenceId[] }
> = {
  balanced: {
    name: 'Equilibrada',
    pitch: 'Las series que mejor rinden y un esfuerzo que sube poco a poco. Es la recomendada.',
    bestFor: 'Casi cualquiera, y siempre para empezar.',
    evidence: ['pelland-2026', 'robinson-2024'],
  },
  'high-volume': {
    name: 'Alto volumen',
    pitch: 'Más series, dejando 2 o 3 repeticiones sin hacer. Se espera algo más de músculo a cambio de más tiempo, y cada serie extra rinde menos.',
    bestFor: 'Quien tiene tiempo, se recupera bien y disfruta entrenar mucho.',
    evidence: ['pelland-2026'],
  },
  'low-volume-hard': {
    name: 'Pocas series, muy duras',
    pitch: 'Pocas series llevadas casi al límite. Llegar al fallo no es obligatorio para crecer; aquí se elige por gusto y por tiempo.',
    bestFor: 'Sesiones cortas y quien sabe esforzarse con buena técnica.',
    evidence: ['pelland-2026', 'grgic-2022'],
  },
  'top-set-backoff': {
    name: 'Serie pesada y descargas',
    pitch: 'Una serie pesada y las siguientes con menos peso y más repeticiones. Es una forma de organizarte, no hay estudios de que sea mejor.',
    bestFor: 'Quien quiere ver subir sus pesos sin dejar el volumen.',
    evidence: [],
  },
  undulating: {
    name: 'Ondulada',
    pitch: 'En la misma semana hay día pesado, de volumen y de técnica. En personas entrenadas da algo más de fuerza que la lineal.',
    bestFor: 'Intermedios y avanzados.',
    evidence: ['moesgaard-2022'],
  },
  block: {
    name: 'Por bloques',
    pitch: 'Etapas separadas: primero volumen, luego fuerza y al final el pico. Periodizar ayuda, aunque no está claro que esta forma gane.',
    bestFor: 'Quien prefiere un objetivo por etapa o prepara una fecha.',
    evidence: ['moesgaard-2022', 'acsm-2026'],
  },
  linear: {
    name: 'Lineal',
    pitch: 'Cada semana un poco más de peso y menos repeticiones. Sencilla; en principiantes rinde igual que las complejas.',
    bestFor: 'Principiantes e intermedios tempranos.',
    evidence: ['moesgaard-2022'],
  },
  'rpe-top-set': {
    name: 'Serie principal por esfuerzo',
    pitch: 'Una serie a esfuerzo 8 de 10 y las demás con 80–85 % de ese peso. Ajustar sobre la marcha da resultados parecidos a los porcentajes fijos.',
    bestFor: 'Quien ya sabe calcular cuántas repeticiones le quedan.',
    evidence: ['hickmott-2022', 'halperin-2022'],
  },
};

export const SPLITS: Record<
  SplitPreference,
  { name: string; pitch: string; days: number[] }
> = {
  auto: {
    name: 'Que la app elija',
    pitch: 'Se reparte según tus días. A igual volumen, la división importa poco.',
    days: [2, 3, 4, 5, 6],
  },
  'full-body': {
    name: 'Cuerpo completo',
    pitch: 'Todo el cuerpo en cada sesión. Si faltas un día, no se te queda un músculo sin entrenar.',
    days: [2, 3, 4, 5, 6],
  },
  'upper-lower': {
    name: 'Torso/pierna',
    pitch: 'Un día de la cintura para arriba y otro de piernas.',
    days: [2, 4, 5, 6],
  },
  'push-pull-legs': {
    name: 'Empuje/tirón/pierna',
    pitch: 'Un día lo que empuja, otro lo que jala y otro las piernas.',
    days: [3, 5, 6],
  },
  'body-part': {
    name: 'Un músculo por día',
    pitch: 'Un músculo grande por sesión. A igual volumen no rinde peor, pero cuesta meter muchas series en un solo día.',
    days: [4, 5, 6],
  },
};
