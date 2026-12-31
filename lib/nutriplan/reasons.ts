/** Los porqués del plan, consejos, suplementos y avisos. Solo textos y sus fuentes. */
import type { NutritionTarget, TargetsByDay } from '../foods/store';
import { count, num } from '../format';
import { noCutFor, tooMuchCardio } from './body';
import { activityOf, formulaMaintenance } from './energy';
import { METHODS } from './methods';
import { aboutKg, bmiOf, paceBlock, referenceWeight, type MeetForecast } from './plan';
import type {
  ActivityLevel,
  Energy,
  Measured,
  MealSlot,
  NutriAnswers,
  NutriReason,
  Obstacle,
  SupplementAdvice,
} from './types';

export interface PlanFacts {
  energy: Energy;
  targets: TargetsByDay;
  weeklyChangeKg: number;
  /** Kilocalorías de la meta que cubren lo que se queda sin anotar; 0 si no lleva. */
  margin: number;
  /** La meta quedó en el mínimo de calorías que propone la app. */
  atFloor: boolean;
  proteinPerKg: number;
  proteinPerMeal: { main: number; snack: number };
  fiberG: number;
  slots: MealSlot[];
  meet: MeetForecast | null;
  measured: Measured | null;
}

const LEVEL_NAMES: Record<ActivityLevel, string> = {
  inactive: 'poco activa',
  low: 'algo activa',
  active: 'activa',
  very: 'muy activa',
};

const kcal = (n: number) => `${num(n, 0)} kcal`;
const kilos = (n: number) => `${num(Math.abs(n), 2)} kg`;
const longDate = (date: string) =>
  new Date(`${date}T12:00:00Z`).toLocaleDateString('es-MX', {
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  });

/** Lo que su masa magra le cambia a la ecuación; desde 50 kcal se explica. */
function muscleNote(a: NutriAnswers, formula: number): Pick<NutriReason, 'text' | 'evidence'> {
  const shift = a.fat ? formula - formulaMaintenance({ ...a, fat: null }, activityOf(a).pal) : 0;
  if (!a.fat || Math.abs(shift) < 50) return { text: '', evidence: [] };
  const side = shift > 0 ? 'más' : 'menos';
  const rough = a.fat.from !== 'scan';
  return {
    text: ` Tienes ${side} músculo que lo usual en alguien de tu talla, y por eso gastas unas ${kcal(Math.abs(shift))} ${side}.${
      rough ? ' Medir con cinta o aparato falla varios puntos: tu peso lo corregirá.' : ''
    }`,
    evidence: [
      'cunningham-1980',
      'janmahasatian-2005',
      ...(shift > 0 ? (['tinsley-2019'] as const) : []),
      ...(rough ? (['potter-2022'] as const) : []),
      ...(a.fat.from === 'tape' ? (['foulis-2023'] as const) : []),
    ],
  };
}

function energyReason(a: NutriAnswers, { energy, measured, margin }: PlanFacts): NutriReason {
  const title = `Tu gasto: unas ${kcal(energy.maintenance)} al día`;
  if (energy.source === 'measured' && measured) {
    const change = measured.weeklyChangeKg;
    return {
      title,
      text: `Lo calculé con tus últimos ${measured.days} días: registraste ${kcal(measured.meanKcal)} de promedio y tu peso ${
        Math.abs(change) < 0.05
          ? 'casi no cambió'
          : `${change < 0 ? 'bajó' : 'subió'} ${kilos(change)} por semana`
      }. La ecuación sola daría ${kcal(energy.formula)}.`,
      evidence: ['hall-2011', 'hall-2008', 'burrows-2019'],
    };
  }
  if (energy.source === 'measured') {
    return {
      title,
      text: `Lo medí con tu registro y tu peso en las revisiones. La ecuación sola daría ${kcal(energy.formula)}.`,
      evidence: ['hall-2011', 'hall-2008', 'burrows-2019'],
    };
  }
  if (energy.source === 'known') {
    return {
      title,
      text: `Usé lo que me contaste de tus calorías. La ecuación oficial daría ${kcal(energy.formula)}; en unas semanas lo afino con tu peso.`,
      evidence: ['dri-2023', 'hall-2011'],
    };
  }
  const muscle = muscleNote(a, energy.formula);
  return {
    title,
    text: `Sale de la ecuación oficial de 2023 con tu edad, estatura, peso y una vida ${LEVEL_NAMES[energy.level]}.${muscle.text} Es un punto de partida: en deportistas estas fórmulas fallan seguido, así que lo corrijo con tu peso y tu registro.${margin >= 50 ? ' Mientras tanto, tu meta para bajar deja un margen, porque casi todos anotamos menos de lo que comemos.' : ''}`,
    evidence: [
      ...(margin >= 50
        ? (['dri-2023', 'bajunaid-2025', 'burrows-2019'] as const)
        : (['dri-2023', 'oneill-2023'] as const)),
      ...muscle.evidence,
    ],
  };
}

