/** Lo que la IA sabe de la persona al contestar una duda. Sin nombre ni nada de salud. */
import type { DbClient } from '../db/client';
import { num } from '../format';
import { METHODS as EATING } from '../nutriplan/methods';
import { getNutriPlan, type NutriPlanView } from '../nutriplan/store';
import type { NutriGoal } from '../nutriplan/types';
import { METHODS as TRAINING } from '../planner/methods';
import { listPrograms, type ActiveProgram } from '../programs/store';

const GOALS: Record<NutriGoal, string> = {
  lose: 'bajar grasa',
  gain: 'ganar músculo',
  recomp: 'bajar grasa y ganar músculo a la vez',
  maintain: 'mantener su peso',
};

export function factsOf(plan: NutriPlanView | null, program: ActiveProgram | null): string[] {
  const facts: string[] = [];
  if (program) {
    const week = program.nextDay ? `, semana ${program.nextDay.week} de ${program.weeks}` : '';
    facts.push(`Sigue el programa «${program.name}»${week}.`);
    const routine = program.config?.planner;
    if (routine) {
      const method = routine.method === 'auto' ? '' : `; metodología: ${TRAINING[routine.method].name}`;
      facts.push(
        `Entrena para ${routine.goal === 'powerlifting' ? 'powerlifting' : 'ganar músculo'}, ${routine.daysPerWeek} días por semana, ${routine.minutes} minutos${method}.`,
      );
    }
  }
  if (plan) {
    const { answers, targets } = plan;
    facts.push(`Su meta con la comida: ${GOALS[answers.goal]}.`);
    // El nombre de la DASH habla de la presión: es un dato de salud.
    if (answers.method !== 'dash') facts.push(`Su forma de comer: ${EATING[answers.method].name}.`);
    if (answers.diet === 'vegetarian') facts.push('Es vegetariana: come huevo y lácteos.');
    if (answers.diet === 'vegan') facts.push('Es vegana.');
    if (answers.diet === 'pescatarian') facts.push('Come pescado, no carne.');
    if (answers.noMenu) facts.push('Su plan va sin menú: elige ella sus alimentos. No le propongas platillos, recetas ni alimentos concretos.');
    if (answers.budget === 'tight') facts.push('Su presupuesto es ajustado.');
    if (answers.tracking === 'portions') {
      facts.push('Lleva su comida por porciones, sin números.');
    } else {
      const { training, rest } = targets;
      const same = training.kcal === rest.kcal;
      facts.push(
        `Su meta diaria: ${num(training.kcal)} kcal y ${num(training.proteinG)} g de proteína${same ? '' : `; al descansar, ${num(rest.kcal)} kcal`}.`,
      );
    }
  }
  return facts;
}

/** Si algo no se puede leer, la duda se contesta sin esos datos. */
export async function loadFacts(
  client: DbClient,
  userId: string,
): Promise<{ facts: string[]; noNumbers: boolean }> {
  const [plan, programs] = await Promise.allSettled([
    getNutriPlan(client, userId),
    listPrograms(client, userId),
  ]);
  const view = plan.status === 'fulfilled' ? plan.value.plan : null;
  const active = programs.status === 'fulfilled' ? programs.value.active : null;
  return {
    facts: factsOf(view, active),
    // Si no se pudo saber, mejor sin calorías.
    noNumbers: plan.status === 'rejected' || view?.answers.tracking === 'portions',
  };
}
