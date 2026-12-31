/** Lo que comparten la pantalla, el trabajador y las cuentas del análisis por video. */

export type Lift = 'squat' | 'bench' | 'deadlift';

/** Elipse que marca el disco, en pixeles de la imagen de trabajo. */
export interface Box {
  cx: number;
  cy: number;
  rx: number;
  ry: number;
}

/** Dónde está el centro del disco en un cuadro, en pixeles de trabajo. */
export interface Spot {
  /** Segundos desde el inicio del recorte. */
  t: number;
  x: number;
  y: number;
  /** Parecido con el disco marcado, de -1 a 1. */
  score: number;
  /** Se vio solo una parte. */
  partial?: boolean;
  /** No se vio: la posición es una suposición. */
  lost?: boolean;
  /** Cuánto se ha corrido el fondo desde el primer cuadro: lo que se movió la cámara. */
  camX?: number;
  camY?: number;
}

/** Una repetición. Los tiempos son segundos desde el inicio del recorte. */
export interface Rep {
  /** Empieza a bajar; en peso muerto, a subir. */
  start: number;
  /** Punto más bajo. */
  low: number;
  /** Empieza a subir. */
  rise: number;
  /** Termina de subir. */
  end: number;
  rangeCm: number;
  /** Velocidad media de la subida, en m/s. */
  speed: number;
  peakSpeed: number;
  upS: number;
  /** Hasta quedarse quieto abajo; en peso muerto, la bajada que sigue. */
  downS: number | null;
  /** Quieto abajo antes de subir. */
  pauseS: number | null;
  /** Porcentaje de la subida donde se frena; null si no se frenó. */
  stickPct: number | null;
  /** Cuánto se movió la barra hacia los lados. */
  driftCm: number;
  /** Por qué no confiar en la medida: algo tapó el disco, o el video empieza o acaba a la mitad. */
  doubt: 'hidden' | 'cut' | null;
  /** Se quedó a medio camino y volvió a bajar. */
  failed: boolean;
}

export interface Analysis {
  lift: Lift;
  /** Muestras por segundo de las tres series de abajo. */
  fps: number;
  heightCm: number[];
  sideCm: number[];
  /** En m/s; positiva al subir. */
  speed: number[];
  reps: Rep[];
  /** Segundo en que se perdió el disco; null si se vio hasta el final. */
  lostAt: number | null;
  /** Después de la última bajó otra vez y ya no subió. */
  missed: boolean;
  /** Cuánto se movió la cámara; ya está descontado de las medidas. */
  cameraCm: number;
}

/** Cómo jala en peso muerto. */
export type PullStyle = 'conventional' | 'sumo';

/** Lo que la persona cuenta de sí para afinar los consejos. Todo es opcional. */
export interface Athlete {
  heightCm: number | null;
  /** Con cinta, de pie y sin zapatos: del piso a cada punto. */
  kneeCm: number | null;
  hipCm: number | null;
  shoulderCm: number | null;
  /** null si no lo ha dicho: entonces no se opina de su arranque. */
  style: PullStyle | null;
  /** Entrena para competir. */
  competes: boolean;
  /** En banca: de mano a mano y de hombro a hombro. */
  gripCm: number | null;
  shouldersCm: number | null;
  soreShoulder: boolean;
  soreKnee: boolean;
}

/** Largos del cuerpo entre el del torso, que va de la cadera al hombro. */
export interface Build {
  thigh: number;
  /** De la rodilla al tobillo. */
  shank: number;
  /** El muslo como se vio en este video; se guarda para promediarlo con los que sigan. */
  seen: number | null;
  source: 'video' | 'tape';
}

