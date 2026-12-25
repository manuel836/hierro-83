/** Las fuentes de docs/evidencia-metas.md, y por qué se hace cada cosa. */
import { PEOPLE } from './chance';

interface Source {
  cite: string;
  title: string;
  level: 'A' | 'B' | 'C';
  url?: string;
  doi?: string;
}

export const GOAL_EVIDENCE: Record<string, Source> = {
  openpowerlifting: {
    cite: `OpenPowerlifting, 2026: cálculo propio con ${PEOPLE} competidores`,
    title: 'This page uses data from the OpenPowerlifting project',
    level: 'C',
    url: 'https://www.openpowerlifting.org',
  },
  'harkin-2016': {
    cite: 'Harkin et al., 2016',
    title: 'Does monitoring goal progress promote goal attainment? A meta-analysis of the experimental evidence',
    level: 'A',
    doi: '10.1037/bul0000025',
  },
  'epton-2017': {
    cite: 'Epton et al., 2017',
    title: 'Unique effects of setting goals on behavior change: Systematic review and meta-analysis',
    level: 'A',
    doi: '10.1037/ccp0000260',
  },
  'williamson-2022': {
    cite: 'Williamson et al., 2022',
    title: 'The performance and psychological effects of goal setting in sport: A systematic review and meta-analysis',
    level: 'A',
    doi: '10.1080/1750984X.2022.2116723',
  },
  'latella-2020': {
    cite: 'Latella et al., 2020',
    title: 'Long-Term Strength Adaptation: A 15-Year Analysis of Powerlifting Athletes',
    level: 'C',
    doi: '10.1519/JSC.0000000000003657',
  },
  'reynolds-2006': {
    cite: 'Reynolds et al., 2006',
    title: 'Prediction of one repetition maximum strength from multiple repetition maximum testing and anthropometry',
    level: 'C',
    doi: '10.1519/R-15304.1',
  },
  'halperin-2022': {
    cite: 'Halperin et al., 2022',
    title: 'Accuracy in Predicting Repetitions to Task Failure in Resistance Exercise: A Scoping Review and Exploratory Meta-analysis',
    level: 'A',
    doi: '10.1007/s40279-021-01559-x',
  },
  'bosquet-2013': {
    cite: 'Bosquet et al., 2013',
    title: 'Effect of training cessation on muscular performance: a meta-analysis',
    level: 'A',
    doi: '10.1111/sms.12047',
  },
  'grgic-2020': {
    cite: 'Grgic et al., 2020',
    title: 'Test-Retest Reliability of the One-Repetition Maximum (1RM) Strength Assessment: a Systematic Review',
    level: 'A',
    doi: '10.1186/s40798-020-00260-z',
  },
};

export const GOAL_REASONS = [
  {
    title: 'Cuántos lo lograron',
    text: 'Son competidores de la IPF con tu nivel: tu máximo contra tu peso corporal, como hombre o mujer. Mientras más fuerte, más lento se sube. Dice qué pasó con otros, no qué te va a pasar.',
    evidence: ['openpowerlifting', 'latella-2020'],
  },
  {
    title: 'Cómo sé si vas a tiempo',
    text: 'Cuenta tu mejor máximo estimado de los últimos 4 meses, con las repeticiones que dejaste en reserva. Una serie fácil dice lo menos que das, no lo más: «abajo del camino» solo sale si una casi al límite queda claramente abajo de lo que tocaba, aun sumando el 4 % que cambia un máximo de un día a otro. Y para decirte que la intentes hace falta una reciente, de 6 repeticiones o menos con tu reserva anotada.',
    evidence: ['grgic-2020', 'reynolds-2006', 'halperin-2022'],
  },
  {
    title: 'Si dejas de entrenarlo un mes',
    text: 'Lo de antes ya no cuenta, porque la fuerza baja al parar. El mes exacto y el camino recto son criterio práctico.',
    evidence: ['bosquet-2013'],
  },
  {
    title: 'Por qué ayuda',
    text: 'Ponerse una meta difícil y revisar cómo va ayuda a cumplirla. En deporte ayudó más fijarse en lo que haces que en el resultado: por eso cuenta también los días que la entrenas.',
    evidence: ['epton-2017', 'harkin-2016', 'williamson-2022'],
  },
];