function goalReason(a: NutriAnswers, facts: PlanFacts): NutriReason {
  const { energy, targets, weeklyChangeKg } = facts;
  const target = targets.default.kcal;
  const gap = Math.abs(target - energy.maintenance);
  const title = `Tu meta: ${kcal(target)} al día`;
  const less =
    facts.margin >= 50
      ? `Son ${kcal(gap)} menos de las que gastas: unas ${num(Math.round((gap - facts.margin) / 10) * 10, 0)} de recorte y el resto de margen, por lo que se queda sin anotar.`
      : `Son ${kcal(gap)} menos de las que gastas.`;
  if (noCut(a, facts)) {
    return {
      title,
      text: `Lo mismo que gastas: ${noCutText(a)}`,
      evidence: ['reds-2023', 'naddafha-2026'],
    };
  }
  if (noRoom(a, facts)) {
    return {
      title,
      text: `Es el mínimo seguro y, según tus datos, casi todo lo que gastas: ${NO_ROOM}`,
      evidence: ['aha-2013', 'burrows-2019'],
    };
  }
  switch (a.goal) {
    case 'lose':
      return {
        title,
        text: `${less} Espera cerca de ${num(aboutKg(weeklyChangeKg))} kg por semana. Con más de 500 kcal de déficit el músculo deja de crecer, y bajar más despacio lo protege mejor.`,
        evidence: ['murphy-2022', 'garthe-2011', 'issn-diets-2026'],
      };
    case 'recomp':
      return {
        title,
        text: `${less} Bajar grasa y ganar músculo a la vez se puede, sobre todo si empiezas o tienes bastante grasa por bajar; con años de pesas es lento.`,
        evidence: ['naddafha-2026', 'murphy-2022'],
      };
    case 'gain':
      return {
        title,
        text: `Son ${kcal(gap)} más de las que gastas, cerca de ${num(aboutKg(weeklyChangeKg))} kg por semana. En personas que ya entrenaban, comer mucho más dio sobre todo más grasa.`,
        evidence: ['helms-2023', 'iraki-2019'],
      };
    default:
      return {
        title,
        text: target > energy.maintenance + 30
          ? 'Es el mínimo seguro, un poco más de lo que calculé que gastas: un gasto tan bajo casi siempre sale de un registro incompleto.'
          : 'Lo mismo que gastas, para que tu peso se quede donde está mientras mejoras lo que comes.',
        evidence: ['dri-2023'],
      };
  }
}

