/** De la serie del entreno al análisis, y de regreso: todo va en la dirección. Puro. */
import type { Lift, PullStyle } from './types';

export interface SetLink {
  /** `client_id` de la serie: existe aunque todavía no se sincronice. */
  setClientId: string;
  /** A qué entreno regresar. */
  sessionId: string;
  lift: Lift;
  style: PullStyle | null;
  kg: number;
}

const UUID = /^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/i;
const LIFTS: Lift[] = ['squat', 'bench', 'deadlift'];

export function analyzeHref({ setClientId, sessionId, lift, style, kg }: SetLink): string {
  const query = new URLSearchParams({ serie: setClientId, de: sessionId, que: lift, kg: String(kg) });
  if (style) query.set('estilo', style);
  return `/entreno/tecnica?${query}`;
}

/** null si no viene de una serie. */
export function readSetLink(search: string): SetLink | null {
  const query = new URLSearchParams(search);
  const [setClientId, sessionId] = [query.get('serie') ?? '', query.get('de') ?? ''];
  const lift = LIFTS.find((one) => one === query.get('que'));
  const kg = Number(query.get('kg'));
  if (!UUID.test(setClientId) || !UUID.test(sessionId) || !lift || !(kg > 0 && kg <= 1000)) return null;
  const style = query.get('estilo');
  return { setClientId, sessionId, lift, kg, style: style === 'sumo' || style === 'conventional' ? style : null };
}

/** Sus medidas ya guardadas. */
export const analysisHref = (clientId: string) => `/entreno/tecnica/analisis#${clientId}`;