/** Lo que hizo el cuerpo en una repetición. null: no se vio bien. */
export interface BodyRep {
  /** Grados del muslo bajo el paralelo de competencia; negativos, lo que le faltó. */
  depth: number | null;
  /** Inclinación de la espalda desde la vertical, en el fondo; en peso muerto, al despegar. */
  lean: number | null;
  /** Inclinación de la espinilla en el fondo: cuánto avanza la rodilla. */
  shin: number | null;
  /** Grados que la espalda se inclinó de más al empezar a subir. */
  tip: number | null;
  /** Lo más que se fue la barra hacia adelante al subir. */
  forwardCm: number | null;
}

/** Un punto del cuerpo, en pixeles de trabajo sobre el fondo. */
export interface Dot {
  x: number;
  y: number;
}

/** El cuerpo en un instante, para dibujarlo. null: tapado. */
export interface Skeleton {
  t: number;
  shoulder: Dot | null;
  hip: Dot | null;
  knee: Dot | null;
  ankle: Dot | null;
  toe: Dot | null;
}

export interface Body {
  /** 1 si mira a la derecha del cuadro; -1, a la izquierda. */
  facing: 1 | -1;
  build: Build | null;
  /** Una por repetición, en el orden de `Analysis.reps`. */
  reps: BodyRep[];
  skeleton: Skeleton[];
}

export type BodyProblem =
  /** La cámara no está de lado. */
  | 'angle'
  /** No se vio lo suficiente. */
  | 'hidden'
  /** No se pudo bajar lo que reconoce el cuerpo. */
  | 'model'
  /** Se bajó, pero el teléfono no pudo con ello; quizá alcanzó a medir una parte. */
  | 'failed';

export interface VideoInfo {
  /** En segundos. */
  duration: number;
  width: number;
  height: number;
  /** Tamaño de la imagen de trabajo, donde se marca y se sigue el disco. */
  workWidth: number;
  workHeight: number;
  codec: string;
  /** Día en que se grabó, si el archivo lo dice: AAAA-MM-DD. */
  day: string | null;
}

export interface RunOptions {
  lift: Lift;
  kg: number | null;
  /** Recorte, en segundos del video. */
  from: number;
  to: number;
  box: Box;
  /** Segundo del video donde se marcó el disco; por omisión, `from`. */
  markedAt?: number;
  /** Diámetro real del disco. */
  discCm: number;
  athlete: Athlete;
  /** Muslo entre torso en sus videos anteriores, del más nuevo al más viejo. */
  thighs?: number[];
  /** Sin reconocer el cuerpo: ya se trabó una vez al abrirlo. */
  barOnly?: boolean;
}

/** Buscar el disco que se tocó en el segundo `t`, mirando cuadros del recorte. */
export interface DiscSearch {
  from: number;
  to: number;
  t: number;
  /** El punto tocado, en pixeles de trabajo. */
  x: number;
  y: number;
}

export interface RunResult {
  /** Segundo del video donde empieza lo medido: el del recorte, o después si antes no se vio el disco. */
  from: number;
  /** Hacia atrás de la marca se perdió el disco: lo de antes de `from` no se midió. */
  late: boolean;
  analysis: Analysis;
  /** null en banca o si no se pudo medir. */
  body: Body | null;
  /** Por qué no se midió el cuerpo, o no completo; null si se midió o no hacía falta. */
  bodyProblem: BodyProblem | null;
  /** null si no hubo repeticiones o el teléfono no pudo armarlo. */
  video: Blob | null;
  videoWidth: number;
  videoHeight: number;
  /** Qué falló al armar el video, para poder ayudar. */
  videoError: string | null;
  /** Milisegundos de cada parte. */
  ms: { track: number; render: number };
}

export interface Progress {
  /** `model`: baja lo que reconoce el cuerpo, solo la primera vez. */
  stage: 'model' | 'track' | 'render';
  /** De 0 a 1. */
  done: number;
}

export type TechniqueErrorCode =
  | 'unsupported'
  | 'unreadable'
  | 'no_video'
  | 'codec'
  /** Lo detuvo la persona: no es una falla. */
  | 'stopped'
  | 'failed';