function proteinReasons(a: NutriAnswers, facts: PlanFacts): NutriReason[] {
  const { targets, proteinPerKg, proteinPerMeal, slots } = facts;
  const grams = targets.default.proteinG;
  const reference = referenceWeight(a) < a.weightKg;
  const per = `${num(proteinPerKg, 1)} g por kilo${reference ? ' de un peso de referencia, no del total' : ''}`;
  const mains = slots.filter((s) => s.protein > 0).length;
  const list: NutriReason[] = [
    isLosing(a) && !noCut(a, facts)
      ? {
          title: `Proteína: ${num(grams, 0)} g al día`,
          text: `Unos ${per}. Al comer menos de lo que gastas, más proteína ayuda a conservar músculo y quita más el hambre.`,
          evidence: ['refalo-2026', 'issn-diets-2026', 'kohanmoo-2020'],
        }
      : {
          title: `Proteína: ${num(grams, 0)} g al día`,
          text:
            noCut(a, facts)
              ? `Unos ${per}. Sin recorte, la proteína y las pesas son lo que cambia tu cuerpo.`
              : a.trainingDays === 0
                ? `Unos ${per}. Sin pesas, comer más proteína aporta poco al músculo.`
                : `Unos ${per}. Con pesas, el músculo mejora hasta cerca de 1.6 g por kilo; pasarse mucho no suma.`,
          evidence: ['morton-2018', 'nunes-2022'],
        },
    {
      title: `Repartida en ${count(mains, 'comida', 'comidas')}`,
      text: `Unos ${num(proteinPerMeal.main, 0)} g en cada comida principal${
        proteinPerMeal.snack ? ` y ${num(proteinPerMeal.snack, 0)} g en cada colación` : ''
      }. Lo que más cuenta es el total del día, no la hora: no hace falta correr por el licuado al terminar.`,
      evidence: ['issn-diets-2026', 'schwingshackl-2020', 'casuso-2025', 'wirth-2020', 'trommelen-2023'],
    },
  ];
  if (a.age >= 65) {
    list.push({
      title: 'Después de los 65, más proteína',
      text: 'El músculo responde menos a cada comida: se recomienda al menos 1.0 a 1.2 g por kilo al día, y más si haces ejercicio.',
      evidence: ['bauer-2013'],
    });
  }
  if (a.diet === 'vegan' || a.diet === 'vegetarian') {
    list.push({
      title: 'Proteína sin carne',
      text: `Con la misma proteína al día (1.6 g por kilo), jóvenes veganos ganaron lo mismo que quienes comían carne. Combina ${
        a.noMenu
          ? 'las fuentes de proteína que ya sabes seguras'
          : `${a.allergens.includes('soy') ? '' : 'soya, '}frijol, lenteja y garbanzo`
      }.`,
      evidence: ['hevia-2021', 'mendes-2026', 'raj-2025'],
    });
  }
  if (proteinPerKg >= 1.5) {
    list.push({
      title: 'Esta proteína y tu riñón',
      text: 'En adultos con el riñón sano no empeoró su función. Con enfermedad del riñón la meta es mucho menor (cerca de 0.8 g por kilo) y la decide tu médico: no uses este plan.',
      evidence: ['devries-2018', 'kdigo-2024'],
    });
  }
  return list;
}

function carbsReason(a: NutriAnswers, { targets }: PlanFacts): NutriReason {
  const t = targets.default;
  const title = `Carbohidrato: ${num(t.carbsG, 0)} g · Grasa: ${num(t.fatG, 0)} g`;
  if (a.method === 'keto') {
    return {
      title,
      text: 'Casi todo el carbohidrato sale para dejar sitio a la grasa. En personas entrenadas costó algo de músculo y no mejoró la fuerza; si rindes menos, cambia de forma de comer.',
      evidence: ['koerich-2023', 'issn-diets-2026'],
    };
  }
  if (a.method === 'low-carb') {
    return {
      title,
      text: 'Menos carbohidrato y más grasa. Para bajar de peso rinde parecido a lo contrario, así que vale si te gusta más.',
      evidence: ['ge-2020', 'issn-diets-2026'],
    };
  }
  return {
    title,
    text: 'Con la proteína fija, cambiar carbohidrato por grasa no cambió el músculo. El reparto es a tu gusto; dejé suficiente carbohidrato para entrenar y la grasa que necesita tu cuerpo.',
    evidence: ['henselmans-2026', 'henselmans-2022', 'issn-diets-2026'],
  };
}

