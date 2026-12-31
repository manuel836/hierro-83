import type { FontFile, Look } from './look';
import type { DiscSearch, Progress, RunOptions, RunResult, TechniqueErrorCode } from './types';

/** Lo que la pantalla le pide al trabajador. */
export type Ask = { id: number } & (
  | { kind: 'open'; file: Blob }
  | { kind: 'frame'; t: number }
  | { kind: 'still'; t: number }
  | { kind: 'disc'; search: DiscSearch }
  | { kind: 'run'; options: RunOptions; look: Look; fonts: FontFile[] }
);

/** Lo que el trabajador contesta. */
export type Answer = { id: number } & (
  | { kind: 'done'; value: unknown }
  | { kind: 'progress'; progress: Progress }
  /** Las medidas ya están; falta el video. */
  | { kind: 'measured'; result: RunResult }
  | { kind: 'problem'; code: TechniqueErrorCode; detail: string }
);
