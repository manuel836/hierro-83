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

export interface VideoInfo {
  /** En segundos. */
  duration: number;
  width: number;
  height: number;
  /** Tamaño de la imagen de trabajo, donde se marca y se sigue el disco. */
  workWidth: number;
  workHeight: number;
  codec: string;
}

export interface RunOptions {
  lift: Lift;
  kg: number | null;
  /** Recorte, en segundos del video. */
  from: number;
  to: number;
  box: Box;
  /** Diámetro real del disco. */
  discCm: number;
}

export interface RunResult {
  analysis: Analysis;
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
  stage: 'track' | 'render';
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