function meetReason(a: NutriAnswers, meet: MeetForecast): NutriReason {
  const over = Math.max(0, meet.expectedKg - meet.limitKg);
  const kg = `${num(meet.limitKg, 1)} kg`;
  const text = {
    past: 'La fecha de tu competencia ya pasó: cámbiala para calcular tu categoría.',
    soon: `Falta muy poco para el ${longDate(meet.date)}. No empieces a comer menos ahora: compite y baja después.`,
    under: `Ya estás dentro de ${kg}. Solo cuida no pasarte antes del ${longDate(meet.date)}.`,
    'on-time': `A este ritmo llegas a ${kg} antes del ${longDate(meet.date)}, sin cortes de agua.`,
    close: `A este ritmo llegarías con ${num(over, 1)} kg de más el ${longDate(meet.date)}: menos del 3 % de tu categoría. Decide con un profesional si vale la pena o compites en la de arriba.`,
    'too-far': `Para el ${longDate(meet.date)} te sobrarían unos ${num(over, 1)} kg. No da tiempo sin bajar más rápido de lo que protege tu fuerza: conviene la categoría de arriba u otra fecha.`,
  }[meet.status];
  return {
    title: `Tu categoría: ${kg}`,
    text: `${text} Esta app no da cortes de agua.`,
    evidence: ['renner-2025', 'matras-2025'],
  };
}

const isLosing = (a: NutriAnswers) => a.goal === 'lose' || a.goal === 'recomp';

/** Recomponer estando muy delgada: sin recorte. */
const noCut = (a: NutriAnswers, { energy, targets }: Pick<PlanFacts, 'energy' | 'targets'>) =>
  a.goal === 'recomp' && noCutFor(a) && targets.default.kcal >= energy.maintenance - 50;
const noCutText = (a: NutriAnswers) =>
  `${tooMuchCardio(a) ? 'con tanto cardio' : 'con tu peso o tu grasa'} no conviene recortar. El músculo se gana con las pesas.`;

const floorText = (a: NutriAnswers, { targets }: PlanFacts) =>
  `${
    a.tracking === 'portions'
      ? 'Ya no bajé más tus porciones'
      : `Dejé tu meta en ${kcal(targets.default.kcal)}`
  }: con menos es difícil cubrir vitaminas y proteína sin un profesional.${
    isLosing(a) ? ' Para avanzar más, muévete más en vez de comer menos.' : ''
  }`;

/** Al bajar, el mínimo ya es casi todo lo que gasta: no hay de dónde recortar. */
const noRoom = (a: NutriAnswers, { energy, targets }: PlanFacts) =>
  isLosing(a) && !noCut(a, { energy, targets }) && targets.default.kcal > energy.maintenance - 50;
const NO_ROOM =
  'así no bajarías. Si tu registro estaba incompleto, anota todo dos semanas y vuelvo a calcular; si no, muévete más en vez de comer menos.';

const LOW_ENERGY =
  'Ya tienes poca grasa. Comer de menos por mucho tiempo afecta hormonas, huesos, ánimo y fuerza: si pierdes la regla, el deseo sexual o el sueño, detente y consulta.';

const littleToLose = (a: NutriAnswers) =>
  a.goal === 'lose' && (a.bodyFat === 'lean' || (!a.fat && bmiOf(a.weightKg, a.heightCm) < 21));

/** Los porqués para quien no quiere contar: lo mismo, sin calorías ni gramos. */
function quietReasons(a: NutriAnswers, facts: PlanFacts): NutriReason[] {
  const { weeklyChangeKg } = facts;
  const pace = `cerca de ${num(aboutKg(weeklyChangeKg))} kg por semana`;
  const goal: Record<NutriAnswers['goal'], NutriReason> = {
    lose: {
      title: 'Bajar sin prisa',
      text: `Tus porciones suman un poco menos de lo que gastas, ${pace}. Más rápido se pierde músculo.`,
      evidence: ['murphy-2022', 'garthe-2011'],
    },
    recomp: {
      title: 'Bajar grasa y ganar músculo',
      text: 'Tus porciones suman un poco menos de lo que gastas. Se puede, sobre todo si empiezas o tienes bastante grasa por bajar; con años de pesas es lento.',
      evidence: ['naddafha-2026', 'murphy-2022'],
    },
    gain: {
      title: 'Subir poco a poco',
      text: `Tus porciones suman un poco más de lo que gastas, ${pace}. Comer mucho más dio sobre todo más grasa.`,
      evidence: ['helms-2023', 'iraki-2019'],
    },
    maintain: {
      title: 'Quedarte en tu peso',
      text: 'Tus porciones suman lo mismo que gastas, mientras mejoras lo que comes.',
      evidence: ['dri-2023'],
    },
  };
  const least: NutriReason = {
    title: 'Ya es lo mínimo',
    text: `Tus porciones ya son el mínimo seguro: ${NO_ROOM}`,
    evidence: ['aha-2013', 'burrows-2019'],
  };
  if (noCut(a, facts)) {
    goal.recomp = {
      title: 'Bajar grasa y ganar músculo',
      text: `Tus porciones suman lo mismo que gastas: ${noCutText(a)}`,
      evidence: ['reds-2023', 'naddafha-2026'],
    };
  }
  return [
    noRoom(a, facts) ? least : goal[a.goal],
    {
      title: 'Proteína en cada comida',
      text: 'Ayuda a conservar músculo y quita más el hambre. Lo que cuenta es el total del día, no la hora.',
      evidence: ['morton-2018', 'issn-diets-2026', 'kohanmoo-2020'],
    },
    {
      title: 'Verdura, fruta y leguminosa todos los días',
      text: 'Dan fibra: quienes comen más enferman menos del corazón y de diabetes.',
      evidence: ['reynolds-2019', 'aune-2017'],
    },
  ];
}

