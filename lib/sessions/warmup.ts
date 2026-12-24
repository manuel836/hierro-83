/**
 * Calentamiento calculado. Puro, sin red.
 * Barra vacía ×10, 40 % ×5, 60 % ×3 y 80 % ×2 del peso de trabajo,
 * redondeado a 2.5 kg hacia abajo y sin repetir pesos.
 */
export interface WarmupStep {
  weightKg: number;
  reps: number;
}

const RAMP = [
  { percent: 40, reps: 5 },
  { percent: 60, reps: 3 },
  { percent: 80, reps: 2 },
];

export function warmupPlan(workKg: number, barKg = 20): WarmupStep[] {
  if (!Number.isFinite(workKg) || !(workKg > barKg * 1.5)) return [];
  const steps: WarmupStep[] = [{ weightKg: barKg, reps: 10 }];
  for (const { percent, reps } of RAMP) {
    const weightKg = Math.floor((workKg * percent) / 250 + 1e-9) * 2.5;
    if (weightKg > steps[steps.length - 1].weightKg && weightKg <= workKg) {
      steps.push({ weightKg, reps });
    }
  }
  return steps;
}
