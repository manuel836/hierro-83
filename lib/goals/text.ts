/** Lo que se dice de cada meta. Puro. */
import { count, num } from '../format';
import { datePart, daysBetween } from '../stats/calendar';
import { chanceOf } from './chance';
import { LIFT_NAME, type GoalBrief, type GoalState, type Lift } from './types';

export const STATE_LABEL: Record<GoalState, string> = {
  done: 'Cumplida',
  ready: 'Ya puedes intentarla',
  ontrack: 'A tiempo',
  unproven: 'Por confirmar',
  behind: 'Abajo del camino',
  expired: 'Vencida',
  nodata: 'Sin datos',
};

/** «11 de abril», y el año solo si podría confundirse. */
export function longDate(date: string, today: string): string {
  const year = Math.abs(daysBetween(today, date)) < 300 ? {} : { year: 'numeric' as const };
  return datePart(date, { day: 'numeric', month: 'long', ...year });
}

/** «7 semanas», o en días si ya casi. No se llama el mero día. */
export function timeLeft(today: string, dueOn: string): string {
  const days = daysBetween(today, dueOn);
  return days < 14 ? count(days, 'día', 'días') : count(Math.round(days / 7), 'semana', 'semanas');
}

const kilos = (kg: number) => `${num(kg, 1)} kg`;

/** Cómo va, con lo que ha mostrado y lo que tocaba. */
export function goalText(goal: GoalBrief, today: string): string {
  const { state, doubt, targetKg, dueOn, nowKg, expectedKg, doneOn, arrivesOn } = goal;
  if (state === 'done') {
    return `Levantaste tus ${kilos(targetKg)} el ${longDate(doneOn!, today)}${doneOn! > dueOn ? ', después de la fecha' : ''}.`;
  }
  if (state === 'expired') {
    return nowKg === null
      ? 'Se acabó el plazo. Ponle otra fecha o quítala.'
      : `Se acabó el plazo y tu mejor máximo estimado es ${kilos(nowKg)}. Ponle otra fecha o cambia el peso.`;
  }
  if (state === 'nodata') return 'No hay series recientes de 1 a 10 repeticiones para saber cómo vas.';
  if (state === 'ready') {
    return `Tu mejor máximo estimado es ${kilos(nowKg!)}. Inténtala cuando te toquen pesos altos, con alguien que te cuide la barra.`;
  }
  const should = `a esta fecha tocaban ${num(expectedKg!, 1)}`;
  if (state === 'behind') {
    return `Andas en ${kilos(nowKg!)} y ${should}.${arrivesOn ? ` A tu ritmo llegarías cerca del ${longDate(arrivesOn, today)}.` : ''}`;
  }
  const shown = `Tu mejor máximo estimado es ${kilos(nowKg!)}`;
  if (doubt === 'confirm') {
    return `${shown}: ya alcanza tu meta. Confírmalo antes de intentarla: cuando te toque una serie pesada de 3 repeticiones o menos, anota cuántas dejaste en reserva.`;
  }
  if (doubt === 'near') return `${shown} y ${should}. La diferencia cabe en el margen de error de un máximo estimado: otra serie pesada dirá más.`;
  if (doubt === 'easy') {
    return `${shown} y ${should}. Todavía no se sabe si los das: lo dirá una serie pesada, cuando te toque, de las primeras del día, de 5 repeticiones o menos y con 0 o 1 en reserva. Anótala.`;
  }
  const missing = `Te faltan ${kilos(targetKg - nowKg!)}`;
  return today === dueOn ? `${shown}. ${missing} y la fecha es hoy.` : `${shown}. ${missing} en ${timeLeft(today, dueOn)}.`;
}

/** «De 100 competidores con tu nivel, 29 subieron eso…» Con menos de 1, casi ninguno. */
const others = (n: number, what: string) =>
  n < 1
    ? `Casi ningún competidor con tu nivel subió ${what} en ese tiempo.`
    : `De 100 competidores con tu nivel, ${n} ${n === 1 ? 'subió' : 'subieron'} ${what} en ese tiempo.`;
/** Con menos que esto se sugiere cambiarla. */
const RARE = 10;

/** Lo que se dice al elegirla. `level`: null sin peso corporal. */
export function outlook(lift: Lift, nowKg: number | null, level: number | null, targetKg: number, weeks: number): string[] {
  if (nowKg === null) return [`No hay series recientes de ${LIFT_NAME[lift].toLowerCase()} para estimar tu máximo.`];
  if (targetKg <= nowKg) return [`En los últimos meses ya diste para ${kilos(nowKg)}, según tus series: la meta es levantarlos.`];
  const more = targetKg - nowKg;
  const lines = [`Son ${kilos(more)} más que tu mejor máximo estimado, ${kilos(nowKg)}: sube ${num((more / nowKg) * 100, 1)} %.`];
  if (level === null) return [...lines, 'Registra tu peso corporal en Cuerpo y te digo qué tan seguido se logra.'];
  const n = chanceOf(lift, level, nowKg, targetKg, weeks);
  if (n === null) return [...lines, weeks < 6 ? 'Con menos de 6 semanas no hay con qué comparar.' : 'No hay con qué comparar un cambio tan grande.'];
  return [...lines, `${others(n, 'eso o más')}${n < RARE ? ' Dale más tiempo o baja el peso.' : ''}`];
}

/** Lo mismo con lo que falta; null si no hay con qué comparar. */
export function remaining(goal: GoalBrief, level: number | null, today: string): string | null {
  const { lift, state, nowKg, targetKg, dueOn } = goal;
  if (!['ontrack', 'unproven', 'behind'].includes(state) || nowKg === null || level === null) return null;
  const n = chanceOf(lift, level, nowKg, targetKg, daysBetween(today, dueOn) / 7);
  return n === null ? null : others(n, 'lo que te falta');
}