/** Por qué cada número del plan es el que es. */
export function planReasons(a: NutriAnswers, facts: PlanFacts): NutriReason[] {
  const { targets, fiberG, meet, energy } = facts;
  const quiet = a.tracking === 'portions';
  const numbers: NutriReason[] = [
    energyReason(a, facts),
    goalReason(a, facts),
    ...proteinReasons(a, facts),
    carbsReason(a, facts),
    {
      title: `Fibra: al menos ${fiberG} g al día`,
      text: 'Quienes comen de 25 a 29 g al día, con fruta, verdura, leguminosa y grano entero, enferman menos del corazón y de diabetes.',
      evidence: ['reynolds-2019', 'aune-2017'],
    },
  ];
  const reasons: NutriReason[] = [
    ...(quiet ? quietReasons(a, facts) : numbers),
    {
      title: `Forma de comer: ${METHODS[a.method].name}`,
      text: quiet
        ? `Ideal para ${METHODS[a.method].bestFor.charAt(0).toLowerCase()}${METHODS[a.method].bestFor.slice(1)}`
        : `${METHODS[a.method].pitch}${a.noMenu ? ' Adáptala a los alimentos que ya sabes seguros.' : ''}`,
      evidence: METHODS[a.method].evidence,
    },
  ];
  if (facts.atFloor) {
    reasons.push({ title: 'El mínimo de calorías', text: floorText(a, facts), evidence: ['aha-2013'] });
  }
  if (littleToLose(a)) {
    reasons.push({ title: 'Cuidado con comer muy poco', text: LOW_ENERGY, evidence: ['reds-2023'] });
  }
  if (meet) reasons.push(meetReason(a, meet));
  if (!quiet && targets.training.kcal !== targets.default.kcal) {
    reasons.push({
      title: 'Más comida los días de entreno',
      text: `${kcal(targets.training.kcal)} cuando entrenas y ${kcal(targets.rest.kcal)} cuando descansas. En la semana suma lo mismo: es comodidad, no más músculo.`,
      evidence: [],
    });
  }
  if (a.trainingDays > 0 && a.method !== 'keto') {
    reasons.push({
      title: 'Antes de entrenar',
      text:
        a.trainTime === 'fasted'
          ? 'Entrenas en ayunas. Si tu sesión pasa de 45 minutos, algo con carbohidrato antes (un plátano, pan) suele dar para más repeticiones.'
          : 'Puse más carbohidrato cerca de tu entreno. Ayuda sobre todo si dura más de 45 minutos o llevas 8 horas sin comer.',
      evidence: ['king-2022'],
    });
  }
  reasons.push({
    title: 'Cada semana lo reviso contigo',
    text: `${
      quiet
        ? 'Me cuentas cómo te fue y, desde la segunda semana, puedo proponer cambios chicos en tus porciones.'
        : 'Comparo tu peso y tu registro con estas metas. Desde la segunda semana puedo proponer cambios de hasta 200 kcal; con cuatro semanas el cálculo es mucho más fino.'
    }${
      a.goal === 'lose' && energy.maintenance > 0
        ? ' Al bajar, tu gasto también baja un poco: es normal.'
        : ''
    }`,
    evidence:
      a.goal === 'lose'
        ? ['hall-2011', 'burke-2011', 'nunes-at-2022']
        : ['hall-2011', 'burke-2011'],
  });
  return reasons;
}

const OBSTACLE_TIPS: Record<Obstacle, NutriReason> = {
  hunger: {
    title: 'Para el hambre: más volumen',
    text: 'Empieza con verdura, caldo o fruta entera, y mete frijol o lenteja: llenan más con menos calorías.',
    evidence: ['klos-2023', 'li-2014'],
  },
  cravings: {
    title: 'Para los antojos: cambia lo que hay en casa',
    text: 'Con comida ultraprocesada, las personas comieron unas 500 kcal más al día sin darse cuenta. Compra porciones chicas y deja a la vista la fruta.',
    evidence: ['hall-2019'],
  },
  weekends: {
    title: 'Para el fin de semana: aparta tu proteína',
    text: 'Mantén las mismas comidas con proteína y registra aunque sea aproximado. Un día fuera de plan no borra la semana.',
    evidence: [],
  },
  time: {
    title: 'Para la falta de tiempo: cocina una vez',
    text: 'Prepara proteína, arroz y frijol para tres días. Cocinar en casa y planear las comidas ayuda a sostener el plan.',
    evidence: ['issn-diets-2026'],
  },
  'eating-out': {
    title: 'Para comer fuera: proteína y verdura primero',
    text: 'Pide algo asado con verdura, salsas aparte y agua. Busca en el diario lo más parecido y sigue con tu día.',
    evidence: [],
  },
  protein: {
    title: 'Para llegar a tu proteína: empieza por ella',
    text: 'Sirve primero la proteína en cada comida y deja una fácil a la mano: huevo cocido, atún, yogur griego o frijol.',
    evidence: [],
  },
  money: {
    title: 'Proteína que rinde',
    text: 'Huevo, frijol, lenteja, soya texturizada, sardina, atún, tilapia y lomo de cerdo dan mucha proteína por poco dinero.',
    evidence: [],
  },
};

/** Lo mismo para quien no cuenta: sin calorías y sin pedirle que anote. */
const QUIET_TIPS: Partial<Record<Obstacle, string>> = {
  hunger: 'Empieza con verdura, caldo o fruta entera, y mete frijol o lenteja: llenan más.',
  cravings:
    'Con comida ultraprocesada las personas comen de más sin darse cuenta. Compra porciones chicas y deja a la vista la fruta.',
  weekends: 'Mantén las mismas comidas con proteína. Un día fuera de plan no borra la semana.',
  'eating-out': 'Pide algo asado con verdura, salsas aparte y agua, y sigue con tu día.',
};

/** Con una alergia grave no se nombra ningún alimento: ella sabe cuáles son seguros. */
const NO_FOOD_TIPS: Record<Obstacle, string> = {
  hunger: 'De lo que ya sabes seguro, empieza por lo que más te llena, y come despacio.',
  cravings: 'Con comida ultraprocesada las personas comen de más sin darse cuenta. Compra porciones chicas de lo que ya sabes seguro.',
  weekends: 'Mantén las mismas comidas con proteína. Un día fuera de plan no borra la semana.',
  time: 'Prepara para tres días lo que ya sabes seguro. Cocinar en casa y planear las comidas ayuda a sostener el plan.',
  'eating-out': 'Avisa de tu alergia antes de pedir y pregunta cómo lo cocinan. Si no te lo aseguran, no lo comas.',
  protein: 'Sirve primero la proteína en cada comida y ten a la mano una que ya sepas segura.',
  money: 'Compara el precio por kilo de las fuentes de proteína que ya sabes seguras y compra más de la que rinda.',
};

export function obstacleTip(id: Obstacle, a: Pick<NutriAnswers, 'tracking' | 'noMenu'>): NutriReason {
  const tip = OBSTACLE_TIPS[id];
  const text = a.noMenu ? NO_FOOD_TIPS[id] : a.tracking === 'portions' ? QUIET_TIPS[id] : undefined;
  const title = a.noMenu && id === 'eating-out' ? 'Para comer fuera: avisa primero' : tip.title;
  return { ...tip, title, text: text ?? tip.text };
}

/** Consejos según lo que más le cuesta y sus hábitos. */
export function planTips(a: NutriAnswers): NutriReason[] {
  const quiet = a.tracking === 'portions';
  const tips = a.obstacles.map((id) => obstacleTip(id, a));
  if (a.eatingOut === 'often' && !a.obstacles.includes('eating-out')) {
    tips.push(obstacleTip('eating-out', a));
  }
  if (a.sugaryDrinks !== 'none') {
    tips.push({
      title: 'Cambia primero lo que bebes',
      text: 'Añadir bebidas azucaradas hizo subir de peso a los adultos, y quitarlas los hizo bajar. Prueba agua, agua mineral o café sin azúcar.',
      evidence: ['nguyen-2023'],
    });
  }
  if (a.alcohol === 'some' || a.alcohol === 'many') {
    tips.push({
      title: 'Alcohol lejos del entreno',
      text: `Beber mucho después de entrenar frenó la formación de músculo en las horas siguientes, aun con proteína. Además suma ${
        quiet ? 'más de lo que parece' : 'calorías que casi nadie registra'
      }.`,
      evidence: ['parr-2014'],
    });
  }
  if (a.sleep === 'less-6') {
    tips.push({
      title: 'Duerme más antes de comer menos',
      text: 'Con la misma dieta bajaron lo mismo, pero en quienes durmieron cerca de una hora menos entre semana una parte menor fue grasa.',
      evidence: ['wang-2018'],
    });
  }
  if (a.lowSodium && a.method !== 'dash') {
    tips.push({
      title: 'Menos sal',
      text: `Bajar la sal baja la presión, y más cuanto más se reduce.${a.noMenu ? '' : ' En tu menú evité embutidos, quesos salados y enlatados con sal.'}`,
      evidence: ['huang-2020'],
    });
  }
  if (a.dietedWeeks >= 12 && (a.goal === 'lose' || a.goal === 'recomp')) {
    tips.push({
      title: 'Considera un descanso de la dieta',
      text: 'Una o dos semanas comiendo lo que gastas no bajan más grasa, pero reducen el hambre. En la revisión te lo propongo.',
      evidence: ['poon-2025', 'peos-2021'],
    });
  }
  if (a.tracking === 'portions') {
    tips.push({
      title: 'Tu mano es la medida',
      text: 'Una palma de proteína, un puño de carbohidrato y un pulgar de grasa. Es aproximado, y alcanza para empezar sin contar.',
      evidence: ['gibson-2016'],
    });
  }
  tips.push({
    title: 'Pésate 3 o 4 veces por semana',
    text: 'En ayunas y después de ir al baño. Mira el promedio, no el día: el peso sube y baja por agua. Si pesarte te angustia, hazlo una vez o no lo hagas.',
    evidence: ['madigan-2015', 'benn-2016'],
  });
  return tips;
}

/** Hora límite del café: unas 9 horas antes de dormir. */
const COFFEE_LIMIT: Record<NutriAnswers['bedtime'], string> = {
  21: 'las 12 del día',
  22: 'la 1 de la tarde',
  23: 'las 2 de la tarde',
  24: 'las 3 de la tarde',
  25: 'las 4 de la tarde',
};

/** Suplementos: lo que hace falta, lo que sirve y lo que no. */
export function supplementAdvice(a: NutriAnswers, target: NutritionTarget): SupplementAdvice[] {
  const list: SupplementAdvice[] = [];
  const uses = (id: NutriAnswers['supplements'][number]) => a.supplements.includes(id);
  if (a.diet === 'vegan') {
    list.push({
      id: 'b12',
      name: 'Vitamina B12',
      verdict: 'needed',
      text: 'Sin alimentos de origen animal hay que suplementarla siempre. Pide a un profesional la dosis y un análisis al año.',
      evidence: ['niklewicz-2024', 'raj-2025'],
    });
  }
  if (a.trainingDays > 0) {
    list.push({
      id: 'creatine',
      name: 'Creatina monohidratada',
      verdict: 'useful',
      text: `${uses('creatine') || uses('creatine-new') ? 'Ya la tomas: sigue con' : 'Si quieres un suplemento, es este:'} 3 a 5 g al día, a cualquier hora. Ayuda un poco a ganar músculo; al inicio retiene agua y la báscula sube, no es grasa. Con enfermedad del riñón, consulta antes.`,
      evidence: ['desai-2024', 'burke-2023', 'issn-creatine-2017', 'tsiaras-2026'],
    });
    if (a.caffeine !== 'none' || uses('pre-workout')) {
      const low = Math.min(100, round10(a.weightKg));
      const high = Math.min(200, round10(a.weightKg * 2));
      list.push({
        id: 'caffeine',
        name: 'Cafeína',
        verdict: 'useful',
        text: `Con ${low}–${high} mg antes de entrenar (una o dos tazas de café) ya se nota. No pases de 400 mg al día y toma la última antes de ${COFFEE_LIMIT[a.bedtime]}: después quita sueño.${a.lowSodium || a.gentle ? ' En tu caso, pregunta antes a tu médico.' : ''}`,
        evidence: ['grgic-2022', 'grgic-2020', 'wikoff-2017', 'gardiner-2023'],
      });
    }
  }
  list.push({
    id: 'protein-powder',
    name: 'Proteína en polvo',
    verdict: 'optional',
    text: `Es comida práctica, no magia. Úsala si no llegas a ${
      a.tracking === 'portions' ? 'tus palmas de proteína' : `tus ${num(target.proteinG, 0)} g`
    } con alimentos.`,
    evidence: ['morton-2018', 'ioc-2018'],
  });
  if (uses('pre-workout')) {
    list.push({
      id: 'pre-workout',
      name: 'Pre-entreno',
      verdict: 'skip',
      text: `Casi todo su efecto es la cafeína: un café cuesta menos.${a.meet ? ' Si compites con control antidopaje, algunos traen sustancias prohibidas.' : ''}`,
      evidence: ['ioc-2018', 'grgic-2022'],
    });
  }
  if (uses('fat-burner')) {
    list.push({
      id: 'fat-burner',
      name: 'Quemadores de grasa',
      verdict: 'skip',
      text: 'No tienen buena evidencia y pueden venir contaminados. Déjalos.',
      evidence: ['ioc-2018'],
    });
  }
  if (uses('bcaa')) {
    list.push({
      id: 'bcaa',
      name: 'Aminoácidos (BCAA)',
      verdict: 'skip',
      text: 'Tu proteína del día ya los trae. No hacen falta.',
      evidence: ['ioc-2018'],
    });
  }
  return list;
}

/** Avisos que conviene leer antes de empezar. */
export function planWarnings(a: NutriAnswers, facts: PlanFacts): string[] {
  const { energy, atFloor, meet } = facts;
  const list: string[] = [];
  const blocked = paceBlock(a, a.pace);
  if (blocked && (a.goal === 'lose' || a.goal === 'gain')) {
    list.push(`Conviene un ritmo más tranquilo del que elegiste. ${blocked}`);
  }
  if (atFloor) list.push(floorText(a, facts));
  if (a.knownMaintenance !== null && energy.source === 'formula') {
    list.push(
      `Dijiste que te mantienes con ${kcal(a.knownMaintenance)}, muy lejos de lo que da la ecuación (${kcal(energy.formula)}). Empecé con la ecuación; tu peso dirá quién acierta.`,
    );
  }
  if (a.goal === 'lose' && a.dietedWeeks >= 20) {
    list.push(
      'Llevas más de cuatro meses a dieta. Antes de seguir, considera de una a dos semanas comiendo lo que gastas.',
    );
  }
  if (meet && (meet.status === 'too-far' || meet.status === 'soon') && a.goal === 'lose') {
    list.push(meetReason(a, meet).text);
  }
  if (littleToLose(a)) list.push(LOW_ENERGY);
  if (a.allergens.length > 0) {
    list.push(
      a.noMenu
        ? 'Tu plan va sin menú: elige alimentos que ya sabes seguros y lee siempre la etiqueta.'
        : 'Quité del menú los alimentos de tu alergia, pero no puedo saber si un producto trae trazas: lee siempre la etiqueta.',
    );
  }
  return list;
}

const round10 = (n: number) => Math.round(n / 10) * 10;
